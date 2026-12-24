import { requirePlatformAdmin, studioCorsHeaders } from '../_shared/platformAdmin.ts'
import {
  allowlistSize,
  getMessageStatus,
  getSmsMode,
  isAllowed,
  missingMessagingConfig,
  sendSms,
  smsUnavailableReason,
  type MockScenario,
  type SmsMode,
} from '../_shared/sms.ts'
import { analyzeSms, normalizePhoneE164 } from '../_shared/smsText.ts'
import { appEnv, isDevelopmentEnv, maskPhone } from '../_shared/twilio.ts'
import {
  MOCK_VERIFY_CODE,
  checkVerification,
  missingVerifyConfig,
  startVerification,
} from '../_shared/twilioVerify.ts'
import { rateLimited } from '../_shared/rateLimit.ts'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...studioCorsHeaders, 'Content-Type': 'application/json' },
  })

const MAX_MESSAGE = 480
const WINDOW_MS = 10 * 60 * 1000
const SCENARIOS: MockScenario[] = ['success', 'invalid_number', 'opted_out', 'carrier_failure', 'unreachable']
const TEST_COMPANY = { sms_enabled: true, sms_messaging_service_sid: null, sms_from_number: null }
const MESSAGE_SID_RE = /^(SM|MM)[a-f0-9]{32}$/i

function effectiveMode(payload: Record<string, unknown>): SmsMode {
  return payload.forceMock === true ? 'mock' : getSmsMode()
}

function configSnapshot() {
  const serverMode = getSmsMode()
  const messagingMissing = missingMessagingConfig(TEST_COMPANY)
  const verifyMissing = missingVerifyConfig()
  return {
    enabled: true,
    appEnv: appEnv(),
    serverMode,
    liveEnabled: Deno.env.get('SMS_LIVE_ENABLED') === 'true',
    allowlistCount: allowlistSize(),
    messaging: { ready: messagingMissing.length === 0, missing: messagingMissing },
    verify: { ready: verifyMissing.length === 0, missing: verifyMissing },
    scenarios: SCENARIOS,
    mockVerifyCode: MOCK_VERIFY_CODE,
    maxMessage: MAX_MESSAGE,
  }
}

function phoneOrError(raw: unknown, mode: SmsMode): { phone: string } | { error: string } {
  const phone = normalizePhoneE164(raw)
  if (!phone) return { error: 'Enter a valid US phone number.' }
  if (mode === 'live' && !isAllowed('sms', phone)) {
    return { error: 'That number is not on the SMS_ALLOWLIST, so live messages to it are blocked.' }
  }
  return { phone }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: studioCorsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  if (!isDevelopmentEnv()) return json({ error: 'Not found' }, 404)

  let userId: string
  try {
    userId = (await requirePlatformAdmin(req)).userId
  } catch {
    return json({ error: 'Unauthorized' }, 401)
  }

  let payload: Record<string, unknown>
  try { payload = await req.json() } catch { return json({ error: 'Invalid JSON' }, 400) }

  try {
    const action = payload.action

    if (action === 'config') return json(configSnapshot())

    const mode = effectiveMode(payload)

    if (action === 'send') {
      const message = typeof payload.message === 'string' ? payload.message.trim() : ''
      if (!message || message.length > MAX_MESSAGE) return json({ error: `Message must be 1-${MAX_MESSAGE} characters.` }, 400)
      const target = phoneOrError(payload.to, mode)
      if ('error' in target) return json({ error: target.error }, 400)
      if (mode === 'live') {
        const reason = smsUnavailableReason('live', TEST_COMPANY)
        if (reason) return json({ error: reason, missing: missingMessagingConfig(TEST_COMPANY) }, 400)
      }
      if (rateLimited(`send:${userId}`, 10, WINDOW_MS)) return json({ error: 'Too many test messages. Wait a few minutes.' }, 429)
      const scenario = SCENARIOS.includes(payload.scenario as MockScenario) ? (payload.scenario as MockScenario) : 'success'
      const analysis = analyzeSms(message)
      const result = await sendSms(mode, target.phone, message, TEST_COMPANY, undefined, scenario)
      console.log(JSON.stringify({ fn: 'sms-test', action, mode, ok: result.ok, to: maskPhone(target.phone) }))
      return json({
        ok: result.ok,
        mode,
        provider: result.provider,
        providerId: result.providerId ?? null,
        status: result.ok ? (mode === 'mock' ? 'delivered' : 'queued') : 'failed',
        errorCode: result.errorCode ?? null,
        error: result.error ?? null,
        encoding: analysis.encoding,
        segments: analysis.segments,
      })
    }

    if (action === 'status') {
      const sid = typeof payload.sid === 'string' ? payload.sid : ''
      if (!MESSAGE_SID_RE.test(sid) && !sid.startsWith('MOCK-')) return json({ error: 'Invalid message id.' }, 400)
      if (rateLimited(`status:${userId}`, 60, WINDOW_MS)) return json({ error: 'Too many status checks.' }, 429)
      return json({ mode, ...(await getMessageStatus(mode, sid)) })
    }

    if (action === 'verify-start') {
      const target = phoneOrError(payload.to, mode)
      if ('error' in target) return json({ error: target.error }, 400)
      if (mode === 'live') {
        const missing = missingVerifyConfig()
        if (missing.length > 0) return json({ error: 'Twilio Verify is not configured.', missing }, 400)
      }
      if (rateLimited(`vstart:${userId}`, 5, WINDOW_MS)) return json({ error: 'Too many verification requests. Wait a few minutes.' }, 429)
      const result = await startVerification(mode, target.phone)
      console.log(JSON.stringify({ fn: 'sms-test', action, mode, ok: result.ok, to: maskPhone(target.phone) }))
      if (!result.ok) {
        return json({ ok: false, mode, status: 'failed', errorCode: result.errorCode ?? null, error: result.error ?? 'Verification could not be started.' })
      }
      return json({ ok: true, mode, status: 'pending', mockCode: mode === 'mock' ? MOCK_VERIFY_CODE : null })
    }

    if (action === 'verify-check') {
      const target = phoneOrError(payload.to, mode)
      if ('error' in target) return json({ error: target.error }, 400)
      const code = typeof payload.code === 'string' ? payload.code.trim() : ''
      if (!/^\d{6}$/.test(code)) return json({ error: 'Enter the 6-digit code.' }, 400)
      if (rateLimited(`vcheck:${userId}`, 10, WINDOW_MS)) return json({ error: 'Too many attempts. Wait a few minutes.' }, 429)
      const result = await checkVerification(mode, target.phone, code)
      console.log(JSON.stringify({ fn: 'sms-test', action, mode, status: result.status ?? 'error', to: maskPhone(target.phone) }))
      if (!result.ok) {
        return json({ ok: false, mode, status: 'failed', errorCode: result.errorCode ?? null, error: result.error ?? 'Verification check failed.' })
      }
      return json({ ok: true, mode, status: result.status })
    }

    return json({ error: 'Unknown action.' }, 400)
  } catch (error) {
    console.error('sms-test failed:', (error as Error).message)
    return json({ error: 'SMS test failed.' }, 500)
  }
})
