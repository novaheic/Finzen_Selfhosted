// Simple Umami tracking helper
// Only tracks events in production where umami script is loaded
export const trackEvent = (eventName: string) => {
  if (typeof window !== 'undefined' && (window as any).umami) {
    (window as any).umami.track(eventName)
  }
}
