export function appEnv(): string {
  return (Deno.env.get('APP_ENV') || '').toLowerCase()
}

export function isProductionEnv(): boolean {
  return appEnv() === 'production'
}

export function isDevelopmentEnv(): boolean {
  return appEnv() === 'development'
}

export function redactMessage(msg: string): string {
  return msg.replace(/\+?\d[\d\s().-]{8,}\d/g, '[number]').replace(/\b(AC|SK|VA|MG|SM|MM)[a-f0-9]{32}\b/gi, '[sid]').slice(0, 300)
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 4) return '***'
  return `***-***-${digits.slice(-4)}`
}

export type TwilioAuth = { accountSid: string; user: string; secret: string }

export function twilioAuth(): TwilioAuth | null {
  const accountSid = Deno.env.get('TWILIO_ACCOUNT_SID') || ''
  const apiKey = Deno.env.get('TWILIO_API_KEY') || ''
  const apiSecret = Deno.env.get('TWILIO_API_SECRET') || ''
  const authToken = Deno.env.get('TWILIO_AUTH_TOKEN') || ''
  if (!accountSid) return null
  if (apiKey && apiSecret) return { accountSid, user: apiKey, secret: apiSecret }
  if (authToken) return { accountSid, user: accountSid, secret: authToken }
  return null
}

export function missingTwilioCredentials(): string[] {
  const missing: string[] = []
  if (!Deno.env.get('TWILIO_ACCOUNT_SID')) missing.push('TWILIO_ACCOUNT_SID')
  const hasKey = !!Deno.env.get('TWILIO_API_KEY') && !!Deno.env.get('TWILIO_API_SECRET')
  if (!hasKey && !Deno.env.get('TWILIO_AUTH_TOKEN')) {
    missing.push('TWILIO_AUTH_TOKEN (or TWILIO_API_KEY and TWILIO_API_SECRET)')
  }
  return missing
}

export type TwilioResponse = { ok: boolean; status: number; json: Record<string, unknown> }

export async function twilioRequest(
  url: string,
  method: 'GET' | 'POST',
  fields?: Record<string, string>
): Promise<TwilioResponse> {
  const auth = twilioAuth()
  if (!auth) throw new Error('not_configured')
  const headers: Record<string, string> = { Authorization: `Basic ${btoa(`${auth.user}:${auth.secret}`)}` }
  let body: URLSearchParams | undefined
  if (method === 'POST') {
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
    body = new URLSearchParams(fields ?? {})
  }
  const res = await fetch(url, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(15000) })
  const json = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, json: json as Record<string, unknown> }
}

export function twilioErrorInfo(res: TwilioResponse): { errorCode: string; error: string } {
  return {
    errorCode: String(res.json.code ?? res.status),
    error: redactMessage(String(res.json.message ?? 'Twilio request failed')),
  }
}
