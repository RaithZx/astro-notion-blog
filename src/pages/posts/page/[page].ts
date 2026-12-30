import type { APIRoute } from 'astro'
import { getNavLink } from '../../../lib/blog-helpers.ts'

export const prerender = false

// The list used to be split into numbered pages. Old links go to the full list.
export const GET: APIRoute = ({ redirect }) =>
  redirect(getNavLink('/posts/page/1'), 301)
