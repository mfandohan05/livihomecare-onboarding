import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHmac } from 'node:crypto'
import { transformWithOxc } from 'vite'

const SHARED = 'supabase/functions/_shared/'
const MODULES = ['twilio', 'sms', 'smsText', 'twilioVerify', 'twilioSignature', 'broadcastPlan', 'rateLimit', 'smsConsent']

const env = {}
globalThis.Deno = { env: { get: (name) => env[name] } }
const setEnv = (values) => {
  for (const key of Object.keys(env)) delete env[key]
  Object.assign(env, values)
}

let calls = []
let handler = () => assert.fail('Unexpected network request')
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), init })
  return handler(String(url), init)
}
const reply = (status, json) => ({ ok: status >= 200 && status < 300, status, json: async () => json })

async function loadAll() {
  const dir = await mkdtemp(join(tmpdir(), 'sms-test-'))
  for (const name of MODULES) {
    const path = `${SHARED}${name}.ts`
    const { code } = await transformWithOxc(await readFile(path, 'utf8'), path)
    await writeFile(join(dir, `${name}.js`), code.replace(/(from\s+['"]\.\/\w+)\.ts(['"])/g, '$1.js$2'))
  }
  const loaded = {}
  for (const name of MODULES) loaded[name] = await import(pathToFileURL(join(dir, `${name}.js`)).href)
  return { dir, loaded }
}

const GOOD = '+15005550006'
const BLOCKED = '+15005550004'
const company = { sms_enabled: true, sms_messaging_service_sid: null, sms_from_number: null }
const results = []
const check = async (name, fn) => {
  await fn()
  results.push(name)
}

const { dir, loaded } = await loadAll()
const { sms, smsText, twilioVerify, twilioSignature, broadcastPlan, rateLimit, smsConsent, twilio } = { ...loaded }

try {
  await check('GSM-7 and Unicode detection with segment counts', () => {
    assert.deepEqual(smsText.analyzeSms('Hello there'), { encoding: 'GSM-7', length: 11, segments: 1 })
    assert.equal(smsText.analyzeSms('a'.repeat(160)).segments, 1)
    assert.equal(smsText.analyzeSms('a'.repeat(161)).segments, 2)
    assert.equal(smsText.analyzeSms('€'.repeat(81)).segments, 2)
    const unicode = smsText.analyzeSms('Hi 🙂')
    assert.equal(unicode.encoding, 'UCS-2')
    assert.equal(smsText.analyzeSms('🙂'.repeat(36)).segments, 2)
    assert.equal(smsText.analyzeSms('').segments, 0)
  })

  await check('phone normalization accepts only valid US numbers', () => {
    assert.equal(smsText.normalizePhoneE164('(919) 555-0123'), '+19195550123')
    assert.equal(smsText.normalizePhoneE164('1-919-555-0123'), '+19195550123')
    for (const bad of ['555-0123', '+44 20 7946 0958', '(019) 555-0123', null, 12345678901]) {
      assert.equal(smsText.normalizePhoneE164(bad), null)
    }
  })

  await check('template personalization', () => {
    const body = smsText.applyTemplate('Hi {first_name}, from {company_name}', { first_name: 'Sam', company_name: 'Demo Care' })
    assert.equal(body, 'Hi Sam, from Demo Care')
  })

  await check('defaults to mock mode and never calls the network', async () => {
    setEnv({})
    calls = []
    assert.equal(sms.getSmsMode(), 'mock')
    const result = await sms.sendSms('mock', GOOD, 'hi', company)
    assert.equal(result.ok, true)
    assert.match(result.providerId, /^MOCK-/)
    assert.equal(calls.length, 0)
  })

  await check('mock failure scenarios', async () => {
    setEnv({})
    assert.equal((await sms.sendSms('mock', BLOCKED, 'hi', company)).errorCode, '21610')
    for (const [scenario, code] of [['invalid_number', '21211'], ['opted_out', '21610'], ['carrier_failure', '30008'], ['unreachable', '21614']]) {
      const result = await sms.sendSms('mock', GOOD, 'hi', company, undefined, scenario)
      assert.equal(result.ok, false)
      assert.equal(result.errorCode, code)
    }
  })

  await check('allowlist fails closed outside production', () => {
    setEnv({ APP_ENV: 'development', SMS_ALLOWLIST: GOOD })
    assert.equal(sms.isAllowed('sms', GOOD), true)
    assert.equal(sms.isAllowed('sms', '+12025550101'), false)
    setEnv({})
    assert.equal(sms.isAllowed('sms', GOOD), false)
    setEnv({ APP_ENV: 'production' })
    assert.equal(sms.isAllowed('sms', '+12025550101'), true)
  })

  await check('live messaging is blocked until fully configured', async () => {
    setEnv({ APP_ENV: 'development', SMS_MODE: 'live', SMS_ALLOWLIST: GOOD })
    calls = []
    assert.ok(sms.smsUnavailableReason('live', company))
    assert.ok(sms.missingMessagingConfig(company).includes('SMS_LIVE_ENABLED=true'))
    const result = await sms.sendSms('live', GOOD, 'hi', company)
    assert.equal(result.errorCode, 'not_configured')
    assert.equal(calls.length, 0)
  })

  const liveEnv = {
    APP_ENV: 'development', SMS_MODE: 'live', SMS_LIVE_ENABLED: 'true', SMS_ALLOWLIST: GOOD,
    TWILIO_ACCOUNT_SID: 'AC' + '1'.repeat(32), TWILIO_AUTH_TOKEN: 'token',
    TWILIO_MESSAGING_SERVICE_SID: 'MG' + '2'.repeat(32),
    TWILIO_VERIFY_SERVICE_SID: 'VA' + '3'.repeat(32),
  }

  await check('live send uses the allowlist, env sender fallback and basic auth', async () => {
    setEnv(liveEnv)
    calls = []
    handler = () => reply(201, { sid: 'SM' + '4'.repeat(32) })
    const blocked = await sms.sendSms('live', '+12025550101', 'hi', company)
    assert.equal(blocked.errorCode, 'not_allowlisted')
    assert.equal(calls.length, 0)
    const ok = await sms.sendSms('live', GOOD, 'hi', company)
    assert.equal(ok.ok, true)
    assert.equal(calls.length, 1)
    assert.match(calls[0].url, /api\.twilio\.com\/2010-04-01\/Accounts\/AC1+\/Messages\.json$/)
    assert.equal(calls[0].init.body.get('MessagingServiceSid'), liveEnv.TWILIO_MESSAGING_SERVICE_SID)
    assert.equal(calls[0].init.body.get('To'), GOOD)
    assert.equal(calls[0].init.headers.Authorization, 'Basic ' + Buffer.from(`${liveEnv.TWILIO_ACCOUNT_SID}:token`).toString('base64'))
  })

  await check('API key credentials are preferred when present', async () => {
    setEnv({ ...liveEnv, TWILIO_API_KEY: 'SK' + '5'.repeat(32), TWILIO_API_SECRET: 'secret' })
    calls = []
    handler = () => reply(201, { sid: 'SM' + '4'.repeat(32) })
    await sms.sendSms('live', GOOD, 'hi', company)
    assert.equal(calls[0].init.headers.Authorization, 'Basic ' + Buffer.from(`SK${'5'.repeat(32)}:secret`).toString('base64'))
  })

  await check('production never falls back to env sender', () => {
    setEnv({ ...liveEnv, APP_ENV: 'production' })
    const sender = sms.resolveSender(company)
    assert.equal(sender.messagingServiceSid, null)
    assert.equal(sender.fromNumber, null)
  })

  await check('provider errors are sanitized', async () => {
    setEnv(liveEnv)
    handler = () => reply(400, { code: 21211, message: `Invalid 'To' number +19195550123 for AC${'1'.repeat(32)}` })
    const result = await sms.sendSms('live', GOOD, 'hi', company)
    assert.equal(result.ok, false)
    assert.equal(result.errorCode, '21211')
    assert.ok(!result.error.includes('9195550123'))
    assert.ok(!result.error.includes('1'.repeat(32)))
  })

  await check('message status lookup', async () => {
    setEnv(liveEnv)
    const sid = 'SM' + '4'.repeat(32)
    handler = () => reply(200, { status: 'delivered', error_code: null })
    assert.equal((await sms.getMessageStatus('live', sid)).status, 'delivered')
    assert.equal((await sms.getMessageStatus('live', '../etc')).status, 'unknown')
    assert.equal((await sms.getMessageStatus('mock', 'MOCK-1')).status, 'delivered')
  })

  await check('Verify works without a messaging sender or phone number', async () => {
    setEnv({ ...liveEnv, TWILIO_MESSAGING_SERVICE_SID: undefined, TWILIO_FROM_NUMBER: undefined })
    assert.deepEqual(twilioVerify.missingVerifyConfig(), [])
    assert.ok(sms.missingMessagingConfig(company).length > 0)
    calls = []
    handler = (url, init) => reply(200, { status: url.endsWith('/VerificationCheck') && init.body.get('Code') === '123456' ? 'approved' : 'pending' })
    assert.equal((await twilioVerify.startVerification('live', GOOD)).ok, true)
    assert.match(calls[0].url, /verify\.twilio\.com\/v2\/Services\/VA3+\/Verifications$/)
    assert.equal(calls[0].init.body.get('Channel'), 'sms')
    assert.equal((await twilioVerify.checkVerification('live', GOOD, '123456')).status, 'approved')
    assert.equal((await twilioVerify.checkVerification('live', GOOD, '000000')).status, 'denied')
  })

  await check('Verify respects the allowlist and handles expiry and throttling', async () => {
    setEnv(liveEnv)
    calls = []
    assert.equal((await twilioVerify.startVerification('live', '+12025550101')).errorCode, 'not_allowlisted')
    assert.equal(calls.length, 0)
    handler = () => reply(404, { code: 20404 })
    assert.equal((await twilioVerify.checkVerification('live', GOOD, '123456')).status, 'expired')
    handler = () => reply(429, { code: 60203, message: 'Max send attempts reached' })
    assert.equal((await twilioVerify.startVerification('live', GOOD)).throttled, true)
  })

  await check('mock verification only accepts the mock code and needs explicit development config', async () => {
    setEnv({ APP_ENV: 'development', SMS_MODE: 'mock' })
    assert.equal(twilioVerify.verifyChannelMode().ready, true)
    assert.equal((await twilioVerify.checkVerification('mock', GOOD, '123456')).status, 'approved')
    assert.equal((await twilioVerify.checkVerification('mock', GOOD, '654321')).status, 'denied')
    setEnv({ APP_ENV: 'production', SMS_MODE: 'mock' })
    assert.equal(twilioVerify.verifyChannelMode().ready, false)
    setEnv({})
    assert.equal(twilioVerify.verifyChannelMode().ready, false)
  })

  await check('Twilio webhook signature validation', async () => {
    const url = 'https://example.supabase.co/functions/v1/twilio-webhook'
    const params = new URLSearchParams({ MessageSid: 'SM1', MessageStatus: 'delivered', To: GOOD })
    const data = url + [...params.keys()].sort().map((k) => k + params.get(k)).join('')
    const signature = createHmac('sha1', 'token').update(data).digest('base64')
    assert.equal(await twilioSignature.validTwilioSignature(url, params, signature, 'token'), true)
    assert.equal(await twilioSignature.validTwilioSignature(url, params, signature, 'other'), false)
    assert.equal(await twilioSignature.validTwilioSignature(url + '/x', params, signature, 'token'), false)
    params.set('MessageStatus', 'failed')
    assert.equal(await twilioSignature.validTwilioSignature(url, params, signature, 'token'), false)
  })

  await check('broadcast SMS eligibility enforces consent, opt-out, phone validity and duplicates', () => {
    setEnv({ APP_ENV: 'development', SMS_ALLOWLIST: '+19195550101,+19195550102,+19195550103' })
    const people = [
      { id: 'a', name: 'Ann', email: 'a@x.com', phone: '(919) 555-0101' },
      { id: 'b', name: 'Bob', email: 'b@x.com', phone: '919-555-0102' },
      { id: 'c', name: 'Cat', email: 'c@x.com', phone: '' },
      { id: 'd', name: 'Dan', email: 'd@x.com', phone: '12345' },
      { id: 'e', name: 'Eve', email: 'e@x.com', phone: '919-555-0101' },
      { id: 'f', name: 'Fay', email: 'f@x.com', phone: '919-555-0103' },
      { id: 'g', name: 'Gus', email: 'g@x.com', phone: '919-555-0104' },
    ]
    const consent = new Map([['a', 'opted_in'], ['b', 'opted_out'], ['e', 'opted_in'], ['f', 'opted_in'], ['g', 'opted_in'], ['c', 'opted_in'], ['d', 'opted_in']])
    const live = broadcastPlan.planSms(people, consent, 'live', 'Demo', 'Hi {first_name}')
    const reasons = Object.fromEntries(live.map((p) => [p.caregiverId, p.skipReason ?? 'send']))
    assert.deepEqual(reasons, { a: 'send', b: 'opted_out', c: 'no_phone', d: 'invalid_phone', e: 'duplicate_phone', f: 'send', g: 'not_allowlisted' })
    const mock = broadcastPlan.planSms(people, consent, 'mock', 'Demo', 'Hi')
    assert.equal(mock.find((p) => p.caregiverId === 'g').status, 'queued')
    const noConsent = broadcastPlan.planSms(people.slice(0, 1), new Map(), 'mock', 'Demo', 'Hi')
    assert.equal(noConsent[0].skipReason, 'no_consent')
    assert.equal(broadcastPlan.planSms(people.slice(0, 1), consent, 'mock', 'Demo', 'x'.repeat(2000))[0].skipReason, 'too_long')
    const tally = broadcastPlan.tally(live)
    assert.equal(tally.eligible, 2)
    assert.equal(tally.skippedReasons.opted_out, 1)
  })

  await check('broadcast email planning is unchanged', () => {
    const plan = broadcastPlan.planEmail([
      { id: 'a', name: 'A', email: 'A@x.com' },
      { id: 'b', name: 'B', email: 'a@x.com' },
      { id: 'c', name: 'C', email: '' },
      { id: 'd', name: 'D', email: 'nope' },
    ])
    assert.deepEqual(plan.map((p) => p.skipReason ?? 'send'), ['send', 'duplicate_email', 'no_email', 'invalid_email'])
  })

  await check('rate limiter', () => {
    assert.equal(rateLimit.rateLimited('k', 2, 1000), false)
    assert.equal(rateLimit.rateLimited('k', 2, 1000), false)
    assert.equal(rateLimit.rateLimited('k', 2, 1000), true)
    assert.equal(rateLimit.rateLimited('other', 2, 1000), false)
  })

  await check('phone masking and no credential leakage in redaction', () => {
    assert.equal(twilio.maskPhone('+19195550123'), '***-***-0123')
    assert.ok(!twilio.redactMessage('call +19195550123').includes('9195550123'))
  })

  await check('notification consent status is tied to the current phone and STOP', () => {
    const { consentStatus } = smsConsent
    const row = { sms_consent: true, sms_consent_phone: '+19195550101', sms_opted_out_at: null }
    assert.equal(consentStatus(null, '919-555-0101', false), 'not_subscribed')
    assert.equal(consentStatus(row, '(919) 555-0101', false), 'subscribed')
    assert.equal(consentStatus(row, '919-555-0102', false), 'not_subscribed')
    assert.equal(consentStatus(row, '919-555-0101', true), 'opted_out')
    assert.equal(consentStatus({ ...row, sms_consent: false, sms_opted_out_at: 'x' }, '919-555-0101', false), 'opted_out')
    assert.equal(consentStatus({ ...row, sms_consent: false }, '919-555-0101', false), 'not_subscribed')
  })

  await check('consent changes need an explicit grant, a valid phone, current wording and no STOP', () => {
    const { planConsentChange, NOTIFICATION_CONSENT_VERSION: version } = smsConsent
    const ask = { consent: true, phone: '919-555-0101', version, source: 'onboarding' }
    const row = { sms_consent: true, sms_consent_phone: '+19195550101', sms_consent_version: version }
    assert.equal(planConsentChange(null, '919-555-0101', false, ask).write, 'grant')
    assert.equal(planConsentChange(row, '919-555-0101', false, ask).write, 'none')
    assert.ok(planConsentChange(null, null, false, { ...ask, phone: '123' }).error)
    assert.ok(planConsentChange(null, null, false, { ...ask, version: 'old' }).error)
    assert.equal(planConsentChange(row, '919-555-0101', true, ask).blocked, true)
    const moved = planConsentChange(row, '919-555-0101', false, { ...ask, phone: '919-555-0102' })
    assert.deepEqual([moved.write, moved.newPhone], ['grant', '+19195550102'])
    const declined = planConsentChange(null, '919-555-0101', false, { ...ask, consent: false, phone: 'bad' })
    assert.deepEqual([declined.write, declined.newPhone], ['none', null])
    assert.equal(planConsentChange(row, '919-555-0101', false, { ...ask, consent: false }).write, 'withdraw')
    const profile = planConsentChange(null, '919-555-0101', false, { ...ask, consent: false, phone: '919-555-0103', source: 'profile' })
    assert.deepEqual([profile.write, profile.newPhone], ['none', '+19195550103'])
  })

  await check('browser and server consent versions match and verification is separate', async () => {
    const browser = await readFile('src/lib/smsConsent.js', 'utf8')
    assert.ok(browser.includes(`NOTIFICATION_CONSENT_VERSION = '${smsConsent.NOTIFICATION_CONSENT_VERSION}'`))
    assert.notEqual(smsConsent.NOTIFICATION_CONSENT_VERSION, smsConsent.VERIFICATION_CONSENT_VERSION)
    assert.ok(browser.includes(`EMPLOYER_CONSENT_VERSION = '${smsConsent.EMPLOYER_CONSENT_VERSION}'`))
    assert.equal(smsConsent.employerStatus(null, false), 'not_subscribed')
    assert.equal(smsConsent.employerStatus({ status: 'opted_in' }, false), 'subscribed')
    assert.equal(smsConsent.employerStatus({ status: 'opted_in' }, true), 'opted_out')
    assert.equal(smsConsent.employerStatus({ status: 'opted_out' }, false), 'opted_out')
    const sendCode = await readFile('supabase/functions/caregiver-send-code/index.ts', 'utf8')
    assert.ok(!sendCode.includes('sms_notification_consent'))
  })

  console.log(`Passed ${results.length} checks:\n- ${results.join('\n- ')}`)
} catch (error) {
  console.error(`Failed after ${results.length} passing checks:`)
  console.error(error)
  process.exitCode = 1
} finally {
  await rm(dir, { recursive: true, force: true })
}
