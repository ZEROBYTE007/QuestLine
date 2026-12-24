import { Cloud } from 'lucide-react'

export function OnlineLink() {
  if (import.meta.env?.VITE_ONLINE_ENABLED !== 'true' || import.meta.env?.QUESTLINE_STANDALONE) return null
  return (
    <button className="outline-btn" type="button" onClick={() => location.assign('?online=1')}>
      <Cloud size={18} /> {import.meta.env?.VITE_QL_AWS_URL ? 'Sign in or sign up' : 'Online profile'}
    </button>
  )
}
