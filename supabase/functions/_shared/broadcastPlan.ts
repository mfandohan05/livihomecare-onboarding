import { applyTemplate, analyzeSms, firstNameOf, normalizePhoneE164 } from './smsText.ts'
import { isAllowed } from './sms.ts'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const MAX_SMS_SEGMENTS = 10

export const smsFooter = (companyName: string) => `\n\n${companyName}. Reply STOP to opt out.`

export type Channel = 'email' | 'sms'
export type Recipient = { id: string; name: string; email: string | null; phone: string | null }
export type Plan = {
  caregiverId: string
  name: string
  channel: Channel
  to: string
  status: 'queued' | 'skipped'
  skipReason?: string
}

export function planEmail(recipients: Recipient[]): Plan[] {
  const seen = new Set<string>()
  return recipients.map((cg) => {
    const email = (cg.email || '').trim().toLowerCase()
    let reason: string | undefined
    if (!email) reason = 'no_email'
    else if (!EMAIL_RE.test(email)) reason = 'invalid_email'
    else if (seen.has(email)) reason = 'duplicate_email'
    if (email && !reason) seen.add(email)
    return { caregiverId: cg.id, name: cg.name, channel: 'email', to: email, status: reason ? 'skipped' : 'queued', skipReason: reason } as Plan
  })
}

export function planSms(
  recipients: Recipient[],
  consent: Map<string, string>,
  mode: 'mock' | 'live',
  companyName: string,
  smsBody: string
): Plan[] {
  const seen = new Set<string>()
  return recipients.map((cg) => {
    const raw = (cg.phone || '').trim()
    const phone = normalizePhoneE164(raw)
    const status = consent.get(cg.id)
    let reason: string | undefined
    if (!raw) reason = 'no_phone'
    else if (!phone) reason = 'invalid_phone'
    else if (status === 'opted_out') reason = 'opted_out'
    else if (status !== 'opted_in') reason = 'no_consent'
    else if (seen.has(phone)) reason = 'duplicate_phone'
    else if (mode === 'live' && !isAllowed('sms', phone)) reason = 'not_allowlisted'
    else {
      const text = applyTemplate(smsBody, { first_name: firstNameOf(cg.name), company_name: companyName }) + smsFooter(companyName)
      if (analyzeSms(text).segments > MAX_SMS_SEGMENTS) reason = 'too_long'
    }
    if (phone && !reason) seen.add(phone)
    return { caregiverId: cg.id, name: cg.name, channel: 'sms', to: phone || '', status: reason ? 'skipped' : 'queued', skipReason: reason } as Plan
  })
}

export function tally(plans: Plan[]) {
  const skippedReasons: Record<string, number> = {}
  let skipped = 0
  for (const p of plans) {
    if (p.status === 'skipped') {
      skipped++
      skippedReasons[p.skipReason!] = (skippedReasons[p.skipReason!] ?? 0) + 1
    }
  }
  return { eligible: plans.length - skipped, skipped, skippedReasons }
}

