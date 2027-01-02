import uiStrings from '../locales/ui-strings.json'

// Lines in src/locales/ui-strings.md that start with this marker are drafts the
// linguist hasn't approved yet.
export const PENDING_REVIEW_MARKER = '[]'

// True when every string is approved. Elements whose copy is still a draft
// stay off the live site; in dev they show, marker included, for previewing.
export function isCopyReviewed(...values: string[]): boolean {
  if (import.meta.env.DEV) return true
  return values.every(
    (value) => !value.trim().startsWith(PENDING_REVIEW_MARKER)
  )
}

/** The email-only form replaces Clerk's window once all its copy is approved. */
export const isJoinReady = isCopyReviewed(...Object.values(uiStrings.app.join))
