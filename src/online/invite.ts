// The secret stays in the URL fragment until startup. Never send it in a
// query string or include it in saved games. Old #friend= links are manual.
const key = 'questline.pending-invite'
const valid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
let pending = ''
export function captureInvite(url:URL) {
  if (window.top !== window.self) return
  const value = url.hash.startsWith('#invite=') ? url.hash.slice(8) : ''
  if (valid.test(value)) {
    pending = value
    url.hash = '#/social'
    try {sessionStorage.setItem(key,value)} catch { /* Keep in memory. */ }
  } else if (url.hash==='#/social' && !url.searchParams.has('friend')) {
    try {
      const saved=sessionStorage.getItem(key)
      if(saved && valid.test(saved)) pending=saved
    } catch { /* No cached invitation. */ }
  } else clearInvite()
}
export function pendingInvite(){return pending}
export function clearInvite(){
  pending=''
  try {sessionStorage.removeItem(key)} catch { /* No persistent storage. */ }
}
