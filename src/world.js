import { createId } from './lib/id'
import {rivals,build,node} from './data/mockData'
import {tasks,phaseOf} from './components/map/tasks'
export const modes={Solo:1,Duo:2,Trio:3,Quad:4,Custom:20}
export const uid=()=>createId()
export const person=name=>({name,xp:rivals.find(r=>r.name===name)?.xp??({Alex:1020,Sam:440,Chloe:720}[name]??760),spot:0,idleDays:name==='Sam'?22:1})
export const team=(mode='Solo',name='',extra={})=>({mode,name:name.trim()||('My '+mode),members:[],owner:'You',limit:modes[mode],code:'QL-'+uid().slice(0,8).toUpperCase(),access:'Invite only',shared:true,locked:false,pending:[],muted:false,editors:[],...extra})
export const directory=[
 ['API Guild','Tech','Backend','QL-API','Quad','Alex','Chloe'],
 ['Morning Miles','Fitness','Running','QL-RUN','Trio','Sam'],
 ['Campus Coders','Tech','University','QL-SRM','Custom','Kenji20','Rin20','Haru20'],
 ['Study Partner','Academics','Study','QL-DUO','Duo','Yuki20'],
 ['Sketch Club','Creative','Drawing','QL-ART','Quad','Mei21','Mika20']
].map(([name,category,topic,code,mode,...names],i)=>({...team(mode,name,{code,access:i===2?'Approval':'Public',owner:names[0],members:names.map(person),shared:i===0}),category,topic,level:['Intermediate','Beginner','Intermediate','Beginner','Advanced'][i],hours:[5,3,6,4,7][i],region:['India','Global','SRM','Global','India'][i],language:['English','English','English','Telugu','English'][i]}))
export function start(g){
 if(g.personal&&!g.teams){
 const solo=team()
 g={...g,squad:solo,teams:{[g.maps[g.active].id]:solo}}
 }
 if(!g.teams){
 const t=team('Quad',g.squad.name,{...g.squad,code:'QL-CLAN'})
 g={...g,squad:t,teams:{[g.maps[g.active].id]:t},friends:['Alex','Chloe','Sam'],requests:['Haru20'],sent:[],blocked:[],reports:[],invites:['QL-RUN'],applied:[],templates:[],log:[],privacy:'Friends',hideCats:false,allowInvites:true}
 }
 for(const [id,a] of Object.entries(g.teams)){
 if(a.mode==='Squad'){
 const large=a.members.length+a.pending.length+1>4
 g.teams[id]={...a,mode:large?'Custom':'Quad',limit:large?Math.max(5,a.members.length+a.pending.length+1):4}
 }
}
return sync(null,g)
}
export function sync(old,g){
 let id=g.maps[g.active].id,changed=!old||id!==old.maps[old.active].id
 const t=changed?g.teams[id]??team():g.squad
 if(!changed&&old.squad===t&&old.social===g.social&&old.blocked===g.blocked)return g
 const s=g.social, prev=old?.squad,group=t.mode!=='Solo'
 const same=prev?.code===t.code
 const groups=s.threads.filter(x=>x.group),dms=s.threads.filter(x=>!x.group)
 const stash={...g.chatLog}
 if(prev&&!same&&prev.mode!=='Solo'){if(changed&&Object.values(g.teams).some(s=>s.code===prev.code))stash[prev.code]=groups;else delete stash[prev.code]}
 const saved=same||(!old&&group)?groups:stash[t.code]??[]
 // Keep one authoritative copy of the active group, including edits and deletions.
 delete stash[t.code]
 const threads=group?[{items:[],unread:0,...saved.find(x=>x.id==='Squad'),id:'Squad',group:true,title:t.name},...saved.filter(x=>x.id!=='Squad'),...dms]:dms
 for(const f of t.members)if(!threads.some(x=>x.id===f.name))threads.push({id:f.name,title:f.name,group:false,unread:0,items:[]})
 if(!threads.some(x=>!g.blocked.includes(x.id)))threads.push({id:'Notes',title:'Personal notes',items:[],group:false,unread:0})
 const active=(same||!old)&&threads.some(x=>x.id===s.active&&!g.blocked.includes(x.id))?s.active:threads.find(x=>!g.blocked.includes(x.id)).id
 return {...g,squad:t,teams:{...g.teams,[id]:t},chatLog:stash,social:{...s,threads,active,activity:same?s.activity:undefined}}
}
export function nearby(g){
 let m=g.maps[g.active]
 return rivals.filter(x=>!g.blocked.includes(x.name)&&x.category===m.category).sort((a,b)=>Math.abs(g.xp-a.xp)-Math.abs(g.xp-b.xp)).slice(0,10).map((x,i)=>({...x,spot:i%Math.max(1,m.nodes.filter(v=>v.kind==='Phase').length),idleDays:i}))
}
export function cats(g){
 if(g.personal||g.demo===false)return []
 return g.hideCats||!g.squad.shared?[]:(g.squad.mode==='Solo'?g.rivalCats?nearby(g):[]:g.squad.members).filter(f=>!g.blocked.includes(f.name)).slice(0,4)
}
export const canEdit=g=>!g.squad.shared||g.squad.owner==='You'||!!g.squad.editors?.includes('You')
export function score(g,f){
 const m=g.maps[g.active]
 const list=m.nodes.filter(n=>n.kind==='Phase').flatMap(p=>tasks(m,p)).concat(m.nodes.filter(n=>n.kind==='Boss'||n.kind==='Quest'&&!phaseOf(m,n.id)))
 const progress=f?Math.min(100,Math.round(f.xp%1200/12)):100*list.filter(t=>t.done).length/Math.max(1,list.length)
 const consistency=f?Math.max(0,7-f.idleDays):Math.min(7,g.streak)
 return Math.round(.7*progress+30*consistency/7)
}
export function blueprint(m){
 return {format:'Questline-5',imported:m.imported,pdfName:m.pdfName,title:m.title,days:m.days,hours:m.hours,level:m.level,category:m.category,reference:m.reference,nodes:m.nodes.map(({id,kind,title,steps,prompt,xp,due,stepDue,position,mobile,resource,resources,notes,proofType,unscheduled,optional,challenge,level,source})=>({id,kind,title,steps,prompt,xp,due,stepDue,position,mobile,resource,resources,notes,proofType,unscheduled,optional,challenge,level,source})),edges:m.edges.map(({source,target,sourceHandle,targetHandle})=>({source,target,sourceHandle,targetHandle}))}
}
const clean=(x,n=90)=>typeof x==='string'?x.trim().slice(0,n):''
const num=(x,min,max,d)=>Number.isFinite(x)?Math.min(max,Math.max(min,Math.round(x))):d
export function link(s){try{let u=new URL(s);if(['http:','https:'].includes(u.protocol))return u.href}catch{}return ''}
export function parse(raw, {fromPdf = false} = {}){
 const input=raw.trim()
 if(!input||input.length>500000)throw Error('Enter an outline or a blueprint up to 500 KB.')
 let data={title:'Imported journey',nodes:[],edges:[]}
 if(input.startsWith('{') || input.startsWith('[')){
   try { data=JSON.parse(input) }
   catch { throw Error("This file isn't a valid Questline blueprint. Check the JSON or export it again.") }
   if(fromPdf && !(data.format==='Questline-5' && data.imported===true && clean(data.pdfName,300))){
     throw Error('Choose a PDF roadmap exported from Questline.')
   }
   data.imported=fromPdf
 }
 else{
 let last,phase
 function add(title,kind){
 const a=node(kind,title,78+180*(data.nodes.filter(n=>n.kind!=='Quest').length-(kind==='Quest'?1:0)),kind==='Quest'?330+100*data.edges.filter(e=>e.source===phase?.id).length:145,0,kind==='Boss'?500:50)
 if(kind==='Quest'&&!phase)throw Error('Start with a phase heading.')
 const from=kind==='Quest'?phase:last
 if(from)data.edges.push({source:from.id,target:a.id})
 if(kind!=='Quest')last=a
 if(kind==='Phase'){phase=a;a.steps=[]}
 data.nodes.push(a)
 }
 const lines=input.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)
 const csv=/^"?phase"?,/i.test(lines[0])
 if(lines.length>300)throw Error('Use at most 300 lines.')
 for(const line of lines.slice(csv?1:0)){
 if(csv){
 let [p,q,r]=line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(x=>x.trim().replace(/^"|"$/g,'').replaceAll('""','"'))
 if(!p||!q)throw Error('CSV needs Phase,Quest,Resource columns.')
 if(p!==phase?.title)add(p,'Phase')
 add(q,'Quest');data.nodes.at(-1).resource=link(r)
 }else if(/^# /.test(line)&&lines.some(l=>/^## /.test(l)))data.title=line.slice(2)
 else if(/^boss:/i.test(line))add(line.slice(5).trim(),'Boss')
 else if(/^[-*+] /.test(line)){if(!phase)add('Getting started','Phase');add(line.replace(/^[-*+] (\[[ xX]\] )?/,''),'Quest')}
 else add(line.replace(/^#+\s*/,''),'Phase')
 }
 for(const n of data.nodes)if(n.kind==='Phase'&&!data.edges.some(e=>e.source===n.id&&data.nodes.some(q=>q.id===e.target&&q.kind==='Quest')))n.steps=['Review '+n.title,'Practice','Verify your result']
 }
 if(!Array.isArray(data.nodes)||data.nodes.length>300||!data.nodes.some(n=>n?.kind==='Phase')||!Array.isArray(data.edges)||data.edges.length>900)throw Error('Include at least one phase and at most 300 nodes.')
 if(data.title?.length>(data.imported?2000:90))throw Error('Shorten the roadmap title or restore it as a PDF blueprint.')
 if(data.nodes.some(node=>node && (node.title?.length>(data.imported?2000:90) ||
   node.prompt?.length>(data.imported?8000:1600) || node.notes?.length>8000 || node.steps?.length>(data.imported?5500:80) ||
   (Array.isArray(node.steps)&&node.steps.some(step=>step?.length>(data.imported?2000:180)))))){
   throw Error(data.imported?'A PDF task exceeds the supported title or checklist length.':'A task exceeds the blueprint limits of 90 title characters or 80 steps. For a PDF export, choose Restore PDF blueprint.')
 }
 const m=build(clean(data.title,data.imported?2000:90)||'My journey'),ids=new Map()
 m.nodes=data.nodes.map((v,i)=>{
 if(!v||!['Quest','Phase','Boss'].includes(v.kind)||!clean(v.title)||!clean(v.id)||ids.has(v.id))throw Error('Check node titles, types and unique IDs.')
 const n=node(v.kind,clean(v.title,data.imported?2000:90),num(v.position?.x,-100000,100000,i*175),num(v.position?.y,-100000,100000,145),num(v.due,-1000000,3000000,0),num(v.xp,0,500,50))
 ids.set(v.id,n.id)
 if(v.steps!=null && (!Array.isArray(v.steps) || v.steps.some(step=>typeof step!=='string')))throw Error('Checklist steps must be a list of text items.')
 if(Array.isArray(v.steps))n.steps=v.steps.slice(0,data.imported?5500:80).map(t=>clean(t,data.imported?2000:180)).filter(Boolean)
 if(n.kind==='Phase'&&v.stepDue){
   const dates={}
   n.steps.forEach((_,i)=>{if(Number.isFinite(v.stepDue[i]))dates[i]=num(v.stepDue[i],-1000000,3000000,0)})
   if(Object.keys(dates).length)n.stepDue=dates
 }
 return {...n,checked:n.steps.map(()=>false),prompt:typeof v.prompt==='string'?clean(v.prompt,data.imported?8000:1600):n.prompt,
   notes:clean(v.notes,8000),proofType:['text','image','link','any'].includes(v.proofType)?v.proofType:undefined,
   mobile:Number.isFinite(v.mobile?.x)&&Number.isFinite(v.mobile?.y)?{x:num(v.mobile.x,-100000,100000,0),y:num(v.mobile.y,-100000,100000,0)}:undefined,
   resource:link(v.resource),resources:Array.isArray(v.resources)?v.resources.map(link).filter(Boolean):[],unscheduled:!!v.unscheduled,optional:!!v.optional,challenge:v.kind==='Quest'&&!!v.challenge,level:clean(v.level),source:v.source&&Number.isInteger(v.source.page)?{page:v.source.page,text:clean(v.source.text,2000)}:undefined}
 })
 m.edges=data.edges.map(e=>{if(!e||!ids.has(e.source)||!ids.has(e.target)||e.source===e.target)throw Error('Invalid connection.');return {id:uid(),source:ids.get(e.source),target:ids.get(e.target),sourceHandle:e.sourceHandle==="branch"?"branch":undefined,targetHandle:e.targetHandle==="leaf"?"leaf":undefined}})
 m.current=m.nodes.find(n=>n.kind==='Phase').id
 return {...m,imported:!!data.imported,pdfName:clean(data.pdfName,300),reference:link(data.reference),category:['Tech','Fitness','Creative','Academics'].includes(data.category)?data.category:'Tech',level:clean(data.level)||'Beginner',days:num(data.days,1,365,90),hours:num(data.hours,1,30,5)}
}
