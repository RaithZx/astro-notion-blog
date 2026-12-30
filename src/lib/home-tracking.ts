import { trackEvent } from './umami'

const DEPTHS = [25, 50, 75, 90, 100]

/** What a link in a section leads to: an article or a topic's full list. */
function linkTarget(link: HTMLAnchorElement): Record<string, string> {
  const slug = link.pathname.match(/\/posts\/([^/]+)\/?$/)?.[1]
  return slug
    ? { target: 'article', slug: decodeURIComponent(slug) }
    : { target: 'topic_list' }
}

/**
 * Measures the home page: how far down people go, which sections they reach
 * and where they tap. Sections are the elements with data-home-section.
 */
export function initHomeTracking() {
  const main = document.getElementById('main-content')
  const sections = document.querySelectorAll<HTMLElement>('[data-home-section]')
  if (!main || sections.length === 0) return

  // Depth is measured to the end of the content, leaving out the footer. As in
  // articles, nothing is sent until the reader scrolls.
  const pending = [...DEPTHS]
  let timer: number | undefined
  const onScroll = () => {
    if (timer) return
    timer = window.setTimeout(() => {
      timer = undefined
      const distance =
        main.getBoundingClientRect().bottom +
        window.scrollY -
        window.innerHeight
      const depth =
        distance <= 0 ? 100 : Math.round((window.scrollY / distance) * 100)
      while (pending.length > 0 && depth >= pending[0]) {
        trackEvent('home_scroll_depth', { depth: `${pending.shift()}%` })
      }
      if (pending.length === 0) window.removeEventListener('scroll', onScroll)
    }, 200)
  }
  window.addEventListener('scroll', onScroll, { passive: true })

  // A section counts as seen, once per page view, when its top is clearly on
  // screen, above the bottom quarter
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach(({ isIntersecting, target }) => {
        if (!isIntersecting) return
        observer.unobserve(target)
        trackEvent('home_section_viewed', {
          section: (target as HTMLElement).dataset.homeSection ?? '',
        })
      })
    },
    { rootMargin: '0px 0px -25% 0px' }
  )

  sections.forEach((section) => {
    observer.observe(section)
    section.addEventListener('click', (event) => {
      const link = (event.target as Element).closest('a')
      if (!link) return
      trackEvent('home_section_clicked', {
        section: section.dataset.homeSection ?? '',
        ...linkTarget(link),
      })
    })
  })
}
