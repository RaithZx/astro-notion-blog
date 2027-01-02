import type { APIRoute } from 'astro'
import uiStrings from '../locales/ui-strings.json'

export const prerender = true

// Read by ligadu-backoffice, which emails new Members the link that activates
// their account. It sends nothing while a line is still a draft.
export const GET: APIRoute = () =>
  new Response(JSON.stringify(uiStrings.email.activation), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
