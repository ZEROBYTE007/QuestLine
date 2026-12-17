// Select the mode before importing the game. Its local store starts a writer and
// rolls the day on import, neither of which should happen during an OAuth callback.
const url = new URL(location.href)
const mode = url.searchParams.get('online')
const callback = mode === 'callback'
const code = callback && !url.searchParams.has('error') ? url.searchParams.get('code') : null
if (callback) history.replaceState(null, '', url.pathname + '?online=1')

if (
  import.meta.env.VITE_ONLINE_ENABLED === 'true' &&
  !import.meta.env.QUESTLINE_STANDALONE &&
  (mode === '1' || callback)
) {
  void import('./online/CloudApp').then(({ mount }) => mount(callback ? (code ?? '') : null))
} else {
  void import('./main')
}
