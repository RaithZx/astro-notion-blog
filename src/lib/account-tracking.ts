import { trackEvent } from './umami'

const ORIGIN_KEY = 'ligadu-auth-origin'
const TRACKED_KEY = 'ligadu-account-tracked'

interface ClerkState {
  user?: { createdAt: Date | null; externalAccounts?: unknown[] } | null
  session?: { createdAt: Date } | null
}

interface AuthOrigin {
  placement?: string
  page?: string
}

/** The button that opened the sign-in window, remembered across reloads. */
export function authOrigin(): AuthOrigin {
  try {
    return JSON.parse(sessionStorage.getItem(ORIGIN_KEY) ?? '{}')
  } catch {
    return {}
  }
}

/**
 * Remembers which button opened the sign-in window, because creating an account
 * reloads the page, and sends the tap to Umami. home_auth_clicked and the
 * gate_cta_clicked of articles came first and are kept for older reports.
 * `ready` is false when Clerk was still loading and the person had to wait.
 */
export function rememberAuthOrigin(button: Element, ready: boolean) {
  const placement =
    button.closest<HTMLElement>('[data-auth-placement]')?.dataset
      .authPlacement ?? 'other'
  const page = window.location.pathname
  try {
    sessionStorage.setItem(ORIGIN_KEY, JSON.stringify({ placement, page }))
  } catch {
    /* storage blocked: the account is counted without its origin */
  }
  const action = button.classList.contains('ligadu-open-sign-up')
    ? 'sign_up'
    : 'sign_in'
  trackEvent('auth_clicked', { placement, action, ready })
  if (document.querySelector('[data-home-section]')) {
    trackEvent('home_auth_clicked', { placement, action })
  }
}

/**
 * Sends account_created once per new account, never for an ordinary sign-in:
 * creating an account opens its first session in the same moment, while later
 * sign-ins open newer ones. Nothing that identifies the person is sent.
 */
export function trackAccountCreated({ user, session }: ClerkState) {
  if (!user?.createdAt || !session) return
  const created = new Date(user.createdAt).getTime()
  if (new Date(session.createdAt).getTime() - created > 60_000) return
  // Leaves out Members still in the session they signed up with long ago
  if (Date.now() - created > 60 * 60_000) return

  const origin = authOrigin()
  try {
    if (localStorage.getItem(TRACKED_KEY) === String(created)) return
  } catch {
    return // without storage, every page would count the account again
  }
  const sent = trackEvent('account_created', {
    placement: origin.placement ?? 'other',
    page: origin.page ?? window.location.pathname,
    method: user.externalAccounts?.length ? 'google' : 'email',
  })
  if (sent) localStorage.setItem(TRACKED_KEY, String(created))
}
