import type { APIRoute } from 'astro'
import { Webhook } from 'svix'
import { Resend } from 'resend'
import {
  CLERK_WEBHOOK_SECRET,
  RESEND_API_KEY,
  RESEND_SEGMENT_ID,
} from '../../../server-constants'

interface ClerkEmailAddress {
  email_address: string
  id: string
}

interface ClerkUserCreatedEvent {
  type: 'user.created'
  data: {
    id: string
    first_name: string | null
    last_name: string | null
    email_addresses: ClerkEmailAddress[]
    primary_email_address_id: string
  }
}

interface ClerkUserDeletedEvent {
  type: 'user.deleted'
  data: {
    id: string
    deleted: true
  }
}

type ClerkWebhookEvent = ClerkUserCreatedEvent | ClerkUserDeletedEvent

export const POST: APIRoute = async ({ request }) => {
  if (!CLERK_WEBHOOK_SECRET || !RESEND_API_KEY || !RESEND_SEGMENT_ID) {
    console.error(
      '[clerk-webhook] missing CLERK_WEBHOOK_SECRET, RESEND_API_KEY or RESEND_SEGMENT_ID'
    )
    return new Response('Webhook not configured', { status: 500 })
  }

  const svixId = request.headers.get('svix-id')
  const svixTimestamp = request.headers.get('svix-timestamp')
  const svixSignature = request.headers.get('svix-signature')

  if (!svixId || !svixTimestamp || !svixSignature) {
    console.warn('[clerk-webhook] rejected: missing svix headers')
    return new Response('Missing svix headers', { status: 400 })
  }

  const payload = await request.text()
  const wh = new Webhook(CLERK_WEBHOOK_SECRET)

  let event: ClerkWebhookEvent
  try {
    event = wh.verify(payload, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    }) as ClerkWebhookEvent
  } catch {
    console.warn(
      `[clerk-webhook] rejected ${svixId}: invalid signature. CLERK_WEBHOOK_SECRET must be the Signing Secret of the Clerk endpoint that points here`
    )
    return new Response('Invalid webhook signature', { status: 400 })
  }

  const resend = new Resend(RESEND_API_KEY)

  if (event.type === 'user.created') {
    const { first_name, last_name, email_addresses, primary_email_address_id } =
      event.data
    const primary = email_addresses.find(
      (e) => e.id === primary_email_address_id
    )
    if (!primary) {
      return new Response('No primary email', { status: 400 })
    }

    const { error } = await resend.contacts.create({
      email: primary.email_address,
      firstName: first_name ?? undefined,
      lastName: last_name ?? undefined,
      segments: [{ id: RESEND_SEGMENT_ID }],
    })
    // The SDK returns errors instead of throwing. Answer 500 so Clerk retries
    // and the failure shows in the Clerk Dashboard; ligadu-backoffice's member
    // sync still adds anyone missed before the next send.
    if (error) {
      console.error(
        `[clerk-webhook] ${svixId}: Resend contact create failed: ${error.message}`
      )
      return new Response('Failed to add contact', { status: 500 })
    }
    console.log(`[clerk-webhook] ${svixId}: added ${event.data.id} to Resend`)
  }

  // user.deleted and email changes: handled by ligadu-backoffice, which compares
  // Clerk with Resend before each send (lib/member-sync.ts). Clerk's deletion
  // payload has no email, so this webhook can't identify the contact.

  return new Response(null, { status: 200 })
}
