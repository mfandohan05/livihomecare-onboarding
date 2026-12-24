export async function validTwilioSignature(
  url: string,
  params: URLSearchParams,
  signature: string,
  authToken: string
): Promise<boolean> {
  const keys = [...new Set([...params.keys()])].sort()
  let data = url
  for (const k of keys) for (const v of params.getAll(k)) data += k + v
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(authToken), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']
  )
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)))
  const expected = btoa(String.fromCharCode(...mac))
  if (expected.length !== signature.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i)
  return diff === 0
}
