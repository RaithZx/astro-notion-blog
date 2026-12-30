import type { Post } from './interfaces.ts'

export interface TopicSection {
  name: string
  posts: Post[]
}

const DAILY_NEWS_TITLE = 'Notísias di Mundu:'
const NEWS_TAG = 'Notísias'
const FICTION_TAG = 'Stórias'
const DAY_MS = 24 * 60 * 60 * 1000

const hasTag = (post: Post, name: string): boolean =>
  post.Tags.some((tag) => tag.name === name)

// The world news summary that comes out almost every day.
export const isDailyNews = (post: Post): boolean =>
  post.Title.startsWith(DAILY_NEWS_TITLE)

// Every summary has the same title apart from the date, so its card shows the
// date and the first piece of news instead.
export const splitDailyNews = (post: Post) => {
  const day = post.Title.slice(DAILY_NEWS_TITLE.length)
    .trim()
    .replace(/ di \d{4}$/, '')
  const [, first = post.Excerpt, rest = ''] =
    post.Excerpt.match(/^(.+?[.!?])\s+(.+)$/s) ?? []
  return { day, headline: first || post.Title, rest }
}

// Stories also carry the tag of their subject. They stay with the other stories.
const belongsTo = (post: Post, topic: string): boolean =>
  hasTag(post, topic) && (topic === FICTION_TAG || !hasTag(post, FICTION_TAG))

// Articles that are also tagged as news age quickly, so they only fill a section
// when nothing else is left.
const lastingFirst = (posts: Post[]): Post[] => [
  ...posts.filter((post) => !hasTag(post, NEWS_TAG)),
  ...posts.filter((post) => hasTag(post, NEWS_TAG)),
]

// Moves through the list a few articles a day, so old ones come back into view.
const pickOfTheDay = (posts: Post[], count: number, day: number): Post[] => {
  if (posts.length <= count) return posts
  const start = (day * count) % posts.length
  return [...posts, ...posts].slice(start, start + count)
}

/**
 * Fills each topic with its newest article followed by others that change every
 * day. No article appears twice, nor any of those in `taken`. The home page is
 * built ahead of time, so the day changes with each build.
 */
export const buildTopicSections = (
  posts: Post[],
  topics: { name: string; count: number }[],
  taken: Post[],
  now = new Date()
): TopicSection[] => {
  const used = new Set(taken.map((post) => post.PageId))
  const day = Math.floor(now.getTime() / DAY_MS)
  const sections = new Map<string, Post[]>(topics.map((t) => [t.name, []]))

  const available = (topic: string) =>
    posts.filter(
      (p) => !isDailyNews(p) && !used.has(p.PageId) && belongsTo(p, topic)
    )
  const add = (topic: string, chosen: Post[]) => {
    chosen.forEach((post) => used.add(post.PageId))
    sections.get(topic)?.push(...chosen)
  }

  // Many articles have two topics. The topics with fewest articles choose first.
  const smallestFirst = topics
    .map((topic) => ({ ...topic, size: available(topic.name).length }))
    .sort((a, b) => a.size - b.size)

  for (const { name } of smallestFirst) {
    add(name, lastingFirst(available(name)).slice(0, 1))
  }
  for (const { name, count } of smallestFirst) {
    const pool = available(name)
    const lasting = pool.filter((post) => !hasTag(post, NEWS_TAG))
    const chosen = pickOfTheDay(lasting, count - 1, day)
    const news = pool.filter((post) => hasTag(post, NEWS_TAG))
    add(name, [...chosen, ...news.slice(0, count - 1 - chosen.length)])
  }

  return topics
    .map(({ name }) => ({ name, posts: sections.get(name) ?? [] }))
    .filter((section) => section.posts.length > 0)
}
