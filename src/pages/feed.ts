import rss from '@astrojs/rss'
import { getAllPosts, getDatabase } from '../lib/notion/client'
import { getPostLink } from '../lib/blog-helpers'
import uiStrings from '../locales/ui-strings.json'

const { title, description } = uiStrings.app.feed
export async function GET() {
  const [posts, database] = await Promise.all([getAllPosts(), getDatabase()])

  const response = await rss({
    title: title,
    description: description,
    site: import.meta.env.SITE,
    items: posts.map((post) => ({
      link: new URL(getPostLink(post.Slug), import.meta.env.SITE).toString(),
      title: post.Title,
      description: post.Excerpt,
      pubDate: new Date(post.Date),
    })),
  })

  response.headers.set('Content-Type', 'application/rss+xml; charset=utf-8')

  return response
}
