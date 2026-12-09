import type { APIRoute } from 'astro'
import uiStrings from '../locales/ui-strings.json'

export const prerender = true

// Read by ligadu-backoffice, which sends the emails, so the linguist has a single
// translation file: src/locales/ui-strings.md.
export const GET: APIRoute = () =>
  new Response(JSON.stringify(uiStrings.email.newPost), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
