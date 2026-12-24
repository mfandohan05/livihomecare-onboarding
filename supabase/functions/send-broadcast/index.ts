import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { requireAdminContext } from '../_shared/requireAdmin.ts'
import { applyTemplate, analyzeSms, firstNameOf } from '../_shared/smsText.ts'
import { getSmsMode, sendSms, smsUnavailableReason } from '../_shared/sms.ts'
import {
  planEmail,
  planSms,
  smsFooter,
  tally,
  type Channel,
  type Plan,
  type Recipient,
} from '../_shared/broadcastPlan.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HEX_RE = /^#[0-9a-f]{6}$/i

const MAX_RECIPIENTS = Number(Deno.env.get('BROADCAST_MAX_RECIPIENTS') || 300)
const MAX_PER_HOUR = Number(Deno.env.get('BROADCAST_MAX_PER_HOUR') || 5)
const CONCURRENCY = 3
const MAX_BODY = 2000
const MAX_SUBJECT = 150
const MAX_SMS_BODY = 1000
const SMS_CONCURRENCY = 2

const portalDomain = 'rsonboard.com'
const senderEmail = 'onboarding@rsonboard.com'

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let i = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++]
      try { await fn(item) } catch (e) { console.error('send-broadcast worker error:', (e as Error).message) }
    }
  })
  await Promise.all(workers)
}

type Company = {
  company_name: string | null
  primary_color: string | null
  support_email: string | null
  phone: string | null
  sms_enabled: boolean | null
  sms_messaging_service_sid: string | null
  sms_from_number: string | null
}

function buildEmail(opts: {
  companyName: string; subject: string; body: string
  primaryColor: string; supportEmail: string; supportPhone: string
}) {
  const { companyName, subject, body, primaryColor, supportEmail, supportPhone } = opts
  const logoUrl = `https://${portalDomain}/logo.png`
  const contactText = `Questions? Contact us at ${supportEmail}${supportPhone ? ` or call ${supportPhone}` : ''}.`
  const text = `${body}\n\n--\n${companyName}\n${contactText}`
  const html = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
      <img src="${logoUrl}" alt="${escapeHtml(companyName)}" style="width: 100px; margin-bottom: 32px;" />
      <h1 style="font-size: 22px; font-weight: 700; margin-bottom: 16px; color: #111;">${escapeHtml(subject)}</h1>
      <div style="color: #333; font-size: 15px; line-height: 1.6; margin-bottom: 32px;">
        ${escapeHtml(body).replace(/\r?\n/g, '<br />')}
      </div>
      <hr style="border: none; border-top: 1px solid #eee; margin-bottom: 24px;" />
      <p style="color: #888; font-size: 13px;">
        Questions? Contact us at
        <a href="mailto:${escapeHtml(supportEmail)}" style="color: ${primaryColor};">${escapeHtml(supportEmail)}</a>${supportPhone ? ` or call <a href="tel:${supportPhone.replace(/\D/g, '')}" style="color: ${primaryColor};">${escapeHtml(supportPhone)}</a>` : ''}.
      </p>
      <p style="color: #888; font-size: 13px;">${escapeHtml(companyName)}</p>
    </div>`
  return { html, text }
}

type SendResult = { ok: boolean; providerId?: string; errorCode?: string; error?: string }
type EmailResult = { ok: boolean; providerId?: string; errorCode?: string; error?: string }

async function sendEmail(payload: Record<string, unknown>): Promise<EmailResult> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
        },
        body: JSON.stringify(payload),
      })
      if (res.status === 429 && attempt < 2) { await sleep(700 * (attempt + 1)); continue }
      const data = await res.json().catch(() => ({}))
      if (res.ok) return { ok: true, providerId: data.id }
      return { ok: false, errorCode: String(res.status), error: String(data.message ?? 'Resend request failed').slice(0, 300) }
    } catch (e) {
      return { ok: false, errorCode: 'network', error: String((e as Error).message).slice(0, 300) }
    }
  }
  return { ok: false, errorCode: '429', error: 'Resend rate limit' }
}

async function loadConsent(supabase: SupabaseClient, companyId: string, ids: string[]) {
  const consent = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase
      .from('caregiver_sms_consent')
      .select('caregiver_id, status')
      .eq('company_id', companyId)
      .in('caregiver_id', ids.slice(i, i + 100))
    if (error) throw new Error('Consent lookup failed')
    for (const row of data ?? []) consent.set(row.caregiver_id, row.status)
  }
  return consent
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  let admin
  try {
    admin = await requireAdminContext(req)
  } catch {
    return json({ error: 'Unauthorized' }, 401)
  }
  const { supabase, companyId } = admin

  let payload: Record<string, unknown>
  try { payload = await req.json() } catch { return json({ error: 'Invalid JSON' }, 400) }

  try {
    const { data: company } = await supabase
      .from('company_data')
      .select('company_name, primary_color, support_email, phone, sms_enabled, sms_messaging_service_sid, sms_from_number')
      .eq('company_id', companyId)
      .maybeSingle<Company>()

    const smsMode = getSmsMode()
    const smsBlocked = smsUnavailableReason(smsMode, company ?? null)

    if (payload.action === 'config') {
      return json({
        maxRecipients: MAX_RECIPIENTS,
        maxPerHour: MAX_PER_HOUR,
        maxSubject: MAX_SUBJECT,
        maxBody: MAX_BODY,
        maxSmsBody: MAX_SMS_BODY,
        companyName: company?.company_name ?? '',
        sms: { available: !smsBlocked, reason: smsBlocked, mode: smsMode },
      })
    }

    const preview = payload.action === 'preview'

    const channelsRaw = payload.channels === undefined ? ['email'] : payload.channels
    if (
      !Array.isArray(channelsRaw) || channelsRaw.length === 0 ||
      !channelsRaw.every((c) => c === 'email' || c === 'sms')
    ) {
      return json({ error: 'Choose email, text message, or both.' }, 400)
    }
    const wantEmail = channelsRaw.includes('email')
    const wantSms = channelsRaw.includes('sms')
    const channels: Channel[] = [...(wantEmail ? ['email' as const] : []), ...(wantSms ? ['sms' as const] : [])]

    const rawBody = typeof payload.body === 'string' ? payload.body.trim() : ''
    const rawSubject = typeof payload.subject === 'string' ? payload.subject.trim() : ''
    const rawSmsBody = typeof payload.smsBody === 'string' ? payload.smsBody.trim() : ''
    if (wantEmail) {
      if (!rawSubject || rawSubject.length > MAX_SUBJECT) return json({ error: `Subject must be 1-${MAX_SUBJECT} characters.` }, 400)
      if (!rawBody || rawBody.length > MAX_BODY) return json({ error: `Message must be 1-${MAX_BODY} characters.` }, 400)
    }
    if (wantSms) {
      if (!rawSmsBody || rawSmsBody.length > MAX_SMS_BODY) return json({ error: `Text message must be 1-${MAX_SMS_BODY} characters.` }, 400)
      if (smsBlocked) return json({ error: smsBlocked }, 400)
    }

    const recipientMode = payload.recipientMode
    if (recipientMode !== 'all' && recipientMode !== 'selected' && recipientMode !== 'single') {
      return json({ error: 'Invalid recipient mode.' }, 400)
    }

    const idempotencyKey = payload.idempotencyKey
    if (!preview && (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 100)) {
      return json({ error: 'Missing idempotency key.' }, 400)
    }

    let requestedIds: string[] = []
    if (recipientMode !== 'all') {
      const ids = Array.isArray(payload.caregiverIds) ? payload.caregiverIds : []
      requestedIds = [...new Set(ids.filter((x): x is string => typeof x === 'string' && UUID_RE.test(x)))]
      if (requestedIds.length === 0) return json({ error: 'No recipients selected.' }, 400)
      if (recipientMode === 'single' && requestedIds.length !== 1) return json({ error: 'Single mode takes exactly one recipient.' }, 400)
      if (requestedIds.length > MAX_RECIPIENTS) return json({ error: `At most ${MAX_RECIPIENTS} recipients per broadcast.` }, 400)
    }

    const findExisting = async () => {
      const { data } = await supabase
        .from('broadcasts')
        .select('id, status, counts')
        .eq('company_id', companyId)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle()
      return data
    }

    if (!preview) {
      const existing = await findExisting()
      if (existing) return json({ broadcastId: existing.id, status: existing.status, counts: existing.counts, duplicate: true })

      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
      const { count: recentCount } = await supabase
        .from('broadcasts')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', companyId)
        .eq('created_by', admin.userId)
        .gte('created_at', since)
      if ((recentCount ?? 0) >= MAX_PER_HOUR) {
        return json({ error: `Rate limit reached: ${MAX_PER_HOUR} broadcasts per hour.` }, 429)
      }
    }

    let cgQuery = supabase
      .from('caregivers')
      .select('id, name, email, phone')
      .eq('company_id', companyId)
      .eq('status', 'completed')
    if (recipientMode !== 'all') cgQuery = cgQuery.in('id', requestedIds)
    const { data: caregivers, error: cgErr } = await cgQuery
    if (cgErr) throw new Error('Recipient lookup failed')
    const recipients: Recipient[] = caregivers ?? []
    if (recipients.length === 0) return json({ error: 'No eligible recipients.' }, 400)
    if (recipients.length > MAX_RECIPIENTS) {
      return json({ error: `That would message ${recipients.length} people; the limit is ${MAX_RECIPIENTS} per broadcast.` }, 400)
    }
    const ignoredIds = recipientMode === 'all' ? 0 : requestedIds.length - recipients.length

    const companyName = company?.company_name || 'your employer'
    const primaryColor = company?.primary_color && HEX_RE.test(company.primary_color) ? company.primary_color : '#577C09'
    const supportEmail = company?.support_email || 'office@livihomecare.com'
    const supportPhone = company?.phone || ''

    const emailPlan = wantEmail ? planEmail(recipients) : []
    const consent = wantSms ? await loadConsent(supabase, companyId, recipients.map((r) => r.id)) : new Map<string, string>()
    const smsPlan = wantSms ? planSms(recipients, consent, smsMode, companyName, rawSmsBody) : []
    const plan = [...emailPlan, ...smsPlan]

    const smsSegments = (p: Plan) => {
      const cg = recipients.find((r) => r.id === p.caregiverId)!
      const text = applyTemplate(rawSmsBody, { first_name: firstNameOf(cg.name), company_name: companyName }) + smsFooter(companyName)
      return analyzeSms(text)
    }
    const smsQueued = smsPlan.filter((p) => p.status === 'queued')
    const smsSegmentTotal = smsQueued.reduce((sum, p) => sum + smsSegments(p).segments, 0)

    if (preview) {
      const sample = recipients[0]
      const sampleVars = { first_name: firstNameOf(sample.name), company_name: companyName }
      const emailTally = tally(emailPlan)
      const smsTally = tally(smsPlan)
      const sampleSms = wantSms ? applyTemplate(rawSmsBody, sampleVars) + smsFooter(companyName) : null
      return json({
        preview: true,
        recipients: recipients.length,
        ignored_ids: ignoredIds,
        channels,
        smsMode: wantSms ? smsMode : null,
        email: wantEmail ? { eligible: emailTally.eligible, skipped: emailTally.skipped, skipped_reasons: emailTally.skippedReasons } : null,
        sms: wantSms
          ? {
            eligible: smsTally.eligible,
            skipped: smsTally.skipped,
            skipped_reasons: smsTally.skippedReasons,
            segments: smsSegmentTotal,
            encoding: sampleSms ? analyzeSms(sampleSms).encoding : null,
          }
          : null,
        sample: {
          name: firstNameOf(sample.name),
          subject: wantEmail ? applyTemplate(rawSubject, sampleVars) : null,
          email: wantEmail ? applyTemplate(rawBody, sampleVars) : null,
          sms: sampleSms,
        },
      })
    }

    const subjectForRecord = wantEmail ? rawSubject : `Text: ${rawSmsBody.replace(/\s+/g, ' ').slice(0, 60)}`
    const bodyForRecord = wantEmail ? rawBody : rawSmsBody
    const insertRow: Record<string, unknown> = {
      company_id: companyId,
      created_by: admin.userId,
      created_by_name: admin.name || admin.email || 'Admin',
      channels,
      subject: subjectForRecord,
      body: bodyForRecord,
      recipient_mode: recipientMode,
      idempotency_key: idempotencyKey,
      status: 'sending',
    }
    if (wantSms) insertRow.sms_body = rawSmsBody

    const { data: broadcast, error: bErr } = await supabase
      .from('broadcasts')
      .insert(insertRow)
      .select('id')
      .single()
    if (bErr || !broadcast) {
      if (bErr?.code === '23505') {
        const dup = await findExisting()
        if (dup) return json({ broadcastId: dup.id, status: dup.status, counts: dup.counts, duplicate: true })
      }
      console.error('send-broadcast: create failed', bErr?.code)
      throw new Error('Could not create broadcast')
    }
    const broadcastId = broadcast.id as string

    const rowKey = (p: Plan) => `${p.channel}:${p.caregiverId}`
    const rowIds = new Map<string, string>()
    for (let i = 0; i < plan.length; i += 200) {
      const chunk = plan.slice(i, i + 200)
      const { data: rows, error: rErr } = await supabase
        .from('broadcast_recipients')
        .insert(chunk.map((p) => ({
          broadcast_id: broadcastId,
          company_id: companyId,
          caregiver_id: p.caregiverId,
          channel: p.channel,
          status: p.status,
          skip_reason: p.skipReason ?? null,
        })))
        .select('id, caregiver_id, channel')
      if (rErr) throw new Error('Could not record recipients')
      for (const r of rows ?? []) rowIds.set(`${r.channel}:${r.caregiver_id}`, r.id)
    }

    const results: Record<Channel, { sent: number; failed: number; skipped: number }> = {
      email: { sent: 0, failed: 0, skipped: 0 },
      sms: { sent: 0, failed: 0, skipped: 0 },
    }
    for (const p of plan) if (p.status === 'skipped') results[p.channel].skipped++
    const emailTally = tally(emailPlan)
    const smsTally = tally(smsPlan)

    const record = async (p: Plan, r: SendResult, provider: string) => {
      results[p.channel][r.ok ? 'sent' : 'failed']++
      const { error } = await supabase
        .from('broadcast_recipients')
        .update({
          status: r.ok ? 'sent' : 'failed',
          provider,
          provider_message_id: r.providerId ?? null,
          error_code: r.errorCode ?? null,
          error: r.error ?? null,
          sent_at: r.ok ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', rowIds.get(rowKey(p))!)
        .eq('company_id', companyId)
      if (error) console.error('send-broadcast: could not record result', r.ok ? 'sent' : 'failed')
    }

    await pool(emailPlan.filter((p) => p.status === 'queued'), CONCURRENCY, async (p) => {
      const vars = { first_name: firstNameOf(p.name), company_name: companyName }
      const subject = applyTemplate(rawSubject, vars)
      const { html, text } = buildEmail({
        companyName, subject, body: applyTemplate(rawBody, vars),
        primaryColor, supportEmail, supportPhone,
      })
      const r = await sendEmail({
        from: `${companyName} <${senderEmail}>`,
        to: p.to,
        reply_to: supportEmail,
        subject,
        html,
        text,
      })
      await record(p, r, 'resend')
    })

    const senderCompany = {
      sms_enabled: company?.sms_enabled ?? null,
      sms_messaging_service_sid: company?.sms_messaging_service_sid ?? null,
      sms_from_number: company?.sms_from_number ?? null,
    }
    await pool(smsQueued, SMS_CONCURRENCY, async (p) => {
      const cg = recipients.find((r) => r.id === p.caregiverId)!
      const text = applyTemplate(rawSmsBody, { first_name: firstNameOf(cg.name), company_name: companyName }) + smsFooter(companyName)
      const r = await sendSms(smsMode, p.to, text, senderCompany, p.caregiverId)
      await record(p, r, r.provider)
    })

    const sent = results.email.sent + results.sms.sent
    const failed = results.email.failed + results.sms.failed
    const attempted = sent + failed
    const status = attempted > 0 && failed === attempted ? 'failed' : failed > 0 ? 'partial' : 'completed'
    const counts: Record<string, unknown> = {
      recipients: recipients.length,
      ignored_ids: ignoredIds,
      channels,
    }
    if (wantEmail) {
      counts.email = results.email
      counts.skipped_reasons = emailTally.skippedReasons
    }
    if (wantSms) {
      counts.sms = { ...results.sms, segments: smsSegmentTotal, mode: smsMode }
      counts.sms_skipped_reasons = smsTally.skippedReasons
    }

    await supabase.from('broadcasts').update({ status, counts }).eq('id', broadcastId).eq('company_id', companyId)

    const { error: auditErr } = await supabase.from('audit_logs').insert({
      admin_id: admin.userId,
      admin_email: admin.email,
      action: 'sent_broadcast',
      company_id: companyId,
      metadata: {
        admin_name: admin.name,
        broadcast_id: broadcastId,
        subject: subjectForRecord,
        channels,
        recipient_mode: recipientMode,
        counts,
      },
    })
    if (auditErr) console.error('send-broadcast: audit log failed')

    console.log(JSON.stringify({
      fn: 'send-broadcast', broadcastId, companyId, adminId: admin.userId, status, channels, email: results.email, sms: results.sms,
    }))

    return json({ broadcastId, status, counts, duplicate: false })
  } catch (error) {
    console.error('send-broadcast failed:', (error as Error).message)
    return json({ error: 'Broadcast failed. Check the history before retrying.' }, 500)
  }
})
