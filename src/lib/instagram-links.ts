import axios from 'axios'
import sharp from 'sharp'
import { getAllPosts, getInstagramPosts } from './notion/client'
import { REQUEST_TIMEOUT_MS } from '../server-constants'
import type { InstagramPost, Post } from './interfaces'

// Short, so a post marked in the backoffice shows up within minutes, and well under the
// hour that Notion's image links last.
const TTL_MS = 5 * 60 * 1000
// After a failure, wait before asking Notion again.
const RETRY_MS = 30 * 1000
const MAX_LINKS = 24
// Shown twice as wide as its place on a phone, to stay sharp.
const IMAGE_WIDTH = 540
const IMAGE_HEIGHT = 675

export interface InstagramLink {
  post: Post
  // Changes when the image does, so browsers can keep it for long. Null without an image.
  imageVersion: string | null
}

let instagramPosts: InstagramPost[] = []
let nextRead = 0
let reading: Promise<void> | null = null

// Never throws: the page then shows what it last had, or only the newest articles.
async function readInstagramPosts(): Promise<InstagramPost[]> {
  if (Date.now() >= nextRead) {
    reading ??= getInstagramPosts(MAX_LINKS)
      .then((posts) => {
        instagramPosts = posts
        nextRead = Date.now() + TTL_MS
      })
      .catch((error) => {
        console.error(
          '[links] could not read the Instagram posts:',
          error instanceof Error ? error.message : error
        )
        nextRead = Date.now() + RETRY_MS
      })
      .finally(() => {
        reading = null
      })
    await reading
  }
  return instagramPosts
}

// The file's own address, without Notion's signature, which changes on every read.
function imageVersion(url: string): string {
  return new URL(url).pathname.split('/').slice(-2)[0].slice(0, 8)
}

// The day something happened in Cape Verde, as YYYY-MM-DD. Notion dates without a time
// are already a day.
function day(date: string): string {
  if (date.length <= 10) return date
  return new Date(date).toLocaleDateString('en-CA', {
    timeZone: 'Atlantic/Cape_Verde',
  })
}

// The newest article always comes first, posted on Instagram or not. The others go by the
// last day something happened to them: the article came out, or it was posted on Instagram.
// So an old article posted today is near the top. On the same day, the newer article wins.
export async function getInstagramLinks(): Promise<InstagramLink[]> {
  const [allPosts, posted] = await Promise.all([
    getAllPosts(),
    readInstagramPosts(),
  ])
  // Only articles that are on the site: any other would open a 404.
  const links = allPosts.map((post) => {
    const instagram = posted.find((p) => p.PageId === post.PageId)
    const days = [day(post.Date), day(instagram?.PostedAt ?? '')]
    return {
      post,
      imageVersion: instagram?.ImageUrl
        ? imageVersion(instagram.ImageUrl)
        : null,
      lastDay: days.sort()[1],
    }
  })
  // allPosts is newest first, and sorting keeps that order for equal days.
  const [newest, ...others] = links
  if (!newest) return []
  others.sort((a, b) => b.lastDay.localeCompare(a.lastDay))
  return [newest, ...others].slice(0, MAX_LINKS)
}

const images = new Map<string, Promise<Buffer>>()

async function loadImage(url: string): Promise<Buffer> {
  const res = await axios.get<ArrayBuffer>(url, {
    responseType: 'arraybuffer',
    timeout: REQUEST_TIMEOUT_MS,
  })
  return sharp(Buffer.from(res.data))
    .rotate()
    .resize(IMAGE_WIDTH, IMAGE_HEIGHT, { fit: 'cover' })
    .webp({ quality: 80 })
    .toBuffer()
}

// The Instagram image of one article, made small for phones. Null if it has none.
export async function getInstagramImage(
  pageId: string
): Promise<Buffer | null> {
  const posted = await readInstagramPosts()
  const url = posted.find((p) => p.PageId === pageId)?.ImageUrl
  if (!url) return null

  const key = `${pageId}/${imageVersion(url)}`
  let image = images.get(key)
  if (!image) {
    if (images.size >= MAX_LINKS * 2) images.clear()
    image = loadImage(url)
    images.set(key, image)
    image.catch(() => images.delete(key))
  }
  return image
}
