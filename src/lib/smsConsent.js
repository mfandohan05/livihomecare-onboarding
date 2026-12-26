import { supabase } from './supabase'
import { functionError } from './functionError'

export const NOTIFICATION_CONSENT_VERSION = 'notifications-2026-12-23'

export const NOTIFICATION_DISCLOSURE =
  'I agree to receive automated text messages from Ready, Set, Onboard! regarding account verification, onboarding reminders, document expirations, and training notifications. Message frequency varies. Message and data rates may apply. Reply STOP to unsubscribe or HELP for assistance.'

export const EMPLOYER_CONSENT_VERSION = 'employer-2026-12-24'

export const employerDisclosure = (companyName) =>
  `I agree to receive automated text messages from ${companyName || 'my employer'} through Ready, Set, Onboard! about open shifts, important updates and reminders. Message frequency varies. Message and data rates may apply. Reply STOP to unsubscribe or HELP for assistance.`

export const SMS_CHANGED_EVENT = 'sms-consent-changed'

export const SMS_STATUS_LABELS = {
  subscribed: 'Subscribed',
  not_subscribed: 'Not subscribed',
  opted_out: 'Opted out',
}

async function invoke(body) {
  const { data, error } = await supabase.functions.invoke('sms-consent', { body })
  if (error) return { ok: false, error: await functionError(error, 'Could not reach text message preferences.') }
  return { ok: true, ...data }
}

export async function loadSmsStatus(companyId) {
  const result = await invoke({ action: 'status', companyId })
  return result.ok ? result : null
}

export async function loadSmsStatusForAdmin(caregiverId) {
  const result = await invoke({ action: 'admin-status', caregiverId })
  return result.ok ? result : null
}

export function saveSmsConsent({ companyId, consent, phone, source }) {
  return invoke({ action: 'set', companyId, consent, phone, source, version: NOTIFICATION_CONSENT_VERSION })
}

export function saveEmployerConsent({ companyId, consent, phone }) {
  return invoke({ action: 'set-employer', companyId, consent, phone, version: EMPLOYER_CONSENT_VERSION })
}
