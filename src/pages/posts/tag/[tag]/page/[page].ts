import type { APIRoute } from 'astro'
import { getNavLink } from '../../../../../lib/blog-helpers.ts'

export const prerender = false

// Topics used to be split into numbered pages. Old links go to the full topic.
export const GET: APIRoute = ({ params, redirect }) =>
  redirect(getNavLink(`/posts/tag/${encodeURIComponent(params.tag ?? '')}`), 301)
