import { trackEvent } from './umami'

const JOINED_KEY = 'ligadu-joined'

/** Already gave an email in this browser. See reader-access.ts. */
export const isReader = () => /(?:^|; )ligadu_reader=1/.test(document.cookie)

/**
 * The form that asks only for an email: in the article wall, and in the window
 * that every other sign-up button opens. Its steps use the names of the ones
 * Clerk's form had, with `form: 'email'`. The email itself is never sent to Umami.
 */
export function initJoinForms() {
  welcome()
  document
    .querySelectorAll<HTMLFormElement>('form.ligadu-join')
    .forEach(setupForm)

  const dialog = document.getElementById(
    'ligadu-join-dialog'
  ) as HTMLDialogElement | null
  dialog
    ?.querySelector('.ligadu-join-close')
    ?.addEventListener('click', () => dialog.close())
  let openedAt = 0
  dialog?.addEventListener('close', () =>
    trackEvent('auth_closed', {
      form: 'email',
      placement: dialog.dataset.authPlacement ?? 'other',
      step: 'start',
      how: 'closed',
      seconds: Math.round((Date.now() - openedAt) / 1000),
    })
  )
  return {
    /** Opens the window for a button outside the article wall. */
    open(placement: string) {
      if (!dialog || dialog.open) return
      dialog.dataset.authPlacement = placement
      openedAt = Date.now()
      dialog.showModal()
      trackEvent('auth_form_viewed', {
        form: 'email',
        placement,
        step: 'start',
      })
    },
  }
}

function setupForm(form: HTMLFormElement) {
  const input = form.querySelector<HTMLInputElement>('[name=email]')!
  const trap = form.querySelector<HTMLInputElement>('[name=website]')!
  const button = form.querySelector<HTMLButtonElement>('button')!
  const error = form.querySelector<HTMLElement>('.ligadu-join-error')!
  const send = (name: string, data: Record<string, string> = {}) =>
    trackEvent(name, {
      form: 'email',
      placement:
        form.closest<HTMLElement>('[data-auth-placement]')?.dataset
          .authPlacement ?? 'other',
      ...data,
    })

  const fail = (reason: 'email' | 'retry') => {
    error.textContent = error.dataset[reason] ?? ''
    error.hidden = false
    input.setAttribute('aria-invalid', String(reason === 'email'))
    button.disabled = false
    if (reason === 'email') input.focus()
    send('auth_error', { step: 'start', field: 'emailAddress', code: reason })
  }

  let typed = false
  input.addEventListener('input', () => {
    error.hidden = true
    if (typed) return
    typed = true
    send('auth_form_started')
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (button.disabled) return
    input.value = input.value.trim()
    if (!input.value || !input.checkValidity()) return fail('email')
    button.disabled = true
    error.hidden = true
    send('auth_form_submitted')
    try {
      const response = await fetch('/api/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: input.value, website: trap.value }),
      })
      if (!response.ok) return fail(response.status === 422 ? 'email' : 'retry')
    } catch {
      return fail('retry')
    }
    send('join_completed', { page: window.location.pathname })
    try {
      sessionStorage.setItem(JOINED_KEY, lastLineRead())
    } catch {
      // Private mode: the article opens without the thank-you note
    }
    // The same page again, now with the whole article
    window.location.reload()
  })
}

const startOf = (block: Element) =>
  (block.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)

/** The last paragraph above the wall, or nothing outside an article. */
function lastLineRead(): string {
  const wall = document.getElementById('content-gate')
  const preview = wall?.previousElementSibling
  const blocks = [...(preview?.querySelectorAll('p') ?? [])].filter(startOf)
  return blocks.length ? startOf(blocks[blocks.length - 1]) : ''
}

/** Shows the end of that paragraph near the top, so the next one follows. */
function scrollToLineRead(line: string) {
  const block = [...document.querySelectorAll('article p')].find(
    (p) => startOf(p) === line
  )
  if (!block) return
  const top = block.getBoundingClientRect().bottom + window.scrollY
  window.scrollTo({ top: top - window.innerHeight * 0.35, behavior: 'instant' })
}

/** Back on the page after joining: same place, article open, a short thank-you. */
function welcome() {
  let line: string | null = null
  try {
    line = sessionStorage.getItem(JOINED_KEY)
    sessionStorage.removeItem(JOINED_KEY)
  } catch {
    return
  }
  if (line === null || !isReader()) return
  const place = line
  if (place) {
    history.scrollRestoration = 'manual'
    scrollToLineRead(place)
    // Images and fonts still loading move the text, unless they already moved on
    let moved = false
    const onMove = () => (moved = true)
    window.addEventListener('touchstart', onMove, { once: true, passive: true })
    window.addEventListener('wheel', onMove, { once: true, passive: true })
    window.addEventListener('load', () => {
      if (!moved) scrollToLineRead(place)
      history.scrollRestoration = 'auto'
    })
  }
  const note = document.getElementById('ligadu-joined')
  if (!note) return
  note.hidden = false
  window.setTimeout(() => (note.hidden = true), 10_000)
}
