import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Provider } from '../backend/provider'
import { useSession } from './useSession'
import { useGame, active } from '../store/useGameStore'
import { team } from '../world'
import { homeMap, homeSnapshot, invitationGraph, readCards, shape, type Board, type Friend } from './race'
import { companionFor } from '../data/companions'

export const homeEnabled=!!import.meta.env?.VITE_QL_AWS_URL && !import.meta.env?.QUESTLINE_STANDALONE
const HomeContext=createContext<ReturnType<typeof useHome>|null>(null)
export const useHomeRace=()=>useContext(HomeContext)
const message=(e:unknown)=>e instanceof Error ? e.message : ''

function useHome(provider:Provider) {
  const auth=useSession(provider,null)
  const account=auth.view?.account
  const api=account ? auth.current.current : null
  const code=account?.profile.player_code ?? ''
  const {game:g,setup,page,dialog}=useGame()
  const [state,show]=useState<{code:string; board:Board; at:number}>()
  const [error,warn]=useState('')
  const [syncError,setSyncError]=useState('')
  const [working,work]=useState(false)
  const [friend,visit]=useState('')
  const [sending,send]=useState(false)
  const [retry,tick]=useState(0)
  const loadId=useRef(0)
  const queue=useRef(Promise.resolve())
  const last=useRef('')
  const sharing=!!api&&!setup&&g.race?.code===code
  const board=state?.code===code?state.board:undefined
  const friends=board?.people.filter(p=>p.state==='friends') ?? []
  const requests=(board?.people.filter(p=>p.state==='received').length??0)+(board?.maps.filter(m=>!m.outgoing&&!m.joined).length??0)
  const snapshot=useMemo(()=>homeSnapshot(g,code),[g,code])
  const body=sharing?JSON.stringify(snapshot):''
  async function refresh() {
    if(!api) return
    const id=++loadId.current
    try {
      const result=await api.raceBoard()
      if(id!==loadId.current||auth.current.current!==api) return
      show({code,board:{...result,cards:readCards(result.cards)},at:Date.now()})
      warn('')
    } catch(err) {
      if(id!==loadId.current || auth.current.current!==api)return
      show(undefined)
      warn('Unable to refresh friends. Check your connection and retry.')
      if(['FORBIDDEN','SIGN_IN_REQUIRED'].includes(message(err))) void auth.connect(null)
    }
  }
  useEffect(()=>{
    last.current=''
    show(undefined)
    warn('')
    setSyncError('')
    visit('')
    if(api) void refresh()
    return ()=>{loadId.current++}
  },[api])
  useEffect(()=>{
    if(!api)return
    const visible=()=>!document.hidden && navigator.onLine
    const update=()=>{if(visible()){void refresh();tick(i=>i+1)}}
    const live=page==='Map'||page==='Arena'||page==='Social'||page==='Profile'||page==='Squad'||!!dialog
    const id=window.setInterval(()=>{if(visible() && live) void refresh()},30000)
    document.addEventListener('visibilitychange',update)
    window.addEventListener('online',update)
    return ()=>{
      window.clearInterval(id)
      document.removeEventListener('visibilitychange',update)
      window.removeEventListener('online',update)
    }
  },[api,page,dialog])
  useEffect(()=>{
    if (!api||!sharing||last.current===body) return
    const source=g.race!.source
    const id=window.setTimeout(()=>{
      queue.current=queue.current.then(async()=>{
        if(auth.current.current!==api||useGame.getState().game.race?.source!==source||last.current===body)return
        send(true)
        try{
          await api.publishRace('sync',source,snapshot.summary,snapshot.tracks)
          last.current=body
          setSyncError('')
        }catch(e){
          if(auth.current.current!==api)return
          if(message(e)==='SHARING_STOPPED'){
            useGame.getState().save({race:undefined})
            setSyncError('Sharing stopped on another device.')
            void refresh()
          }else setSyncError('Progress saved locally. Retry sharing when you’re online.')
        }finally{send(false)}
      })
    },500)
    return ()=>clearTimeout(id)
  },[body,api,sharing,retry,g.race?.source])

  async function action(job:()=>Promise<void>) {
    if(!api||working)return false
    work(true)
    warn('')
    try{
      await job()
      await refresh()
      return true
    }catch(err){
      const text=message(err)==='INVALID_ACTION'?'This invitation changed. Refresh and try again.':
        message(err)==='SHAPE_CHANGED'?'This map has changed. Review the new edition before sharing.':
        message(err)==='RATE_LIMITED'?'Please wait a minute before trying again.':
        message(err)==='NOT_FOUND'?'This map is no longer shared with you.':'Couldn’t save that change. Refresh and try again.'
      warn(text)
      useGame.getState().notify(text)
      return false
    }finally{work(false)}
  }
  async function start() {
    if(!api || setup || g.demo) throw Error('SIGN_IN_REQUIRED')
    const source=crypto.randomUUID()
    await queue.current
    await api.publishRace('start',source,snapshot.summary,snapshot.tracks)
    if(auth.current.current!==api || useGame.getState().game.profile.id!==g.profile.id)return
    last.current=JSON.stringify(snapshot)
    useGame.getState().save({race:{code,source}})
    setSyncError('')
  }
  const toggle=(enabled:boolean)=>action(async()=>{
    if(enabled) return start()
    await queue.current
    await api!.publishRace('stop',crypto.randomUUID(),{},{})
    if(g.race?.code===code)useGame.getState().save({race:undefined})
    last.current=''
    setSyncError('')
  })
  function enter() {
    const s=useGame.getState()
    if(!s.setup || !account)return
    if(s.setup==='welcome'){
      const p=account.profile
      const coat=companionFor(p.cat_style.coat)
      s.updateProfile({name:p.display_name,username:p.handle,catName:coat,outfit:{...s.game.profile.outfit,coat}})
    }
    s.addJourney(active(s.game),team())
    useGame.getState().set({page:'Map',dialog:'',selected:''})
  }
  const openMap=(id:string)=>action(async()=>{
    const local=useGame.getState().game.maps.find(m=>m.party?.code===code&&m.party.id===id&&!m.archivedAt&&m.party.shape===shape(m))
    const map=local??homeMap(await api!.fetchMap(id),code)
    if(auth.current.current!==api) return
    const s=useGame.getState()
    if(s.setup)enter()
    if(!local)useGame.getState().addJourney(map,team())
    else s.save({active:s.game.maps.indexOf(local)})
    s.set({dialog:'',selected:'',page:'Map',jump:undefined})
    visit('')
  })
  const invite=(person:Friend)=>action(async()=>{
    const m=active(g)
    if(m.vacant || m.archivedAt || !m.nodes.length) throw Error('NOT_FOUND')
    if(!sharing)await start()
    if(auth.current.current!==api)return
    let id=m.party?.code===code&&m.party.shape===shape(m)?m.party.id:''
    if(!id){
      const graph=invitationGraph(m)
      await api!.shareGraph(graph)
      id=graph.id
      const s=useGame.getState()
      if(auth.current.current!==api || s.game.demo || !s.game.maps.some(v=>v.id===m.id&&shape(v)===shape(m))) throw Error('SHAPE_CHANGED')
      s.save({maps:s.game.maps.map(v=>v.id===m.id?{...v,party:{id,code,shape:shape(m)}}:v)})
      await auth.run(async a=>({account:await a.bootstrap()}))
    }
    await api!.friendAction('invite',person.code,id)
    useGame.getState().notify('Invited @'+person.handle+' to '+m.title)
  })
  return {auth,provider,account,api,code,board,at:state?.at,error,syncError,working,sending,sharing,
    friends,requests,friend,visit,refresh,invite,openMap,enter,toggle,summary:snapshot.summary,
    retry:()=>{tick(i=>i+1);void refresh()}}
}

function Session({provider,children}:{provider:Provider;children:ReactNode}){
  const home=useHome(provider)
  return <HomeContext.Provider value={home}>{children}</HomeContext.Provider>
}

export function HomeProvider({children}:{children:ReactNode}){
  const demo=useGame(s=>s.game.demo)
  const [provider,ready]=useState<Provider>()
  const [failed,fail]=useState(false)
  useEffect(()=>{
    if(!homeEnabled||demo)return
    let active=true
    import('../backend/aws').then(({awsProvider})=>{if(active)ready(awsProvider())}).catch(()=>fail(true))
    return ()=>{active=false}
  },[demo])
  if(!homeEnabled||demo)return <>{children}</>
  if(failed)return <><p role="alert">Online sign-in is unavailable. Reload to reconnect.</p>{children}</>
  if(!provider)return <p role="status">Opening Questline…</p>
  return <Session provider={provider}>{children}</Session>
}
