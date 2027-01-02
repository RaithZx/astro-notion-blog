import { authOrigin } from './account-tracking'
import { trackEvent } from './umami'

type Form = 'sign_up' | 'sign_in'

interface ClerkError {
  code?: string
  meta?: { param_name?: string }
}

interface OAuthAttempt {
  error?: { code?: string } | null
}

interface ClerkInstance {
  user?: unknown
  client?: {
    signUp?: { verifications?: { externalAccount?: OAuthAttempt } }
    signIn?: { firstFactorVerification?: OAuthAttempt }
  }
  /** Internal to Clerk, so its absence must not break anything. */
  __internal_onAfterResponse?: (
    callback: (
      request: { path?: string } | undefined,
      response: { payload?: { errors?: ClerkError[] } | null } | undefined
    ) => void
  ) => void
}

const FORM = '.cl-signUp-root, .cl-signIn-root'
const ERRORS = '.cl-formFieldErrorText, .cl-alertText'

/** Clerk's own names for the steps that matter; any other goes as it is. */
const STEP_EVENTS: Record<string, string> = {
  start: 'auth_form_viewed',
  emailCode: 'auth_code_viewed',
  complete: 'auth_details_viewed', // back from Google, terms still to accept
}

const GOOGLE_KEY = 'ligadu-auth-google'

/** Umami shows some of these as Chrome. Google may refuse sign-in inside them. */
const inApp = () =>
  /Instagram/.test(navigator.userAgent)
    ? 'instagram'
    : /FBAN|FBAV|FB_IAB/.test(navigator.userAgent)
      ? 'facebook'
      : 'none'

const clerk = () => (window as { Clerk?: ClerkInstance }).Clerk

/** Clerk leaves the user undefined, not null, while it opens a new session. */
const signedOut = () => clerk()?.user === null

/**
 * Measures each step between the sign-up button and the account, to show where
 * people give up. Clerk draws the form and reports nothing about it, so the
 * steps are read from its class names. What people type is never read or sent.
 */
export function initAuthTracking() {
  watchWallButton()

  let form: Form = 'sign_up'
  let step = ''
  let openedAt = 0
  let closing: number | undefined
  let lastApiError = 0
  let typed = false
  let toGoogle = false
  let errorShown = ''

  const send = (name: string, data: Record<string, string | number> = {}) =>
    trackEvent(name, {
      form,
      placement: authOrigin().placement ?? 'other',
      ...data,
    })

  const sendClosed = (how: 'closed' | 'left_page') => {
    send('auth_closed', {
      step,
      how,
      seconds: Math.round((Date.now() - openedAt) / 1000),
    })
    step = ''
  }

  const check = () => {
    const root = document.querySelector(FORM)
    if (!root) {
      // Clerk takes the form away for a moment between steps
      if (step && !closing) {
        closing = window.setTimeout(() => {
          closing = undefined
          if (step && !document.querySelector(FORM) && signedOut()) {
            sendClosed('closed')
          }
        }, 1500)
      }
      return
    }

    const card = root.querySelector(
      '[class*="cl-signUp-"], [class*="cl-signIn-"]'
    )
    const [, kind, name] =
      card?.getAttribute('class')?.match(/cl-sign(Up|In)-(\w+)/) ?? []
    if (name) {
      const nextForm: Form = kind === 'Up' ? 'sign_up' : 'sign_in'
      if (!step) {
        openedAt = Date.now()
        typed = false
        toGoogle = false
      }
      if (name !== step || nextForm !== form) {
        form = nextForm
        step = name
        errorShown = ''
        send(STEP_EVENTS[name] ?? 'auth_step_viewed', { step })
      }
    }

    // Errors found by the form itself, such as a short password. Those found by
    // Clerk's server come with a code, below.
    const error = root.querySelector(ERRORS)
    const field =
      error
        ?.closest('.cl-formField')
        ?.getAttribute('class')
        ?.match(/cl-formField__(\w+)/)?.[1] ?? 'form'
    const shown = error?.textContent ? `${field}:${error.textContent}` : ''
    if (shown && shown !== errorShown && Date.now() - lastApiError > 3000) {
      send('auth_error', { step, field, code: 'form_check' })
    }
    errorShown = shown
  }

  let timer: number | undefined
  new MutationObserver(() => {
    if (timer) return
    timer = window.setTimeout(() => {
      timer = undefined
      check()
    }, 100)
  }).observe(document.body, { childList: true, subtree: true })
  check()

  document.addEventListener(
    'click',
    ({ target }) => {
      if (!(target instanceof Element) || !target.closest(FORM)) return
      if (target.closest('.cl-socialButtonsBlockButton__google')) {
        check()
        toGoogle = true
        send('auth_google_clicked', { app: inApp() })
        try {
          sessionStorage.setItem(GOOGLE_KEY, String(Date.now()))
        } catch {
          // Private mode: the way back goes unmeasured
        }
      }
    },
    true
  )
  document.addEventListener(
    'input',
    ({ target }) => {
      if (!(target instanceof Element) || !target.closest(FORM)) return
      check()
      if (typed) return
      typed = true
      send('auth_form_started')
    },
    true
  )
  // A form with empty or malformed fields is stopped by the browser before this
  document.addEventListener(
    'submit',
    ({ target }) => {
      if (!(target instanceof Element) || !target.closest(FORM)) return
      check()
      if (step === 'start') send('auth_form_submitted')
    },
    true
  )
  window.addEventListener('pagehide', () => {
    if (step && !toGoogle && signedOut()) sendClosed('left_page')
  })

  /** Someone who left for Google and is here again without an account. */
  const watchGoogleReturn = () => {
    let left = 0
    try {
      left = Number(sessionStorage.getItem(GOOGLE_KEY))
      sessionStorage.removeItem(GOOGLE_KEY)
    } catch {
      return
    }
    if (!left) return
    const seconds = Math.round((Date.now() - left) / 1000)
    let done = false
    const report = () => {
      if (done) return
      done = true
      // Signed in, or Google worked and only the terms are missing
      if (!signedOut() || step === 'complete') return
      const { signUp, signIn } = clerk()?.client ?? {}
      const error =
        signUp?.verifications?.externalAccount?.error ??
        signIn?.firstFactorVerification?.error
      trackEvent('auth_google_returned', {
        app: inApp(),
        seconds,
        code: error?.code ?? 'none',
      })
    }
    // Clerk needs a moment to open the session or the terms
    window.setTimeout(report, 4000)
    window.addEventListener('pagehide', report)
  }
  // Going back can show the page as it was, without loading it again
  window.addEventListener('pageshow', ({ persisted }) => {
    if (persisted) watchGoogleReturn()
  })

  return {
    /** Called once Clerk has loaded: how Google went, if they come from there. */
    watchGoogleReturn,
    /** Called once Clerk has loaded: its server's reasons for refusing. */
    watchErrors() {
      clerk()?.__internal_onAfterResponse?.((request, response) => {
        const errors = response?.payload?.errors
        if (!errors?.length || !/sign_(up|in)s/.test(request?.path ?? ''))
          return
        lastApiError = Date.now()
        errors.forEach(({ code, meta }) =>
          send('auth_error', {
            step,
            field: meta?.param_name ?? 'form',
            code: code ?? 'unknown',
          })
        )
      })
    },
  }
}

/** The wall starts well above its button, so reaching one isn't seeing the other. */
function watchWallButton() {
  const button = document.querySelector(
    '#content-gate :is(.ligadu-open-sign-up, .ligadu-join-submit)'
  )
  if (!button) return
  const slug =
    document.getElementById('article-start')?.dataset.articleSlug ?? ''
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      trackEvent('gate_cta_viewed', { slug })
    },
    { threshold: 1 }
  )
  observer.observe(button)
}
