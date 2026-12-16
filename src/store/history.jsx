import {tasks} from '../components/map/tasks'
import {canEdit} from '../world'
import * as K from 'react'
import * as x from 'react/jsx-runtime'
import {Undo2,Redo2} from 'lucide-react'
import {useGame as mt,active as yi} from './useGameStore'
const questIcon=name=>name==='Undo'?<Undo2/>:<Redo2/>
const studioMemory=new WeakMap()
function studioStack(map){return studioMemory.get(map)||{past:[],future:[]}}
function studioRemember(g,next,title,group=""){
 const a=yi(g),b=yi(next)
 if(a.id!==b.id||a===b)return
 const {past}=studioStack(a),last=past.at(-1),now=performance.now()
 const merge=group&&last?.group===group&&(group.startsWith("drag:")||now-last.at<900)
 const record={before:merge?last.before:a,after:b,title,group,at:now,
  spots:g.squad.members.map((v,i)=>[v.spot,next.squad.members[i].spot])}
 studioMemory.delete(a);studioMemory.set(b,{past:[...(merge?past.slice(0,-1):past).slice(-49),record],future:[]})
}
function studioChange(patch,group){
 const s=mt.getState(),g=s.game,a=yi(g),b={...a,...patch}
 if(patch.edges===a.edges&&!patch.nodes)return
 if(patch.edges||group?.endsWith(":optional")) refreshPhases(b)
 const game={...g,maps:g.maps.map((v,i)=>i===g.active?b:v)}
 if(s.page==="Studio"){
   const title=b.nodes.length>a.nodes.length?"add node":patch.edges&&patch.nodes?"move quest":patch.edges?"connect nodes":patch.nodes&&!group?"arrange nodes":group?.startsWith("drag:")?"move node":"edit node"
   studioRemember(g,game,title,group)
 }
 s.set({game})
}
// Reorder play and outline entries independently of the hand-positioned canvas.
export function reorderStudio(id,otherId){
 const s=mt.getState(),g=s.game,m=yi(g)
 if(!canEdit(g)||s.page!=='Studio'||id===otherId)return
 const nodes=m.nodes.slice(),a=nodes.findIndex(n=>n.id===id),b=nodes.findIndex(n=>n.id===otherId)
 if(a<0||b<0||(nodes[a].kind==='Quest')!==(nodes[b].kind==='Quest'))return
 const milestones=list=>list.filter(n=>n.kind!=='Quest')
 const before=milestones(nodes)
 const moving=nodes[a]
 nodes[a]=nodes[b]
 nodes[b]=moving
 const after=milestones(nodes),updated={...m,nodes}
 refreshPhases(updated)
 const members=g.squad.members.map(v=>{
   const spot=after.indexOf(before[v.spot])
   return spot<0?v:{...v,spot}
 })
 const game={...g,maps:g.maps.map(t=>t===m?updated:t),squad:{...g.squad,members}}
 studioRemember(g,game,'change play order')
 s.set({game})
}
function studioPatch(id,data){
 const s=mt.getState(),map=yi(s.game),field=Object.keys(data)[0],node=map.nodes.find(v=>v.id===id)
 if(!node||Object.keys(data).every(k=>JSON.stringify(node[k])===JSON.stringify(data[k])))return
 const kind=field==="position"||field==="mobile"?"drag":"field"
 studioChange({nodes:map.nodes.map(v=>v.id===id?{...v,...data}:v)},kind+":"+id+":"+field)
}
function studioEnd(){
 const last=studioStack(yi(mt.getState().game)).past.at(-1)
 if(last)last.group=""
}
function studioStep(redo){
 const s=mt.getState(),g=s.game,map=yi(g),{past,future}=studioStack(map)
 const op=(redo?future:past).at(-1)
 if(!canEdit(g)||!op||s.page!=="Studio"||s.dialog||s.qRequest)return
 const target=redo?op.after:op.before
 const members=g.squad.members.map((v,i)=>{
  const pair=op.spots[i]
  if(pair&&v.spot===pair[redo?0:1])return {...v,spot:pair[redo?1:0]}
  const newSpot=target.nodes.filter(n=>n.kind!=='Quest').findIndex(n=>n.id===map.nodes.filter(t=>t.kind!=='Quest')[v.spot]?.id)
  return {...v,spot:newSpot<0?0:newSpot}
 })
 op.group=""
 studioMemory.delete(map);studioMemory.set(target,redo?{past:[...past,op],future:future.slice(0,-1)}:{past:past.slice(0,-1),future:[...future,op]})
 if(!redo&&past.length>1)past.at(-2).group=""
 s.set({game:{...g,maps:g.maps.map((v,i)=>i===g.active?target:v),squad:{...g.squad,members}},selected:target.nodes.some(n=>n.id===s.selected)?s.selected:"",searchHit:undefined,jump:undefined,toast:""})
}
function StudioHistory(){
 const {game}=mt(),{past,future}=studioStack(yi(game))
 K.useEffect(()=>{
   function key(e){
    if(!(e.ctrlKey||e.metaKey)||e.altKey||e.target.closest?.("input,textarea,select,[contenteditable]")||e.defaultPrevented)return
    const k=e.key.toLowerCase()
    if(k!=="z"&&k!=="y")return
    e.preventDefault();studioStep(k==="y"||e.shiftKey)
   }
   window.addEventListener("keydown",key)
   return ()=>window.removeEventListener("keydown",key)
 },[])
 return x.jsxs(x.Fragment,{children:[...[false,true].map(redo=>{
  const op=(redo?future:past).at(-1),name=redo?"Redo":"Undo"
  return x.jsx("button",{className:"studio-history",title:name+(op?" "+op.title:"")+(redo?" (Ctrl+Shift+Z)":" (Ctrl+Z)"),"aria-label":name,disabled:!op,onClick:()=>studioStep(redo),children:questIcon(name)},name)
 }),x.jsx("i",{})]})
}


// A new required child reopens a finished phase without changing any credits.
function refreshPhases(map){
 map.nodes=map.nodes.map(p=>{
  if(p.kind!=="Phase")return p
  const list=tasks(map,p),done=list.some(t=>t.done)&&list.every(t=>t.done||t.optional)
  return done===p.done?p:{...p,done}
 })
}
function qRemove(g,id){
 const m=yi(g),idx=m.nodes.findIndex(v=>v.id===id)
 if(idx<0||(m.nodes.length<2||m.nodes[idx].kind==="Phase"&&m.nodes.filter(v=>v.kind==="Phase").length===1))return g
 const nodes=m.nodes.filter(v=>v.id!==id)
 const back=m.edges.find(v=>v.target===id&&v.source!==id)?.source??nodes[Math.max(0,idx-1)].id
 const chapter=m.nodes.filter(v=>v.kind!=="Quest").findIndex(v=>v.id===id)
 const edited={...m,nodes:nodes.map(v=>v.award?.from===id?{...v,award:{...v.award,from:back}}:v),
 current:m.current===id?back:m.current,edges:m.edges.filter(v=>v.source!==id&&v.target!==id)}
 return {...g,maps:g.maps.map((v,i)=>i===g.active?edited:v),squad:{...g.squad,members:g.squad.members.map(v=>({...v,spot:chapter<0?v.spot:v.spot===chapter?Math.max(0,chapter-1):v.spot>chapter?v.spot-1:v.spot}))}}
}
function qAsk(kind,id){
 const s=mt.getState()
 if(s.page!=="Studio")return
 s.set({qRequest:{kind,id,map:yi(s.game).id}})
}
function qConfirm({request}){
 const s=mt(),m=yi(s.game),ref=K.useRef(null)
 K.useEffect(()=>{ref.current?.showModal()},[])
 const close=()=>s.set({qRequest:null}),del=request.kind==="node"
 const edge=m.edges.find(v=>v.id===request.id),node=m.nodes.find(v=>v.id===request.id)
 const label=id=>m.nodes.find(v=>v.id===id)?.title||"Untitled"
 const count=m.edges.filter(v=>v.source===request.id||v.target===request.id).length
 if(m.id!==request.map||!(del?node:edge))return null
 function apply(){
  if(del&&m.nodes.length<2)return close()
  const game=del?qRemove(s.game,node.id):{...s.game,maps:s.game.maps.map((v,i)=>i===s.game.active?{...v,edges:v.edges.filter(k=>k.id!==edge.id)}:v)}
  if(game!==s.game)refreshPhases(yi(game))
  studioRemember(s.game,game,del?"delete node":"disconnect nodes");s.set({game,qRequest:null,selected:del?"":s.selected,jump:undefined})
  s.notify(del?"Node deleted":"Connection removed")
 }
 return x.jsx("dialog",{ref,onCancel:close,"aria-labelledby":"q-heading",className:"q-confirm",onClick:e=>{if(e.target===ref.current)close()},children:x.jsxs("article",{children:[
 x.jsx("small",{children:"Studio"}),x.jsx("h2",{id:"q-heading",children:del?"Delete node?":"Disconnect nodes?"}),
 x.jsx("strong",{children:del?label(node.id):label(edge.source)+" → "+label(edge.target)}),
 x.jsx("p",{children:del?"This removes the node and "+count+" connection"+(count===1?"":"s")+". Other nodes and earned XP stay in place.":"Both nodes and your progress will stay on the map."}),
 x.jsxs("div",{className:"row",children:[x.jsx("button",{className:"outline-btn",onClick:close,children:"Cancel"}),x.jsx("button",{className:"black",onClick:apply,children:del?"Delete node":"Disconnect"})]})
 ]})})
}
function qEdit({node,map}){
 const lines=map.edges.filter(v=>v.target===node.id||v.source===node.id)
 return x.jsxs("div",{className:"q-edit",children:[
 lines.length>0&&x.jsx("small",{children:"Connections"}),
 ...lines.map(line=>{const out=line.source===node.id,other=map.nodes.find(v=>v.id===(out?line.target:line.source))
 return x.jsxs("div",{className:"q-link",children:[x.jsx("span",{children:(out?"To ":"From ")+(other?.title||"Untitled")}),x.jsx("button",{onClick:()=>qAsk("edge",line.id),children:"Disconnect"})]},line.id)}),
 x.jsx("button",{className:"outline-btn",disabled:map.nodes.length<2||node.kind==="Phase"&&map.nodes.filter(v=>v.kind==="Phase").length===1,onClick:()=>qAsk("node",node.id),children:"Delete node"}),
 (map.nodes.length===1||node.kind==="Phase"&&map.nodes.filter(v=>v.kind==="Phase").length===1)&&x.jsx("p",{children:"Keep at least one phase on the map."})]})
}

export {studioStep,qRemove,studioRemember,studioChange,studioPatch,studioEnd,StudioHistory,qAsk,qConfirm as ConfirmEdit,qEdit as EditActions}