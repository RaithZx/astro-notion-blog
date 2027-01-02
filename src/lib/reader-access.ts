import { createHmac, timingSafeEqual } from 'node:crypto'
import type { AstroCookies } from 'astro'

// Opens the full articles to someone who gave an email, without a password or a
// code. It only ever opens articles, never an account, so typing another
// person's email gives nothing of theirs.
const ACCESS_COOKIE = 'ligadu_access'
/** Readable by scripts, for prerendered pages to hide their sign-up buttons. */
const READER_COOKIE = 'ligadu_reader'
// Browsers keep a cookie for 400 days at most
const MAX_AGE_S = 400 * 24 * 60 * 60

function sign(issued: string): string | null {
  const secret =
    import.meta.env.CLERK_SECRET_KEY || process.env.CLERK_SECRET_KEY
  if (!secret) return null
  return createHmac('sha256', secret)
    .update(`ligadu-access:${issued}`)
    .digest('base64url')
}

export function hasReaderAccess(cookies: AstroCookies): boolean {
  const [issued, signature, ...rest] =
    cookies.get(ACCESS_COOKIE)?.value.split('.') ?? []
  if (!issued || !signature || rest.length > 0) return false
  const expected = sign(issued)
  if (!expected || expected.length !== signature.length) return false
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(signature)))
    return false
  return Date.now() - Number(issued) < MAX_AGE_S * 1000
}

export function grantReaderAccess(cookies: AstroCookies): void {
  const issued = String(Date.now())
  const signature = sign(issued)
  if (!signature) throw new Error('Missing CLERK_SECRET_KEY')
  const options = {
    path: '/',
    maxAge: MAX_AGE_S,
    sameSite: 'lax',
    secure: import.meta.env.PROD,
  } as const
  cookies.set(ACCESS_COOKIE, `${issued}.${signature}`, {
    ...options,
    httpOnly: true,
  })
  cookies.set(READER_COOKIE, '1', options)
}
