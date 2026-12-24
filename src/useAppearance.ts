import { useSyncExternalStore } from 'react'

const darkMode = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)')
function subscribe(update: () => void) {
  if (!darkMode) return () => {}
  darkMode.addEventListener('change', update)
  return () => darkMode.removeEventListener('change', update)
}
const systemDark = () => !!darkMode && darkMode.matches

// Black is the saved ID for the adaptive monochrome swatch in both themes.
export function useAppearance(profile: { theme: string; accent: string }) {
  const dark = useSyncExternalStore(subscribe, systemDark, () => false)
  const theme = profile.theme === 'System' ? (dark ? 'Dark' : 'Light') : profile.theme
  const monochrome = theme === 'Dark' ? 'White' : 'Black'
  const accent = profile.accent === 'Black' ? monochrome : profile.accent
  return { theme, accent, monochrome }
}
