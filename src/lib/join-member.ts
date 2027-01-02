import { resolve4, resolve6, resolveMx } from 'node:dns/promises'

const MX_TIMEOUT_MS = 1500
const WINDOW_MS = 60 * 60 * 1000
// High because mobile operators put many people behind one address
const MAX_PER_ADDRESS = 30
const MAX_IN_TOTAL = 300

/** The address in the form Clerk stores it, or null if it can't be an email. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  return email.length <= 254 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email)
    ? email
    : null
}

const hasNone = (error: unknown) =>
  ['ENOTFOUND', 'ENODATA'].includes((error as { code?: string })?.code ?? '')

/**
 * False only when the domain surely receives no email, which catches typos such
 * as "gmial.con". In doubt it says true: a slow lookup must not stop anyone.
 */
export async function domainGetsEmail(email: string): Promise<boolean> {
  const domain = email.split('@')[1]
  const lookup = async () => {
    try {
      return (await resolveMx(domain)).some(({ exchange }) => exchange)
    } catch (error) {
      if (!hasNone(error)) return true
    }
    const found = await Promise.allSettled([resolve4(domain), resolve6(domain)])
    return found.some((r) => r.status === 'fulfilled' || !hasNone(r.reason))
  }
  const giveUp = new Promise<boolean>((resolve) =>
    setTimeout(() => resolve(true), MX_TIMEOUT_MS)
  )
  return Promise.race([lookup(), giveUp])
}

const recent: { address: string; at: number }[] = []

/** Stops a script from creating accounts, and sending emails, without end. */
export function isOverLimit(address: string, now = Date.now()): boolean {
  while (recent.length && now - recent[0].at > WINDOW_MS) recent.shift()
  if (
    recent.length >= MAX_IN_TOTAL ||
    recent.filter((r) => r.address === address).length >= MAX_PER_ADDRESS
  )
    return true
  recent.push({ address, at: now })
  return false
}
