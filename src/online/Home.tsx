import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { initialSocial, directRoom, type SocialData, type ChatRoom } from '../backend/social'
import type { Provider } from '../backend/provider'
import { pendingInvite,clearInvite } from './invite'
import { useContinuity } from './useContinuity'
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
  const previousPeople=useRef<Friend[]|undefined>(undefined)
  useEffect(()=>{
    const before=previousPeople.current
    previousPeople.current=board?.people
    if(!before || !board)return
    const accepted=board.people.find(p=>p.state==='friends' && before.some(x=>x.code===p.code&&x.state==='sent'))
    const received=board.people.find(p=>p.state==='received' && !before.some(x=>x.code===p.code))
    if(accepted)useGame.getState().notify('@'+accepted.handle+' accepted your friend request')
    else if(received)useGame.getState().notify('Friend request from @'+received.handle+' · Open Social')
  },[board])

  const [socialView,viewSocial]=useState(initialSocial)
  const [updates,setUpdates]=useState<{code:string;rooms:ChatRoom[];data?:SocialData}>()
  const socialVersion=useRef('')
  const social=updates?.code===code?updates:undefined
  const rooms=social?.rooms??[]
  const unread=rooms.reduce((n,r)=>n+r.unread,0)
  const currentView=useRef(socialView)
  currentView.current=socialView
  const stamp=useRef('')
  const reading=useRef(false)
  const [ticket,setTicket]=useState(pendingInvite)
  const [linkStatus,report]=useState('')
  const [linkRetry,tryLink]=useState(0)
  const person=account?.profile
  const needsName=!!person && person.display_name==='Player' && /^player_[a-f0-9]{12}$/.test(person.handle)
  const ready=!!person && !needsName
  const cloud=useContinuity(ready?api:null,g.profile.id)

  // The approved username is canonical. Internal save and membership keys
  // stay stable across renames and are never used as a second public ID.
  useEffect(()=>{
    if(!person || needsName || g.demo) return
    const p=useGame.getState().game.profile
    if(p.username!==person.handle || p.name!==person.display_name || !p.linked)
      useGame.getState().updateProfile({username:person.handle,name:person.display_name,linked:true})
  },[person?.handle,person?.display_name,needsName,g.demo,g.profile.username,g.profile.name,g.profile.linked])

  async function refresh(background=false) {
    if(!api || (background && reading.current)) return
    const id=++loadId.current
    reading.current=true
    try {
      const view=currentView.current
      const open=useGame.getState().page==='Social'
      const result=await api.friendUpdates(stamp.current,ready?{version:socialVersion.current,view:{...view,open}}:undefined)
      if(id!==loadId.current||auth.current.current!==api) return
      if(result.rooms){
        const data=open?result.social:undefined
        if(data)socialVersion.current=result.version??''
        if(!open)socialVersion.current=''
        setUpdates(old=>{
          const next=data??(open&&old?.code===code?old.data:undefined)
          if(old?.code===code&&old.data===next&&JSON.stringify(old.rooms)===JSON.stringify(result.rooms))return old
          return {code,rooms:result.rooms!,data:next}
        })
      }
      if(result.board){
        const board={...result.board,cards:readCards(result.board.cards)}
        stamp.current=result.stamp
        show({code,board,at:Date.now()})
        const p=result.identity
        if(p && (p.handle!==person?.handle || p.display_name!==person?.display_name))
          auth.syncIdentity(api.playerId,p)
      }
      warn('')
    } catch(err) {
      if(id!==loadId.current || auth.current.current!==api)return
      stamp.current=''
      if(['FORBIDDEN','SIGN_IN_REQUIRED'].includes(message(err))){
        show(undefined)
        void auth.connect(null)
      }else{
        // Keep the last same-account snapshot and any unfinished request.
        warn('Can’t refresh friends. We’ll retry automatically.')
      }
    } finally { if (id===loadId.current) reading.current=false }
  }
  useEffect(()=>{
    last.current=''
    socialVersion.current=''
    setUpdates(undefined)
    viewSocial(initialSocial)
    stamp.current=''
    show(undefined)
    warn('')
    setSyncError('')
    report('')
    visit('')
    if(api) void refresh()
    return ()=>{loadId.current++; reading.current=false}
  },[api])
  useEffect(()=>{
    if(!api||!ready)return
    if(page==='Social'&&!socialView.room&&friends.length){
      viewSocial(v=>({...v,room:rooms.find(r=>r.unread)?.id??rooms[0]?.id??directRoom(code,friends[0].code)}))
      return
    }
    if(page!=='Social'){
      socialVersion.current=''
      setUpdates(old=>old?.data?{...old,data:undefined}:old)
    }
    void refresh()
  },[api,ready,page,socialView,friends.length])
  useEffect(()=>{
    if(!api)return
    const visible=()=>!document.hidden && navigator.onLine
    const update=()=>{if(visible()){void refresh(true);tick(i=>i+1)}}
    const offline=()=>{
      loadId.current++
      reading.current=false
      warn('You’re offline. Friends will update when you reconnect.')
    }
    if(!navigator.onLine)offline()
    window.addEventListener('offline',offline)
    const live=page==='Map'||page==='Arena'||page==='Social'||page==='Profile'||!!dialog||!!setup
    const id=window.setInterval(()=>{if(visible()) void refresh(true)},error?12000:page==='Social'?1600:live?2500:8000)
    document.addEventListener('visibilitychange',update)
    window.addEventListener('online',update)
    window.addEventListener('focus',update)
    return ()=>{
      window.clearInterval(id)
      document.removeEventListener('visibilitychange',update)
      window.removeEventListener('offline',offline)
      window.removeEventListener('online',update)
      window.removeEventListener('focus',update)
    }
  },[api,page,dialog,setup,error,person?.handle,person?.display_name])

  function dismissLink(){
    clearInvite()
    setTicket('')
    report('')
  }
  useEffect(()=>{
    if(!api || !ready || !ticket)return
    let running=false
    const redeem=async()=>{
      if(document.hidden || running || auth.current.current!==api)return
      running=true
      report('Connecting with your friend…')
      try{
        const reply=await api.friendLink(ticket,false)
        if(auth.current.current!==api)return
        dismissLink()
        report(reply.already?'Already friends with @'+reply.handle:'You’re now friends with @'+reply.handle)
        await refresh()
      }catch(e){
        if(auth.current.current!==api)return
        const reason=message(e)
        if(reason==='NETWORK'||reason==='RATE_LIMITED'||reason==='SIGN_IN_REQUIRED'){
          report('Couldn’t open this invitation. Please retry.')
          return
        }
        dismissLink()
        report(reason==='SELF_REQUEST'?'This is your own invite link.':
          reason==='LINK_EXPIRED'?'This invite was used or expired. Ask for a new link.':
          'Unable to connect. Check that both players allow friend requests.')
      }
    }
    void redeem()
    document.addEventListener('visibilitychange',redeem)
    return ()=>document.removeEventListener('visibilitychange',redeem)
  },[api,ready,ticket,linkRetry])
  useEffect(()=>{
    if (!api||!sharing||last.current===body||!navigator.onLine) return
    const source=g.race!.source
    const id=window.setTimeout(()=>{
      queue.current=queue.current.then(async()=>{
        if(auth.current.current!==api||useGame.getState().game.race?.source!==source||last.current===body)return
        send(true)
        try{
          await api.publishRace('sync',source,snapshot.summary,snapshot.tracks)
          if(auth.current.current!==api)return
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

  useEffect(()=>{
    if(!sharing || !syncError || last.current===body || !navigator.onLine || document.hidden)return
    const timer=window.setTimeout(()=>{
      if(navigator.onLine && !document.hidden)tick(i=>i+1)
    },30000)
    return ()=>window.clearTimeout(timer)
  },[syncError,sharing,body,retry])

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
  return {social,rooms,unread,socialView,viewSocial,cloud,auth,provider,account,api,code,board,ready,needsName,ticket,linkStatus,dismissLink,retryLink:()=>tryLink(i=>i+1),at:state?.at,error,syncError,working,sending,sharing,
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
