import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { MessageData, Post, Thread } from '../../data/social'
import type { SocialData } from '../../backend/social'
import { directRoom } from '../../backend/social'
import { useHomeRace } from '../../online/Home'
import { useGame } from '../../store/useGameStore'

type Home=NonNullable<ReturnType<typeof useHomeRace>>
const empty:SocialData={posts:[],comments:[],messages:[],marks:[]}
export const LiveContext=createContext<ReturnType<typeof useLiveModel>|null>(null)
export const useLive=()=>useContext(LiveContext)
export const manage=()=>useGame.getState().set({dialog:'friends'})

export function useLiveModel(home:Home) {
  const {code,rooms,friends,socialView,viewSocial,api}=home
  const raw=home.social?.data??empty
  const who=(id:string)=>friends.find(p=>p.code===id||'@'+p.handle===id)
  const label=(id:string)=>id===code?'You':'@'+(who(id)?.handle??'friend')
  const visit=(id:string)=>{
    if(id==='You'||id===code)useGame.getState().set({page:'Profile',profileTab:'Overview'})
    else if(who(id))home.visit(who(id)!.code)
  }
  const [failure,warn]=useState('')
  const mounted=useRef(true)
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
  async function write(action:string,data:Record<string,unknown>,quiet=false){
    if(!api)return false
    try {
      const ok=await api.socialWrite(action,data)
      if(!mounted.current)return false
      if(!quiet)warn('')
      if(action==='group')await home.refresh()
      else if(action!=='typing')void home.refresh()
      return ok||action==='delete'
    }catch(err){
      if(!mounted.current||quiet)return false
      const reason=err instanceof Error?err.message:''
      const text=reason==='RATE_LIMITED'?'Please wait a minute before sending more.':
        reason==='PHOTO_LIMIT'?'You have 12 photo posts. Remove one before adding another.':
        reason==='SOCIAL_LIMIT'?'Storage limit reached. Delete older items to make space.':
        reason==='INVALID_QUOTE'?'That message is unavailable. Cancel your reply and try again.':
        reason==='NETWORK'?'Connection interrupted. Check your connection and try again.':
        'Couldn’t save this change. Check that everyone is still connected and retry.'
      warn(text)
      useGame.getState().notify(text)
      void home.refresh()
      return false
    }
  }
  const mark=(id:string,kind:string,on:boolean,value='')=>write('mark',{id,kind,on,value})
  const marks=(id:string,kind:string)=>raw.marks.filter(m=>m.item===id&&m.kind===kind)
  const mine=(id:string,kind:string)=>marks(id,kind).some(m=>m.author===code)
  const posts:Post[]=raw.posts.map(p=>({
    id:p.id,author:label(p.author),time:Date.parse(p.created),kind:p.kind,text:p.body,title:p.title,
    road:p.title,count:marks(p.id,'like').length,squad:false
  }))
  const names=new Map(rooms.map(r=>[r.id,r.title||label(r.members.find(x=>x!==code)!)]))
  for(const person of friends)names.set(directRoom(code,person.code),'@'+person.handle)
  const threads:Thread[]=Array.from(names,([id,title])=>{
    const room=rooms.find(r=>r.id===id)
    const rows=raw.messages.filter(m=>m.room===id)
    const items:MessageData[]=rows.map(m=>{
      const original=rows.find(q=>q.id===m.quoted)
      const card=m.card??(m.milestone?{type:'Roadmap',title:m.milestone}:undefined)
      return {id:m.id,author:label(m.author),text:m.body,card,time:Date.parse(m.created),
        quoteId:original?.id,quote:original?label(original.author)+': '+(original.body||original.card?.title||original.milestone):undefined,
        edited:!!m.changed,pinned:mine(m.id,'pin'),
        reactions:Object.fromEntries(marks(m.id,'emoji').map(t=>[label(t.author),t.value]))}
    })
    return {id,title,group:!!room?.title,unread:room?.unread??0,items}
  })
  const thread=threads.find(t=>t.id===socialView.room)??threads[0]
  const room=rooms.find(r=>r.id===thread?.id)
  function open(id:string){viewSocial(v=>({...v,room:id,messages:50}))}
  useEffect(()=>{
    if(thread&&thread.id!==socialView.room)open(thread.id)
  },[thread?.id,socialView.room])
  const pulse=useRef(0)
  function typing(){
    if(!thread||Date.now()-pulse.current<3200||!useGame.getState().game.profile.readReceipts)return
    pulse.current=Date.now()
    void write('typing',{room:thread.id},true)
  }
  return {raw,posts,threads,thread,room,home,write,who,label,visit,open,mark,mine,failure,typing,
    photo:(id:string)=>api!.socialPhoto(id)}
}

// Read only a transcript that is actually on screen, including in mobile tabs.
export function useSeen(id:string,last?:string) {
  const live=useLive()
  const ref=useRef<HTMLDivElement>(null)
  const unread=live?.room?.unread
  const latest=live?.room?.last
  const [attempt,retry]=useState(0)
  useEffect(()=>{
    const node=ref.current
    if(!live||!node||!unread||!last||latest!==last||live.home.socialView.room!==id)return
    let visible=false,done=false
    let timer:number
    const ack=()=>{
      if(!visible||document.hidden||done||!navigator.onLine)return
      done=true
      void live.write('seen',{room:id,id:last,receipt:useGame.getState().game.profile.readReceipts},true).then(ok=>{
        if(!ok&&done)timer=window.setTimeout(()=>retry(n=>n+1),7000)
      })
    }
    const observer=new IntersectionObserver(([e])=>{visible=e.isIntersecting;ack()})
    observer.observe(node)
    document.addEventListener('visibilitychange',ack)
    window.addEventListener('online',ack)
    return ()=>{done=false;observer.disconnect();window.clearTimeout(timer);document.removeEventListener('visibilitychange',ack);window.removeEventListener('online',ack)}
  },[id,last,latest,unread,attempt,live?.home.socialView.room])
  return ref
}
