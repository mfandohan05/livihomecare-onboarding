import { serviceClient } from '../_shared/caregiverAccess.ts'
import { normalizePhoneE164 } from '../_shared/smsText.ts'
import { validTwilioSignature } from '../_shared/twilioSignature.ts'

// Twilio calls this directly, so it cannot carry a Supabase JWT. Deploy with
// --no-verify-jwt; the X-Twilio-Signature check below is the authentication.
// Nothing is read or written until the signature is valid.

const STOP_WORDS = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'REVOKE', 'OPTOUT'])
const START_WORDS = new Set(['START', 'YES', 'UNSTOP'])

async function recordPlatformKeyword(supabase: ReturnType<typeof serviceClient>, phone: string, isStop: boolean) {
  const suppression = isStop
    ? await supabase.from('sms_phone_suppressions').upsert({ phone }, { onConflict: 'phone', ignoreDuplicates: true })
    : await supabase.from('sms_phone_suppressions').delete().eq('phone', phone)
  if (suppression.error) throw suppression.error

  if (isStop) {
    const { error } = await supabase
      .from('sms_notification_consent')
      .update({ sms_consent: false, last_source: 'twilio_stop', last_actor_user_id: null })
      .eq('sms_consent_phone', phone)
      .eq('sms_consent', true)
    if (error) throw error
  }

  const { error } = await supabase
    .from('sms_consent_events')
    .insert({ phone, event: isStop ? 'stop' : 'start', source: isStop ? 'twilio_stop' : 'twilio_start' })
  if (error) throw error
}

const xml = () =>
  new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', {
    status: 200,
    headers: { 'Content-Type': 'text/xml' },
  })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  const authToken = Deno.env.get('TWILIO_AUTH_TOKEN')
  const publicUrl = Deno.env.get('TWILIO_WEBHOOK_URL') // the exact URL configured in Twilio
  const signature = req.headers.get('X-Twilio-Signature') || ''
  if (!authToken || !publicUrl || !signature) return new Response('Forbidden', { status: 403 })

  const params = new URLSearchParams(await req.text())
  if (!(await validTwilioSignature(publicUrl, params, signature, authToken))) {
    return new Response('Forbidden', { status: 403 })
  }

  const supabase = serviceClient()

  try {
    const messageSid = params.get('MessageSid')
    const body = params.get('Body')

    // Inbound message from a caregiver (Body present). Delivery-status callbacks have no Body.
    if (body !== null) {
      const word = body.trim().toUpperCase()
      const isStop = STOP_WORDS.has(word)
      const isStart = START_WORDS.has(word)
      if (!isStop && !isStart) return xml() // HELP and everything else: Twilio's built-in handling replies

      const from = normalizePhoneE164(params.get('From'))
      if (!from) return xml()

      let platformFailed = false
      try {
        await recordPlatformKeyword(supabase, from, isStop)
      } catch (e) {
        platformFailed = true
        console.error('twilio-webhook: platform consent update failed', (e as Error).message)
      }
      const reply = () => (platformFailed ? new Response('Error', { status: 500 }) : xml())

      // Tie the number to a company through the Messaging Service / number it was sent to.
      const serviceSid = params.get('MessagingServiceSid')
      const to = params.get('To')
      let companyQuery = supabase.from('company_data').select('company_id')
      if (serviceSid) companyQuery = companyQuery.eq('sms_messaging_service_sid', serviceSid)
      else if (to) companyQuery = companyQuery.eq('sms_from_number', to)
      else return reply()
      const { data: companies } = await companyQuery
      if (!companies || companies.length !== 1) {
        console.log('twilio-webhook: inbound with no unique company match')
        return reply()
      }
      const companyId = companies[0].company_id as string

      const { data: caregivers } = await supabase
        .from('caregivers')
        .select('id, phone')
        .eq('company_id', companyId)
        .not('phone', 'is', null)
      const matches = (caregivers ?? []).filter((c) => normalizePhoneE164(c.phone) === from)

      if (matches.length > 0) {
        let change = supabase
          .from('caregiver_sms_consent')
          .update({
            status: isStop ? 'opted_out' : 'opted_in',
            source: isStop ? 'twilio_stop' : 'twilio_start',
            updated_at: new Date().toISOString(),
          })
          .eq('company_id', companyId)
          .in('caregiver_id', matches.map((c) => c.id))
          .eq('status', isStop ? 'opted_in' : 'opted_out')
        if (!isStop) change = change.eq('source', 'twilio_stop')
        const { error } = await change
        if (error) throw error
      }
      console.log(JSON.stringify({ fn: 'twilio-webhook', kind: isStop ? 'stop' : 'start', companyId, matched: matches.length }))
      return reply()
    }

    // Delivery status callback.
    const status = params.get('MessageStatus')
    if (messageSid && status) {
      const update: Record<string, unknown> | null =
        status === 'delivered' ? { status: 'delivered' }
        : status === 'failed' || status === 'undelivered'
          ? { status: 'failed', error_code: params.get('ErrorCode'), error: `Carrier status: ${status}` }
          : null
      if (update) {
        await supabase
          .from('broadcast_recipients')
          .update({ ...update, updated_at: new Date().toISOString() })
          .eq('provider', 'twilio')
          .eq('provider_message_id', messageSid)
      }
    }
    return xml()
  } catch (e) {
    console.error('twilio-webhook failed:', (e as Error).message)
    return new Response('Error', { status: 500 })
  }
})
