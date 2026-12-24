import { getSmsMode, isAllowed, type SmsMode } from './sms.ts'
import { isDevelopmentEnv, missingTwilioCredentials, twilioAuth, twilioErrorInfo, twilioRequest } from './twilio.ts'

export const MOCK_VERIFY_CODE = '123456'

const VERIFY_SID_RE = /^VA[a-f0-9]{32}$/i

export type VerifyResult = {
  ok: boolean
  status?: 'pending' | 'approved' | 'denied' | 'expired'
  errorCode?: string
  error?: string
  throttled?: boolean
}

export function missingVerifyConfig(): string[] {
  const missing: string[] = []
  if (Deno.env.get('SMS_LIVE_ENABLED') !== 'true') missing.push('SMS_LIVE_ENABLED=true')
  missing.push(...missingTwilioCredentials())
  if (!VERIFY_SID_RE.test(Deno.env.get('TWILIO_VERIFY_SERVICE_SID') || '')) missing.push('TWILIO_VERIFY_SERVICE_SID')
  return missing
}

export function verifyChannelMode(): { mode: SmsMode; ready: boolean; reason: string | null } {
  const mode = getSmsMode()
  if (mode === 'mock') {
    const explicit = (Deno.env.get('SMS_MODE') || '').toLowerCase() === 'mock'
    if (!isDevelopmentEnv() || !explicit) {
      return { mode, ready: false, reason: 'Mock verification requires APP_ENV=development and SMS_MODE=mock.' }
    }
    return { mode, ready: true, reason: null }
  }
  const missing = missingVerifyConfig()
  if (missing.length > 0) return { mode, ready: false, reason: 'Text message verification is not configured.' }
  return { mode, ready: true, reason: null }
}

function verifyUrl(resource: 'Verifications' | 'VerificationCheck'): string {
  return `https://verify.twilio.com/v2/Services/${Deno.env.get('TWILIO_VERIFY_SERVICE_SID')}/${resource}`
}

export async function startVerification(mode: SmsMode, to: string): Promise<VerifyResult> {
  if (mode === 'mock') return { ok: true, status: 'pending' }
  if (!isAllowed('sms', to)) return { ok: false, errorCode: 'not_allowlisted', error: 'Recipient is not on the SMS allowlist' }
  if (!twilioAuth() || missingVerifyConfig().length > 0) {
    return { ok: false, errorCode: 'not_configured', error: 'Verification is not configured' }
  }
  try {
    const res = await twilioRequest(verifyUrl('Verifications'), 'POST', { To: to, Channel: 'sms' })
    if (res.ok) return { ok: true, status: 'pending' }
    return { ok: false, throttled: res.status === 429, ...twilioErrorInfo(res) }
  } catch (e) {
    return { ok: false, errorCode: 'network', error: String((e as Error).message).slice(0, 100) }
  }
}

export async function checkVerification(mode: SmsMode, to: string, code: string): Promise<VerifyResult> {
  if (!/^\d{6}$/.test(code)) return { ok: true, status: 'denied' }
  if (mode === 'mock') return { ok: true, status: code === MOCK_VERIFY_CODE ? 'approved' : 'denied' }
  if (!isAllowed('sms', to)) return { ok: false, errorCode: 'not_allowlisted', error: 'Recipient is not on the SMS allowlist' }
  if (!twilioAuth() || missingVerifyConfig().length > 0) {
    return { ok: false, errorCode: 'not_configured', error: 'Verification is not configured' }
  }
  try {
    const res = await twilioRequest(verifyUrl('VerificationCheck'), 'POST', { To: to, Code: code })
    if (res.status === 404) return { ok: true, status: 'expired' }
    if (!res.ok) return { ok: false, throttled: res.status === 429, ...twilioErrorInfo(res) }
    return { ok: true, status: res.json.status === 'approved' ? 'approved' : 'denied' }
  } catch (e) {
    return { ok: false, errorCode: 'network', error: String((e as Error).message).slice(0, 100) }
  }
}
