import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isAllowed } from './sms.ts'
import { normalizePhoneE164 } from './smsText.ts'
import { maskPhone } from './twilio.ts'
import { verifyChannelMode } from './twilioVerify.ts'
import type { CaregiverForVerification } from './caregiverVerification.ts'

export type SmsVerifyOptions = {
  available: boolean
  phone: string | null
  maskedPhone: string | null
  mode: 'mock' | 'live'
}

export async function smsVerifyOptions(
  supabase: SupabaseClient,
  caregiver: CaregiverForVerification
): Promise<SmsVerifyOptions> {
  const channel = verifyChannelMode()
  const none = { available: false, phone: null, maskedPhone: null, mode: channel.mode }
  if (!channel.ready) return none

  const phone = normalizePhoneE164(caregiver.phone)
  if (!phone) return none
  if (channel.mode === 'live' && !isAllowed('sms', phone)) return none

  const { data: company } = await supabase
    .from('company_data')
    .select('sms_enabled')
    .eq('company_id', caregiver.company_id)
    .maybeSingle()
  if (!company?.sms_enabled) return none

  return { available: true, phone, maskedPhone: maskPhone(phone), mode: channel.mode }
}
