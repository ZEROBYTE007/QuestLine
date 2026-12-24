import { useEffect, useId, useRef, useState } from 'react'
import { CheckCircle2, CircleAlert, LoaderCircle } from 'lucide-react'
import type { CloudAdapter, UsernameCheck } from '../backend/cloud'

// Also works in the offline build. The database owns the final policy.
const protectedName = /^(the|real|official)?(questline|admin|administrator|staff|moderator|support|helpdesk|security|system|official)(team|official|staff|admin|support|moderator|security|help|hq)?$|^(admin|support|team|staff|help|security|moderator)questline$/
const foldedName = new RegExp(protectedName.source.replaceAll('l','i'))
export function isReserved(value:string) {
  const raw=value.toLowerCase().replaceAll('_','')
  const resemblesRole=(s:string)=>foldedName.test(s.replace(/[013457l]/g,c=>'oieasti'['013457l'.indexOf(c)]))
  return /^player_[a-f0-9]{12}$/i.test(value) || resemblesRole(raw) || resemblesRole(raw.replace(/^\d+|\d+$/g,''))
}

function formatProblem(handle:string) {
  if (/\s/.test(handle)) return 'Spaces aren’t allowed.'
  if (/[^a-zA-Z0-9_]/.test(handle)) return 'Use letters, numbers or underscores.'
  if (handle.length<3) return 'Use at least 3 characters.'
  if (handle.length>24) return 'Use up to 24 characters.'
  return ''
}

type Props = {
  value:string
  change:(next:string)=>void
  api?:CloudAdapter|null
  current?:string
  disabled?:boolean
  saveError?:string
}

type Result = {name:string; api:CloudAdapter; check:UsernameCheck|null}

export function useUsername({value,change,api,current,disabled,saveError}:Props) {
  const id=useId()
  const input=useRef<HTMLInputElement>(null)
  const [result,setResult]=useState<Result>()
  const [retry,again]=useState(0)
  const raw=value.replace(/^@/,'')
  const username=raw.toLowerCase()
  const problem=formatProblem(raw)
  const unchanged=!!current && current===username
  const needsLookup=!!api && !problem && !unchanged
  const reserved=!problem && !unchanged && isReserved(username)

  useEffect(()=>{
    setResult(undefined)
    if(!api || !needsLookup)return
    let current=true
    const timer=window.setTimeout(async()=>{
      try{
        const check=await api.checkUsername(username)
        if(current)setResult({name:username,api,check})
      }catch{
        if(current)setResult({name:username,api,check:null})
      }
    },375)
    return ()=>{current=false;window.clearTimeout(timer)}
  },[api,needsLookup,username,retry,saveError])

  const check=result?.api===api && result?.name===username ? result.check : undefined
  const waiting=needsLookup && check===undefined
  const failed=needsLookup && check===null
  const issue=problem || (reserved || check?.status==='reserved' ? 'That username is reserved.' :
    check?.status==='taken' ? 'That username is taken.' :
    check?.status==='invalid' ? 'Choose another username.' : '')
  const available=check?.status==='available'
  const message=!value || unchanged ? '' : issue || (waiting ? 'Checking availability…' :
    failed ? 'Couldn’t check availability.' : available ? 'Username available' :
    check?.status==='own' ? 'Your current username' : 'Sign in to check availability.')
  const blocked=!!issue || waiting || failed
  const field=<div className="username-field" data-tone={issue || failed?'warning':available?'success':'neutral'}>
    <label htmlFor={id}>Username</label>
    <input ref={input} id={id} name="handle" value={value} required placeholder="@username" disabled={disabled}
      maxLength={26} autoCapitalize="none" autoCorrect="off" autoComplete="username" spellCheck={false}
      aria-describedby={id+'-hint'} aria-invalid={!!value && !!issue}
      onChange={e=>change(e.target.value)}/>
    <div id={id+'-hint'} className="username-hint" role="status" aria-live="polite">
      {message && <>
        {issue||failed ? <CircleAlert size={15}/> : waiting ? <LoaderCircle size={15}/> : available ? <CheckCircle2 size={15}/> : null}
        {message}
      </>}
    </div>
    {failed && <button type="button" className="name-choice" onClick={()=>again(i=>i+1)}>Try again</button>}
    {!!issue && !!check?.suggestions.length && <div className="name-options" role="group" aria-label="Available suggestions">
      <span>Try one of these</span>
      {check.suggestions.map(name=><button type="button" className="name-choice" disabled={disabled} key={name}
        onClick={()=>{change(name);input.current?.focus()}}>@{name}</button>)}
    </div>}
  </div>
  return {field,username,blocked}
}
