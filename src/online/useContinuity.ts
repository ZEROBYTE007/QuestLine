import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { CloudAdapter, Continuity } from '../backend/cloud'
import { useGame, restoreGame } from '../store/useGameStore'
import { continueWork } from '../productivity/continuity'
import { snapshot, readSnapshot, fingerprint } from './saveData'

const key='questline.sync.v1'
type Binding={owner:string;local:string;revision:number;hash:string}
type State={
  meta?:Continuity; linked:boolean; busy:boolean; pending:boolean; error:string
  change?:'new'|'conflict'; receipts:string[]
}
function binding():Binding|undefined{
  try{return JSON.parse(localStorage.getItem(key)||'null')??undefined}catch{return}
}
const interrupted='Couldn’t reach your cloud save. Local progress is safe. Reconnect to retry.'

class PlayerSync {
  state:State={linked:false,busy:false,pending:false,error:'',receipts:[]}
  observers=new Set<()=>void>()
  subscribe=(fn:()=>void)=>{this.observers.add(fn);return ()=>{this.observers.delete(fn)}}
  get=()=>this.state
  set=(patch:Partial<State>)=>{
    this.state={...this.state,...patch}
    this.observers.forEach(fn=>fn())
  }
  active=false
  timer?:number
  private reading=false
  private checking=0
  private base?:Binding
  private receiptKey:string
  private waiting:string[]=[]
  private writingReceipts=false
  constructor(private api:CloudAdapter|null,private id:string){
    this.receiptKey='questline.seen.'+(api?.playerId??id)
    const b=binding()
    if(api&&b?.owner===api.playerId&&b.local===id){
      this.base=b
      this.state.linked=true
    }
    try{
      const seen=JSON.parse(localStorage.getItem(this.receiptKey)||'[]')
      if(Array.isArray(seen))this.state.receipts=seen.filter(k=>typeof k==='string').slice(0,128)
    }catch{/* memory only */}
  }
  private alive=()=>this.active&&useGame.getState().game.profile.id===this.id&&!useGame.getState().game.demo
  private remember=(ids:string[])=>{
    const receipts=[...new Set([...ids,...this.state.receipts])].slice(0,128)
    if(JSON.stringify(receipts)===JSON.stringify(this.state.receipts))return
    this.set({receipts})
    try{localStorage.setItem(this.receiptKey,JSON.stringify(receipts))}catch{/* session only */}
  }
  mark=(ids:string[])=>{
    this.remember(ids)
    this.waiting=[...new Set([...ids,...this.waiting])].slice(0,128)
    void this.flushReceipts()
  }
  private flushReceipts=async()=>{
    if(!this.api||!this.waiting.length||this.writingReceipts||!navigator.onLine)return
    this.writingReceipts=true
    const batch=this.waiting.splice(0)
    try{
      const receipts=await this.api.markNotices(batch)
      if(this.alive())this.remember(receipts)
    }catch{this.waiting=[...new Set([...this.waiting,...batch])].slice(0,128)}
    finally{this.writingReceipts=false}
  }
  private connect=(revision:number,hash:string)=>{
    const b={owner:this.api!.playerId,local:this.id,revision,hash}
    localStorage.setItem(key,JSON.stringify(b))
    this.base=b
    this.set({linked:true,change:undefined,error:'',pending:false})
  }
  pause=()=>{
    if(this.state.busy)return
    clearTimeout(this.timer)
    try{if(binding()?.owner===this.api?.playerId)localStorage.removeItem(key)}
    catch{this.set({error:'Couldn’t pause saving. Check browser storage.'});return}
    this.base=undefined
    this.set({linked:false,change:undefined,pending:false,error:''})
  }
  private safeToResume=()=>{
    const s=useGame.getState()
    return this.alive()&&!s.recovery&&!s.storageWarning&&!s.setup&&!s.center&&!s.dialog&&!s.selected&&
      !s.game.focus&&!s.qRequest&&!document.hidden&&(s.page==='Map'||s.page==='Daily')&&
      !document.querySelector('dialog[open],.dc-editor,.dc-delete,input:focus,textarea:focus')
  }
  private evaluate=async(opening=false)=>{
    const b=this.base
    const meta=this.state.meta
    const s=useGame.getState()
    if(!this.alive()||!b||!meta||s.setup||s.storageWarning||this.state.busy)return
    const request=++this.checking
    const raw=snapshot(s.game)
    const hash=await fingerprint(raw)
    if(request!==this.checking||!this.alive()||this.base!==b||this.state.busy||this.state.meta!==meta)return
    const dirty=hash!==b.hash
    if(meta.revision!==b.revision){
      this.set({change:dirty?'conflict':'new',pending:dirty})
      // An already paired, unchanged browser may pick up progress on launch.
      // Never replace work underneath an active editor or an open task.
      if(opening&&!dirty&&this.safeToResume()&&useGame.getState().game===s.game)
        await this.download(meta.revision,true)
      return
    }
    if(dirty){
      this.set({pending:true})
      clearTimeout(this.timer)
      this.timer=window.setTimeout(()=>void this.upload(b.revision,false),1800)
    }else this.set({pending:false,change:undefined})
  }
  refresh=async()=>{
    if(!this.api||this.reading||this.state.busy||!this.alive())return
    if(!navigator.onLine){this.set({error:interrupted});return}
    this.reading=true
    const current=this.state.meta
    try{
      const meta=await this.api.continuity()
      if(!this.alive()||this.state.busy||this.state.meta!==current)return
      this.remember(meta.receipts)
      this.set({meta,error:this.state.error===interrupted?'':this.state.error})
      void this.flushReceipts()
      await this.evaluate(!current)
    }catch{if(this.alive())this.set({error:interrupted})}
    finally{this.reading=false}
  }
  upload=async(expected:number,manual=true)=>{
    const s=useGame.getState()
    if(!this.api||this.state.busy||!this.alive()||s.setup||s.storageWarning)return
    const prior=binding()
    if(!manual&&(!this.base||prior?.local!==this.id||prior.owner!==this.api.playerId||prior.revision!==expected||this.state.change)){
      if(prior?.revision!==expected)this.set({change:'conflict'})
      return
    }
    const raw=snapshot(s.game)
    if(new TextEncoder().encode(raw).length>393216){
      this.set({error:'Save exceeds 384 KiB. Use a full backup in Settings to move this game.'})
      return
    }
    clearTimeout(this.timer)
    this.set({busy:true,error:''})
    try{
      const hash=await fingerprint(raw)
      if(!this.alive())return
      if(!manual&&hash===this.base?.hash){this.set({pending:false});return}
      const reply=await this.api.saveContinuity(expected,raw,crypto.randomUUID())
      if(!this.alive())return
      this.set({meta:{...reply,receipts:this.state.receipts}})
      if(reply.conflict){this.set({change:'conflict'});return}
      this.connect(reply.revision,hash)
    }catch{if(this.alive())this.set({error:interrupted})}
    finally{
      this.set({busy:false})
      if(!this.state.error&&!this.state.change)void this.evaluate()
    }
  }
  download=async(expected:number,automatic=false)=>{
    if(!this.api||this.state.busy||!this.alive())return
    const previous=useGame.getState().game
    this.set({busy:true,error:''})
    clearTimeout(this.timer)
    try{
      const {snapshot:raw,...meta}=await this.api.continuity(true)
      if(!this.alive())return
      this.set({meta})
      if(!raw||meta.revision!==expected||useGame.getState().game!==previous){
        this.set({change:'conflict',error:'Progress changed. Review both saves again.'})
        return
      }
      const next=readSnapshot(raw,previous)
      const hash=await fingerprint(snapshot(next))
      if(!this.alive())return
      if(automatic&&(!this.safeToResume()||binding()?.owner!==this.api.playerId))return
      if(useGame.getState().recovery||useGame.getState().storageWarning)throw Error('LOCAL_RECOVERY')
      restoreGame(next,previous,true)
      this.connect(meta.revision,hash)
      useGame.getState().set({center:undefined})
      continueWork(undefined,false)
    }catch(err){
      if(this.alive())this.set({error:err instanceof Error&&err.message==='NETWORK'?interrupted:
        'Unable to load this save safely. Check your browser storage and try again.'})
    }finally{
      this.set({busy:false})
      if(!this.state.error&&!this.state.change)void this.evaluate()
    }
  }
  start=()=>{
    this.active=true
    if(!this.api)return ()=>{this.active=false}
    // Signing in as a different player on a shared browser ends the previous pairing.
    const previous=binding()
    if(previous&&previous.owner!==this.api.playerId){
      try{localStorage.removeItem(key)}catch{/* storage unavailable */}
    }
    const refresh=()=>{if(!document.hidden)void this.refresh()}
    const offline=()=>this.set({error:interrupted})
    const watch=useGame.subscribe((next,old)=>{
      if(!this.base||next.game===old.game||next.setup||this.state.busy)return
      this.checking++
      clearTimeout(this.timer)
      this.timer=window.setTimeout(()=>void this.evaluate(),250)
    })
    const timer=window.setInterval(()=>{
      if(this.base||this.waiting.length||useGame.getState().center||this.state.error)refresh()
    },30000)
    window.addEventListener('online',refresh)
    window.addEventListener('offline',offline)
    document.addEventListener('visibilitychange',refresh)
    const changed=(e:StorageEvent)=>{
      if(e.key===this.receiptKey&&e.newValue){
        try{this.remember(JSON.parse(e.newValue))}catch{/* invalid local receipt */}
      }
      if(e.key!==key)return
      const b=binding()
      this.base=b?.owner===this.api?.playerId&&b?.local===this.id?b:undefined
      this.set({linked:!!this.base,change:undefined,pending:false})
      refresh()
    }
    window.addEventListener('storage',changed)
    refresh()
    return ()=>{
      this.active=false
      watch()
      window.clearInterval(timer)
      clearTimeout(this.timer)
      window.removeEventListener('online',refresh)
      window.removeEventListener('offline',offline)
      window.removeEventListener('storage',changed)
      document.removeEventListener('visibilitychange',refresh)
    }
  }
}

export function useContinuity(api:CloudAdapter|null,id:string){
  const sync=useMemo(()=>new PlayerSync(api,id),[api,id])
  const state=useSyncExternalStore(sync.subscribe,sync.get,sync.get)
  useEffect(sync.start,[sync])
  return {sync,...state}
}
