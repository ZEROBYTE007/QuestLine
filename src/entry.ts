import { captureInvite } from './online/invite'
// Select the mode before importing the game. Its local store starts a writer and
// rolls the day on import, neither of which should happen during an OAuth callback.
const url = new URL(location.href)
const mode = /^\/admin\/?$/.test(url.pathname) && import.meta.env.VITE_QL_AWS_URL ? '1' : url.searchParams.get('online')
const callback = mode === 'callback'
const code = callback && !url.searchParams.has('error') ? url.searchParams.get('code') : null
if (callback) history.replaceState(null, '', url.pathname + '?online=1')

if (
  import.meta.env.VITE_ONLINE_ENABLED === 'true' &&
  !import.meta.env.QUESTLINE_STANDALONE &&
  (mode === '1' || callback) &&
  (!import.meta.env.VITE_QL_AWS_URL || url.searchParams.has('admin') || url.searchParams.has('library') || /^\/admin\/?$/.test(url.pathname))
) {
  void import('./online/CloudApp').then(({ mount }) => mount(callback ? (code ?? '') : null))
} else {
  if (import.meta.env.VITE_QL_AWS_URL && mode === '1') {
    captureInvite(url)
    // Opening a second link in this tab can be a fragment-only navigation.
    let reloading=false
    const openInvitation=(event:Event)=>{
      if(!location.hash.startsWith('#invite='))return
      event.stopImmediatePropagation()
      if(reloading)return
      reloading=true
      location.reload()
    }
    window.addEventListener('popstate',openInvitation,true)
    window.addEventListener('hashchange',openInvitation,true)
    // A real invitation must never open the simulated demo directory.
    try { sessionStorage.setItem('questline.active-mode','personal') } catch { /* Storage unavailable. */ }
    const friend = /^#friend=(Q[0-9A-F]{9})$/i.exec(url.hash)?.[1]
    if (friend) url.searchParams.set('friend',friend)
    if (!url.hash || friend) url.hash='#/social'
    history.replaceState(null,'',url)
  }
  void import('./main')
}
