import { clerkClient } from '@clerk/astro/server'
import type { APIRoute } from 'astro'
import {
  domainGetsEmail,
  isOverLimit,
  normalizeEmail,
} from '../../lib/join-member'
import { grantReaderAccess } from '../../lib/reader-access'
import { isJoinReady } from '../../lib/ui-copy'

export const prerender = false

const reply = (status: number, error?: 'email' | 'retry') =>
  new Response(JSON.stringify(error ? { error } : { ok: true }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })

const alreadyExists = (error: unknown) =>
  (error as { errors?: { code?: string }[] })?.errors?.some(
    ({ code }) => code === 'form_identifier_exists'
  ) ?? false

/**
 * Joins with an email alone and opens the articles at once. The answer is the
 * same for a new and a known address, so it never tells who has an account.
 * ligadu-backoffice sends the welcome email with the activation link when Clerk
 * reports the new account, and adds the address to the article emails only after
 * that link is used.
 */
export const POST: APIRoute = async (context) => {
  if (!isJoinReady) return reply(404, 'retry')

  const { request, cookies } = context
  const origin = request.headers.get('origin')
  const host =
    request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (!origin || new URL(origin).host !== host) return reply(403, 'retry')

  const body = await request.json().catch(() => null)
  // A field people can't see: only scripts fill it in
  if (body?.website) return reply(200)

  const email = normalizeEmail(body?.email)
  if (!email) return reply(422, 'email')

  const forwarded = request.headers.get('x-forwarded-for')?.split(',').pop()
  if (isOverLimit(forwarded?.trim() || 'unknown')) return reply(429, 'retry')
  if (!(await domainGetsEmail(email))) return reply(422, 'email')

  try {
    await clerkClient(context).users.createUser({
      emailAddress: [email],
      skipPasswordRequirement: true,
      legalAcceptedAt: new Date(),
      // Clerk takes addresses added from a server as verified. This says it isn't.
      privateMetadata: { activation: 'pending' },
    })
  } catch (error) {
    if (!alreadyExists(error)) {
      console.error('[join] could not create the account:', error)
      return reply(502, 'retry')
    }
  }

  grantReaderAccess(cookies)
  return reply(200)
}
