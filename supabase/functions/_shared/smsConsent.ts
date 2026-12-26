import { normalizePhoneE164 } from './smsText.ts'

export const NOTIFICATION_CONSENT_VERSION = 'notifications-2026-12-23'
export const VERIFICATION_CONSENT_VERSION = 'verification-2026-12-23'

export const EMPLOYER_CONSENT_VERSION = 'employer-2026-12-24'

export const INVALID_PHONE_MESSAGE = 'Enter a valid US mobile number to receive text messages.'
export const BLOCKED_MESSAGE =
  'This number replied STOP. Reply START to our last text message before subscribing again.'

export type ConsentRow = {
  sms_consent: boolean
  sms_consent_at: string | null
  sms_consent_version: string | null
  sms_consent_phone: string | null
  sms_opted_out_at: string | null
}

export type ConsentStatus = 'subscribed' | 'not_subscribed' | 'opted_out'

export function consentStatus(row: ConsentRow | null, currentPhone: unknown, blocked: boolean): ConsentStatus {
  if (blocked) return 'opted_out'
  const phone = normalizePhoneE164(currentPhone)
  if (!row || !phone || row.sms_consent_phone !== phone) return 'not_subscribed'
  if (row.sms_consent) return 'subscribed'
  return row.sms_opted_out_at ? 'opted_out' : 'not_subscribed'
}

export function employerStatus(row: { status: string } | null, blocked: boolean): ConsentStatus {
  if (blocked) return 'opted_out'
  if (row?.status === 'opted_in') return 'subscribed'
  return row ? 'opted_out' : 'not_subscribed'
}

export type ConsentRequest = {
  consent: boolean
  phone: unknown
  version: unknown
  source: 'onboarding' | 'profile'
}

export type ConsentPlan =
  | { error: string; blocked?: boolean }
  | { newPhone: string | null; write: 'grant' | 'withdraw' | 'none'; phone: string | null }

export function planConsentChange(
  row: ConsentRow | null,
  currentPhone: unknown,
  blocked: boolean,
  request: ConsentRequest
): ConsentPlan {
  const phone = normalizePhoneE164(request.phone)
  const current = normalizePhoneE164(currentPhone)

  if (request.consent) {
    if (!phone) return { error: INVALID_PHONE_MESSAGE }
    if (request.version !== NOTIFICATION_CONSENT_VERSION) {
      return { error: 'The consent wording has changed. Refresh the page and try again.' }
    }
    if (blocked) return { error: BLOCKED_MESSAGE, blocked: true }
    const unchanged =
      !!row?.sms_consent && row.sms_consent_phone === phone && row.sms_consent_version === request.version
    return { newPhone: phone !== current ? phone : null, write: unchanged ? 'none' : 'grant', phone }
  }

  const updatesPhone = request.source === 'profile' && typeof request.phone === 'string' && request.phone.trim() !== ''
  if (updatesPhone && !phone) return { error: 'Enter a valid US mobile number.' }
  return {
    newPhone: updatesPhone && phone !== current ? phone : null,
    write: row?.sms_consent ? 'withdraw' : 'none',
    phone,
  }
}
