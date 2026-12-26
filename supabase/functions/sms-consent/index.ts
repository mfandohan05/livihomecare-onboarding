import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { requireCaregiverAccess, requireOwnCaregiver } from '../_shared/caregiverAccess.ts'
import {
  BLOCKED_MESSAGE,
  consentStatus,
  EMPLOYER_CONSENT_VERSION,
  employerStatus,
  INVALID_PHONE_MESSAGE,
  planConsentChange,
  type ConsentRow,
} from '../_shared/smsConsent.ts'
import { normalizePhoneE164 } from '../_shared/smsText.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

async function loadRow(supabase: SupabaseClient, caregiverId: string): Promise<ConsentRow | null> {
  const { data, error } = await supabase
    .from('sms_notification_consent')
    .select('sms_consent, sms_consent_at, sms_consent_version, sms_consent_phone, sms_opted_out_at')
    .eq('caregiver_id', caregiverId)
    .maybeSingle()
  if (error) throw error
  return data
}

async function isBlocked(supabase: SupabaseClient, phone: unknown): Promise<boolean> {
  const normalized = normalizePhoneE164(phone)
  if (!normalized) return false
  const { data, error } = await supabase
    .from('sms_phone_suppressions')
    .select('phone')
    .eq('phone', normalized)
    .maybeSingle()
  if (error) throw error
  return !!data
}

async function summary(supabase: SupabaseClient, caregiverId: string, currentPhone: unknown) {
  const row = await loadRow(supabase, caregiverId)
  const blocked = await isBlocked(supabase, currentPhone)
  return {
    status: consentStatus(row, currentPhone, blocked),
    blocked,
    phone: row?.sms_consent_phone ?? null,
    consentAt: row?.sms_consent_at ?? null,
    optedOutAt: row?.sms_opted_out_at ?? null,
  }
}

async function loadEmployerRow(supabase: SupabaseClient, caregiverId: string) {
  const { data, error } = await supabase
    .from('caregiver_sms_consent')
    .select('status')
    .eq('caregiver_id', caregiverId)
    .maybeSingle()
  if (error) throw error
  return data
}

async function employerSummary(supabase: SupabaseClient, caregiver: { id: string; company_id: string }, blocked: boolean) {
  const { data: company, error } = await supabase
    .from('company_data')
    .select('sms_enabled')
    .eq('company_id', caregiver.company_id)
    .maybeSingle()
  if (error) throw error
  return {
    employerAvailable: !!company?.sms_enabled,
    employerStatus: employerStatus(await loadEmployerRow(supabase, caregiver.id), blocked),
  }
}

async function fullSummary(supabase: SupabaseClient, caregiver: { id: string; company_id: string }, phone: unknown) {
  const platform = await summary(supabase, caregiver.id, phone)
  return { ...platform, ...(await employerSummary(supabase, caregiver, platform.blocked)) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  let payload: Record<string, unknown>
  try { payload = await req.json() } catch { return json({ error: 'Invalid JSON' }, 400) }

  try {
    if (payload.action === 'admin-status') {
      let access
      try {
        access = await requireCaregiverAccess(req, payload.caregiverId, ['admin'])
      } catch {
        return json({ error: 'Unauthorized' }, 401)
      }
      const { data: target, error } = await access.supabase
        .from('caregivers')
        .select('phone')
        .eq('id', payload.caregiverId)
        .single()
      if (error) throw error
      return json(await summary(access.supabase, payload.caregiverId as string, target.phone))
    }

    let own
    try {
      own = await requireOwnCaregiver(req, payload.companyId)
    } catch {
      return json({ error: 'Unauthorized' }, 401)
    }
    const { supabase, userId, caregiver } = own

    if (payload.action === 'status') return json(await fullSummary(supabase, caregiver, caregiver.phone))

    if (payload.action === 'set-employer') {
      if (typeof payload.consent !== 'boolean') return json({ error: 'Invalid request.' }, 400)
      let currentPhone = caregiver.phone
      let phone = normalizePhoneE164(currentPhone)
      const existing = await loadEmployerRow(supabase, caregiver.id)
      const subscribed = existing?.status === 'opted_in'
      if (payload.consent) {
        const requested = normalizePhoneE164(payload.phone)
        if (!requested) return json({ ok: false, error: INVALID_PHONE_MESSAGE })
        if (payload.version !== EMPLOYER_CONSENT_VERSION) {
          return json({ ok: false, error: 'The consent wording has changed. Refresh the page and try again.' })
        }
        if (await isBlocked(supabase, requested)) return json({ ok: false, error: BLOCKED_MESSAGE, blocked: true })
        if (requested !== phone) {
          const digits = requested.slice(2)
          currentPhone = `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
          const { error } = await supabase.from('caregivers').update({ phone: currentPhone }).eq('id', caregiver.id)
          if (error) throw error
          phone = requested
        }
      }
      if (payload.consent !== subscribed || currentPhone !== caregiver.phone) {
        const { error } = await supabase.from('caregiver_sms_consent').upsert(
          {
            caregiver_id: caregiver.id,
            company_id: caregiver.company_id,
            status: payload.consent ? 'opted_in' : 'opted_out',
            source: 'profile',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'caregiver_id' }
        )
        if (error) throw error
        const logged = await supabase.from('sms_consent_events').insert({
          caregiver_id: caregiver.id,
          company_id: caregiver.company_id,
          phone,
          event: payload.consent ? 'granted' : 'withdrawn',
          consent_version: EMPLOYER_CONSENT_VERSION,
          source: 'profile',
          actor_user_id: userId,
        })
        if (logged.error) throw logged.error
      }
      return json({ ok: true, currentPhone, ...(await fullSummary(supabase, caregiver, currentPhone)) })
    }

    if (payload.action !== 'set') return json({ error: 'Unknown action.' }, 400)
    if (typeof payload.consent !== 'boolean') return json({ error: 'Invalid request.' }, 400)

    const source = payload.source === 'onboarding' ? 'onboarding' : 'profile'
    const row = await loadRow(supabase, caregiver.id)
    const blocked = await isBlocked(supabase, payload.phone)
    const plan = planConsentChange(row, caregiver.phone, blocked, {
      consent: payload.consent,
      phone: payload.phone,
      version: payload.version,
      source,
    })
    if ('error' in plan) return json({ ok: false, error: plan.error, blocked: plan.blocked === true })

    let currentPhone = caregiver.phone
    if (plan.newPhone) {
      const digits = plan.newPhone.slice(2)
      currentPhone = `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
      const { error } = await supabase.from('caregivers').update({ phone: currentPhone }).eq('id', caregiver.id)
      if (error) throw error
    }

    if (plan.write === 'grant') {
      const { error } = await supabase.from('sms_notification_consent').upsert(
        {
          caregiver_id: caregiver.id,
          company_id: caregiver.company_id,
          sms_consent: true,
          sms_consent_phone: plan.phone,
          sms_consent_version: payload.version,
          last_source: source,
          last_actor_user_id: userId,
        },
        { onConflict: 'caregiver_id' }
      )
      if (error) throw error
    } else if (plan.write === 'withdraw') {
      const { error } = await supabase
        .from('sms_notification_consent')
        .update({ sms_consent: false, last_source: source, last_actor_user_id: userId })
        .eq('caregiver_id', caregiver.id)
      if (error) throw error
    }

    return json({ ok: true, currentPhone, ...(await fullSummary(supabase, caregiver, currentPhone)) })
  } catch (error) {
    console.error('sms-consent failed:', (error as Error).message)
    return json({ error: 'Could not load text message preferences.' }, 500)
  }
})
