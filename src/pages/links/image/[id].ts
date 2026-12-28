import type { APIRoute } from 'astro'
import { getInstagramImage } from '../../../lib/instagram-links'

export const GET: APIRoute = async ({ params }) => {
  try {
    const image = await getInstagramImage(params.id ?? '')
    if (!image) return new Response('Not found', { status: 404 })
    return new Response(new Uint8Array(image), {
      headers: {
        'Content-Type': 'image/webp',
        // The page adds the image's version to the address.
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  } catch (error) {
    console.error(`[links] could not load the image of ${params.id}:`, error)
    return new Response('Bad gateway', { status: 502 })
  }
}
