// SMS provider layer. Mode is chosen by the SMS_MODE secret:
//   mock (default) - never calls Twilio; returns a clearly marked fake id and can
//                    simulate failures (see below)
//   live           - real Twilio send using the company's configured sender, and
//                    only when SMS_LIVE_ENABLED=true. Works with a Twilio trial
//                    account too (trial can only reach verified numbers).
// Going live is therefore secrets + company_data configuration only.
//
// Mock failure simulation (no secrets needed, mock only):
//   - recipient phone is one of MOCK_FAILURE_NUMBERS (mirrors Twilio's magic numbers)
//   - SMS_MOCK_FAIL_IDS = comma-separated caregiver ids that should fail
//   - SMS_MOCK_FAIL_ALL=true makes every mock send fail

import {
  isProductionEnv,
  missingTwilioCredentials,
  redactMessage,
  twilioAuth,
  twilioErrorInfo,
  twilioRequest,
} from './twilio.ts'

export type SmsMode = 'mock' | 'live'

export type CompanySender = {
  sms_enabled: boolean | null
  sms_messaging_service_sid: string | null
  sms_from_number: string | null
}

export type MockScenario = 'success' | 'invalid_number' | 'opted_out' | 'carrier_failure' | 'unreachable'

export type SmsResult = {
  ok: boolean
  provider: 'mock' | 'twilio'
  providerId?: string
  errorCode?: string
  error?: string
}

export const MOCK_FAILURE_NUMBERS: Record<string, { code: string; error: string }> = {
  '+15005550001': { code: '21211', error: 'Invalid To phone number (simulated)' },
  '+15005550002': { code: '21612', error: 'Cannot route to this number (simulated)' },
  '+15005550004': { code: '21610', error: 'Recipient is blocked / has opted out (simulated)' },
  '+15005550009': { code: '21614', error: 'Number cannot receive SMS (simulated)' },
}

export function getSmsMode(): SmsMode {
  const m = (Deno.env.get('SMS_MODE') || '').toLowerCase()
  return m === 'live' ? 'live' : 'mock'
}

export type Sender = { messagingServiceSid: string | null; fromNumber: string | null }

export function resolveSender(company: CompanySender | null): Sender {
  if (company?.sms_messaging_service_sid || company?.sms_from_number) {
    return { messagingServiceSid: company.sms_messaging_service_sid, fromNumber: company.sms_from_number }
  }
  if (isProductionEnv()) return { messagingServiceSid: null, fromNumber: null }
  return {
    messagingServiceSid: Deno.env.get('TWILIO_MESSAGING_SERVICE_SID') || null,
    fromNumber: Deno.env.get('TWILIO_FROM_NUMBER') || null,
  }
}

export function missingMessagingConfig(company: CompanySender | null): string[] {
  const missing: string[] = []
  if (Deno.env.get('SMS_LIVE_ENABLED') !== 'true') missing.push('SMS_LIVE_ENABLED=true')
  missing.push(...missingTwilioCredentials())
  const sender = resolveSender(company)
  if (!sender.messagingServiceSid && !sender.fromNumber) {
    missing.push('TWILIO_MESSAGING_SERVICE_SID or TWILIO_FROM_NUMBER')
  }
  return missing
}

export function smsUnavailableReason(mode: SmsMode, company: CompanySender | null): string | null {
  if (!company?.sms_enabled) return 'SMS is not enabled for this company.'
  if (mode === 'live') {
    if (Deno.env.get('SMS_LIVE_ENABLED') !== 'true') return 'Live SMS has not been switched on.'
    if (missingTwilioCredentials().length > 0) return 'Live SMS is missing Twilio credentials.'
    const sender = resolveSender(company)
    if (!sender.messagingServiceSid && !sender.fromNumber) return 'No SMS sender is configured for this company.'
  }
  return null
}

export function isProduction(): boolean {
  return isProductionEnv()
}

function parseList(name: string): Set<string> {
  return new Set(
    (Deno.env.get(name) || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  )
}

export function isAllowed(kind: 'sms' | 'email', value: string): boolean {
  if (isProduction()) return true
  return parseList(kind === 'sms' ? 'SMS_ALLOWLIST' : 'EMAIL_ALLOWLIST').has(value.toLowerCase())
}

export function allowlistSize(): number {
  return parseList('SMS_ALLOWLIST').size
}

const SCENARIO_FAILURES: Record<Exclude<MockScenario, 'success'>, { code: string; error: string }> = {
  invalid_number: { code: '21211', error: 'Invalid To phone number (simulated)' },
  opted_out: { code: '21610', error: 'Recipient is blocked / has opted out (simulated)' },
  carrier_failure: { code: '30008', error: 'Simulated delivery failure (mock)' },
  unreachable: { code: '21614', error: 'Number cannot receive SMS (simulated)' },
}

export async function sendSms(
  mode: SmsMode,
  to: string,
  body: string,
  company: CompanySender,
  caregiverId?: string,
  scenario: MockScenario = 'success'
): Promise<SmsResult> {
  if (mode === 'mock') {
    const failIds = parseList('SMS_MOCK_FAIL_IDS')
    const sim = MOCK_FAILURE_NUMBERS[to]
    if (sim) return { ok: false, provider: 'mock', errorCode: sim.code, error: sim.error }
    if (scenario !== 'success') {
      const failure = SCENARIO_FAILURES[scenario]
      if (failure) return { ok: false, provider: 'mock', errorCode: failure.code, error: failure.error }
    }
    if (Deno.env.get('SMS_MOCK_FAIL_ALL') === 'true' || (caregiverId && failIds.has(caregiverId.toLowerCase()))) {
      return { ok: false, provider: 'mock', errorCode: '30008', error: 'Simulated delivery failure (mock)' }
    }
    return { ok: true, provider: 'mock', providerId: `MOCK-${crypto.randomUUID()}` }
  }

  if (smsUnavailableReason('live', company)) {
    return { ok: false, provider: 'twilio', errorCode: 'not_configured', error: 'Live SMS is not configured' }
  }
  if (!isAllowed('sms', to)) {
    return { ok: false, provider: 'twilio', errorCode: 'not_allowlisted', error: 'Recipient is not on the SMS allowlist' }
  }
  const auth = twilioAuth()
  if (!auth) return { ok: false, provider: 'twilio', errorCode: 'not_configured', error: 'Live SMS is not configured' }

  const fields: Record<string, string> = { To: to, Body: body }
  const sender = resolveSender(company)
  if (sender.messagingServiceSid) fields.MessagingServiceSid = sender.messagingServiceSid
  else fields.From = sender.fromNumber!
  const callbackBase = Deno.env.get('TWILIO_WEBHOOK_URL')
  if (callbackBase) fields.StatusCallback = callbackBase

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await twilioRequest(
        `https://api.twilio.com/2010-04-01/Accounts/${auth.accountSid}/Messages.json`,
        'POST',
        fields
      )
      if (res.status === 429 && attempt < 2) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)))
        continue
      }
      if (res.ok && typeof res.json.sid === 'string') return { ok: true, provider: 'twilio', providerId: res.json.sid }
      return { ok: false, provider: 'twilio', ...twilioErrorInfo(res) }
    } catch (e) {
      return { ok: false, provider: 'twilio', errorCode: 'network', error: redactMessage(String((e as Error).message)) }
    }
  }
  return { ok: false, provider: 'twilio', errorCode: '429', error: 'Twilio rate limit' }
}

export type MessageStatus = { status: string; errorCode: string | null; error: string | null }

export async function getMessageStatus(mode: SmsMode, sid: string): Promise<MessageStatus> {
  if (mode === 'mock' || sid.startsWith('MOCK-')) return { status: 'delivered', errorCode: null, error: null }
  if (!/^(SM|MM)[a-f0-9]{32}$/i.test(sid)) return { status: 'unknown', errorCode: 'invalid_sid', error: 'Invalid message id' }
  const auth = twilioAuth()
  if (!auth) return { status: 'unknown', errorCode: 'not_configured', error: 'Live SMS is not configured' }
  try {
    const res = await twilioRequest(
      `https://api.twilio.com/2010-04-01/Accounts/${auth.accountSid}/Messages/${sid}.json`,
      'GET'
    )
    if (!res.ok) return { status: 'unknown', ...twilioErrorInfo(res) }
    const code = res.json.error_code
    return {
      status: String(res.json.status ?? 'unknown'),
      errorCode: code == null ? null : String(code),
      error: res.json.error_message ? redactMessage(String(res.json.error_message)) : null,
    }
  } catch (e) {
    return { status: 'unknown', errorCode: 'network', error: redactMessage(String((e as Error).message)) }
  }
}
