type EventData = Record<string, string | number | boolean>

/** Sends an event to Umami. Returns false when Umami isn't there, e.g. blocked by the browser. */
export function trackEvent(name: string, data: EventData): boolean {
  const { umami } = window as {
    umami?: { track: (name: string, data: EventData) => void }
  }
  if (!umami) return false
  umami.track(name, data)
  return true
}
