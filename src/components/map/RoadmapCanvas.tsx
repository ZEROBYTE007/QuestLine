import {Switcher} from '../../productivity/Maps'
import {Choice} from '../../productivity/Choice'
// Player view of the active journey and its phases.
import { useHomeRace } from '../../online/Home'
import { shape } from '../../online/race'
import type { Outfit } from '../../store/profile'
import {openPlayer} from '../../Lobby'

import {Options} from '../../V5'
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {ReactFlow,ReactFlowProvider,ViewportPortal,useReactFlow,type Viewport,type XYPosition} from '@xyflow/react'
import {animate,motion,motionValue,useReducedMotion,useTransform,type MotionValue} from 'motion/react'
import {PenTool,Maximize,Minus,Plus,Star,Users,SquareCheck} from 'lucide-react'
import {useGame,active} from '../../store/useGameStore'
import {RippleDotGrid,type RippleOrigin} from './RippleDotGrid'
import {PhaseNode} from './PhaseNode'
import {phaseOf,tasks} from './tasks'
import {perch,playersOnMap} from '../cat/perch'
import {CatAvatar} from '../cat/CatAvatar'
const spring={type:'spring',stiffness:240,damping:24,mass:.9} as const
const initial={x:0,y:0,zoom:1}
type Point={x:MotionValue<number>;y:MotionValue<number>}
function Edge({a,b,vertical}:{a:Point;b:Point;vertical:boolean}){
 const path=useTransform(()=>{const x=a.x.get(),y=a.y.get(),u=b.x.get(),v=b.y.get(),mid=(y+v)/2,sign=v>y?1:-1
 if(vertical)return `M${x} ${y} C${x} ${mid+60} ${u-sign*85} ${mid-60} ${u} ${v}`
 const l=x+67,r=u-67
 return `M${l} ${y} C${l} ${mid+sign*45} ${r} ${mid-sign*45} ${r} ${v}`})
 return <motion.path d={path} stroke="var(--ink)" strokeWidth={2.1} fill="none"/>
}
function Rider({point,from,name,days,variant,offset,boss,size,spacing,cat,visit}:{cat?:Outfit;visit?:()=>void;point:Point;from?:Point;name:string;days:number;variant:number;offset:number;boss:boolean;size:number;spacing:number}){
 const {wiggle,game}=useGame(),reduced=useReducedMotion() || !game.profile.animations,flight=useMemo(()=>motionValue(from&&!reduced?0:1),[])
 useLayoutEffect(()=>{if(!from||reduced)return;const controls=animate(flight,1,{duration:.78,ease:'linear'});return()=>controls.stop()},[])
 const dx=()=> (from?.x.get()??point.x.get())-point.x.get()-offset,dy=()=> (from?.y.get()??point.y.get())-point.y.get()+(boss?18:0)
 const lift=()=>Math.min(165,84+Math.abs(dy())*.25)
 const x=useTransform(()=>from?(1-flight.get())*dx():0),y=useTransform(()=>from?(1-flight.get())*dy()-4*lift()*flight.get()*(1-flight.get()):0)
 const trail=useTransform(()=>`M${dx()} ${dy()} Q${dx()/2} ${dy()/2-2*lift()} 0 0`)
 return <motion.div className="perched" style={{x:point.x,y:point.y,marginLeft:offset,marginTop:boss?-80:-59}}>{from&&!reduced&&<svg className="trail" width="1" height="1"><motion.path d={trail} fill="none" stroke="currentColor" strokeWidth={3} strokeDasharray="2 7" strokeLinecap="round" initial={{opacity:1}} animate={{opacity:[1,.95,0]}} transition={{duration:1.15,times:[0,.65,1]}}/></svg>}
 <motion.div style={{x,y,width:spacing,left:-spacing/2}} title={name} data-crowded={spacing<65} className="cat-tag nopan nodrag" role="button" tabIndex={0} aria-label={'View '+name} onClick={visit??(()=>openPlayer(name))} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(visit)visit();else openPlayer(name)}}}><span className={variant?'':'player-tag'}>{name}</span><motion.div animate={{rotate:!reduced&&wiggle===name?[0,-12,12,-9,9,0]:0}}><CatAvatar preview={cat} mine={name==='You'} days={days} variant={variant} size={size} interactive/></motion.div></motion.div></motion.div>
}
const readPoint=(p:Point)=>({x:p.x.get(),y:p.y.get()})
type JourneyProps = { onPhaseChange?: (id: string) => void }
function Journey({onPhaseChange}: JourneyProps){
 const {game:g,set,save,jump,searchHit,searchMatches}=useGame(),m=active(g),reduced=useReducedMotion() || !g.profile.animations,api=useReactFlow()
 const graph=useRef<HTMLDivElement>(null),[hostEl,setHostEl]=useState<HTMLDivElement|null>(null),[viewport,view]=useState<Viewport>(initial),[size,measure]=useState({w:0,h:0})
 const setGraphRef=useCallback((el:HTMLDivElement|null)=>{graph.current=el;setHostEl(prev=>prev===el?prev:el)},[])
 const [expandedPhaseId,expand]=useState(''),[rippleOrigin,ripple]=useState<RippleOrigin>(),before=useRef<Viewport>(initial)
 useEffect(()=>{
   onPhaseChange?.(expandedPhaseId)
   return ()=>onPhaseChange?.('')
 },[expandedPhaseId,onPhaseChange])
 const nodes=m.nodes.filter(n=>n.kind!=='Quest'),mobile=size.w<530, count=nodes.length
 const current=phaseOf(m,m.current)?.id??m.current
 const base=useMemo(()=>Array.from({length:count},(_,i)=>mobile?{x:i%2?46:-46,y:i*284}:{x:i*164,y:i%2?0:258}),[mobile,count])
 const points=useMemo(()=>base.map(p=>({x:motionValue(p.x),y:motionValue(p.y)})),[base])
 const home=useHomeRace()
 const shared=useMemo(()=>m.party?.code===home?.code&&m.party&&m.party.shape===shape(m)?m.party:undefined,[m,home?.code])
 const players:{name:string;spot:number;idleDays:number;cat?:Outfit;code?:string}[]=playersOnMap(g,nodes)
 if(home && shared && !g.demo) for(const f of home.friends) {
   const card=home.board?.cards[f.code],track=card?.tracks[shared.id]
   if(card && track && track.shape===shared.shape && track.spot<count)
     players.push({name:'@'+f.handle,code:f.code,spot:track.spot,idleDays:0,cat:card.summary.cat})
 }
 const move=useCallback((vp:Viewport,duration=330)=>{api.setViewport(vp,{duration:reduced?0:duration})},[api,reduced])
 const fit=useCallback((duration=0,overview=false)=>{
 const {w,h}=size;if(!w||!h)return
 if(mobile&&!overview){
   const z=Math.min(1,w/310,h/320)
   move({zoom:z,x:w/2,y:(213-284*players[0].spot)*z},duration)
   return
 }
 if(m.imported&&count>4&&!overview){
   const z=Math.min(1.14,w/728,h/528)
   move({zoom:z,x:w/2-Math.min(count-2.5,Math.max(1.5,players[0].spot+.5))*164*z,y:h/2-73*z},duration)
   return
 }
 const width=mobile?310:(count-1)*164+222,height=mobile?(count-1)*284+274:528
 const z=Math.max(m.imported?.015:.24,Math.min(1.22,w/width,h/height))
 move({zoom:z,x:w/2-(mobile?0:(count-1)*82*z),y:h/2-(mobile?(count-1)*142-51:73)*z},duration)
 },[size,count,mobile,move,m.imported,mobile||m.imported?players[0].spot:null])
 useLayoutEffect(()=>{const el=hostEl??graph.current;if(!el)return;const obs=new ResizeObserver(()=>{measure({w:el.clientWidth,h:el.clientHeight})});obs.observe(el);return()=>obs.disconnect()},[hostEl])
 useEffect(()=>{expand('');fit()},[fit])
 const selected=nodes.findIndex(n=>n.id===expandedPhaseId),height=selected<0?0:Math.min(276,tasks(m,nodes[selected]).length*46+12)
 useLayoutEffect(()=>{
 const center=base[selected],controls=points.flatMap((point,i)=>{
 const pos=base[i],vx=center?pos.x-center.x:0,vy=center?pos.y-center.y:0,dist=Math.hypot(vx,vy),push=dist?Math.max(24,95*Math.exp(-dist/480)):0
 const x=pos.x+push*vx/(dist||1),y=pos.y+push*vy/(dist||1)+(vy>0&&Math.abs(vx)<255?Math.max(height*.65,height+232-vy):0)
 const timing={...spring,delay:Math.min(.18,dist/2200)};if(reduced){point.x.set(x);point.y.set(y);return []}
 return [animate(point.x,x,timing),animate(point.y,y,timing)]})
 return()=>controls.forEach(c=>c.stop())
 },[selected,height,base,points,reduced])
 function close(){if(expandedPhaseId){expand('');move(before.current)}set({selected:'',searchHit:undefined})}
 function toggle(i:number){const node=nodes[i];if(node.id===expandedPhaseId)return close()
 const origin={...readPoint(points[i]),timestamp:performance.now()};ripple(origin);expand(node.id);set({selected:'',searchHit:undefined});
 if(!g.demo)save({resume:{page:'Map',mapId:m.id,task:tasks(m,node).find(t=>!t.done)?.id}})
 if(!expandedPhaseId)before.current=api.getViewport()
 const h=Math.min(276,tasks(m,node).length*46+12),vp=api.getViewport(),zoom=Math.min(size.w/320,size.h/(h+228),Math.max(vp.zoom,.93))
 const pos=base[i],clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(n,max))
 const x=clamp(vp.x+pos.x*zoom,155*zoom,size.w-155*zoom)-pos.x*zoom
 const y=clamp(vp.y+pos.y*zoom,188*zoom,size.h-(h+70)*zoom)-pos.y*zoom
 move({x,y,zoom})}
 useEffect(()=>{function key(e:KeyboardEvent){if(e.key==='Escape'&&!useGame.getState().dialog)close()}window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[expandedPhaseId,move])
 const hit=searchHit?.mapId===m.id?searchHit:undefined
 const owner=hit?phaseOf(m,hit.id)?.id??hit.id:''
 const marks=new Set(searchMatches?.map(id=>phaseOf(m,id)?.id??id))
 useEffect(()=>{
  if(!hit||!size.w||!size.h)return
  const i=nodes.findIndex(n=>n.id===owner)
  if(i<0)return
  const phase=nodes[i],pos=base[i],show=phase.kind==='Phase'
  const h=show?Math.min(276,tasks(m,phase).length*46+12):0
  before.current=api.getViewport()
  expand(show?owner:'')
  const z=Math.min(1.18,size.w/327,size.h/(h+264))
  move({zoom:z,x:size.w/2-pos.x*z,y:size.h/2-(pos.y+h/2-40)*z},260)
  if(show){
   const timer=setTimeout(()=>{
    const el=Array.from(graph.current?.querySelectorAll<HTMLElement>('[data-quest]')??[]).find(v=>v.dataset.quest===hit.id)
    if(el&&el.parentElement)el.parentElement.scrollTop=Math.max(0,el.offsetTop-el.parentElement.offsetTop-55)
   },380)
   return()=>clearTimeout(timer)
  }
 },[hit?.key,size.w,size.h])
 const links=m.edges.map(e=>[nodes.findIndex(n=>n.id===e.source),nodes.findIndex(n=>n.id===e.target)]).filter(([a,b])=>a>=0&&b>=0)
 return <><RippleDotGrid origin={rippleOrigin} viewport={viewport} host={hostEl}/><section className="workspace">
 <div className="map-title"><small><Star/>{m.days+'-Day Questline'}<Star/></small><h1>{m.title}</h1><Switcher/><Options/></div>
 <div className="journey-flow" ref={setGraphRef}><ReactFlow nodes={[]} edges={[]} style={{background:'transparent'}} minZoom={m.imported?.015:.24} maxZoom={2} onMove={(_,vp)=>view(vp)} onPaneClick={close} zoomOnDoubleClick={false} proOptions={{hideAttribution:true}}>
 <ViewportPortal><svg width="1" height="1" className="links">{links.map(([a,b],i)=><Edge key={i} a={points[a]} b={points[b]} vertical={mobile}/>)}</svg>
 {nodes.map((node,i)=><motion.div className={'waypoint nopan nodrag'+(owner===node.id||marks.has(node.id)?' found-node':'')} key={node.id} style={{...points[i],zIndex:selected===i?30:2}}><PhaseNode node={node} index={i} expanded={selected===i} current={current===node.id} toggle={()=>toggle(i)}/></motion.div>)}
 {nodes.length>0&&players.map((p,i)=>{const group=players.filter(a=>a.spot===p.spot),seat=perch(group.length,group.indexOf(p),i===0),target=nodes[p.spot];const moving=jump?.who===p.name&&jump.to===target.id;const from=moving?points[nodes.findIndex(n=>n.id===jump.from)]:undefined
 return <Rider key={p.name+(moving?jump.key:'')} cat={p.cat} visit={p.code?()=>home?.visit(p.code!):undefined} point={points[p.spot]} from={from} {...seat} name={p.name} variant={i} days={p.idleDays} boss={target.kind==='Boss'}/>})}
 </ViewportPortal></ReactFlow></div>
 <div className="tools box"><button className="map-mobile" title={g.demo?'Squad':'Friends and shared quests'} onClick={()=>set({page:'Squad',selected:''})}><Users/></button><button className="map-mobile" title="Today’s quests" onClick={()=>set({page:'Quests',selected:''})}><SquareCheck/></button>{m.imported&&count>4&&<Choice aria-label="Go to phase" className="pdf-jump" value="" onChange={e=>{const i=Number(e.target.value);expand('');set({searchHit:undefined,selected:''});const z=Math.min(1.1,size.w/310,size.h/400);move({zoom:z,x:size.w/2-base[i].x*z,y:size.h/2-base[i].y*z},280)}}><option value="" disabled>Go to phase</option>{nodes.map((n,i)=><option key={n.id} value={i}>{i+1}. {n.title}</option>)}</Choice>}<button aria-label="Zoom out" onClick={()=>api.zoomOut({duration:200})}><Minus/></button><button aria-label="Zoom in" onClick={()=>api.zoomIn({duration:200})}><Plus/></button><button aria-label="Fit roadmap" onClick={()=>{expand('');set({searchHit:undefined});fit(300,true)}}><Maximize/></button><i/><button onClick={()=>set({page:'Studio',selected:''})}><PenTool/>Edit in Studio</button></div>
 </section></>
}
export function RoadmapCanvas(props: JourneyProps){const id=useGame(s=>active(s.game).id);return <ReactFlowProvider key={id}><Journey {...props}/></ReactFlowProvider>}
