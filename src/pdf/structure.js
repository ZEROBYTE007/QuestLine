// Structural cues only. Keep the source text when interpreting dates and lists.
export const bullet = /^(?:[•‣●○▪◦\uf0b7–—*+-]|\[[ xX]?\]|[a-z]\))\s*/u
export const heading = /^(?:week|day|lesson|chapter|part|section|unit|module|phase|semester|milestone|block|month|session|term|stage)\s+(?:\d+|[ivxlcdm]+|[a-z])\b/i
export const designated = /^(?:\d+(?:\.\d+)*[.)]?\s+)?(?:final\s+|capstone\s+|group\s+)?(?:project|assignment|capstone|boss challenge)(?:\s*[:#–—-]|\s+\d+\b|\s*$)/i
const dateLabel = /\b(?:due(?:\s+(?:date|by|on))?|deadline|submit by)\s*[:–-]?\s*/i
export function dateIn(text, column=false) {
  const match = text.match(dateLabel)
  if (!match&&!column) return
  const value = match ? text.slice(match.index+match[0].length) : text.trim()
  const iso=value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/)
  const named=value.match(/^(?:(\d{1,2})\s+([a-z]+)|([a-z]+)\s+(\d{1,2})),?\s+(\d{4})\b/i)
  let result
  if (iso) result=[iso[1],iso[2],iso[3]]
  if (named) {
    const name=(named[2]||named[3]).toLowerCase()
    const month='january february march april may june july august september october november december'.split(' ')
      .findIndex(m=>m===name||m.slice(0,3)===name)+1
    if(month) result=[named[5],String(month),named[1]||named[4]]
  }
  if(!result) return null
  const date=result.map(s=>s.padStart(2,'0')).join('-')
  return Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date?date:null
}

export function safeUrl(s) {
  if (typeof s!=='string'||!/^https?:\/\//i.test(s.trim()))return ''
  try { return new URL(s).href } catch {return ''}
}
export function attach(item,t,group,column=false) {
  const text=t.text
  const date=dateIn(text,column)
  if(date===null || date && item.deadline && date!==item.deadline)
    group.review ||= 'Check ambiguous or conflicting deadlines'
  else if(date) item.deadline=date
  const links=new Set([item.resource,...item.resources??[], t.url, ...t.urls??[],
    ...(text.match(/https?:\/\/[^\s<>]+/gi)??[]).map(s=>s.replace(/[.,;]+$/,''))].map(safeUrl).filter(Boolean))
  const [first,...rest]=links
  item.resource=first||''
  item.resources=rest
  if(t.source && t.source!==item.source) (item.fragments??=[]).push(t.source)
}

// Read columns top-to-bottom only when both start with section markers
// and the two blocks have a clear gutter. Tables are handled before this.
function readingOrder(p) {
  const columns=[[],[]], prefix=[], suffix=[]
  const mid=p.W/2
  const right=p.lines.find(t=>t.x>=mid&&heading.test(t.text))
  if(!right)return p.lines
  const left=p.lines.find(t=>t.x<mid&&heading.test(t.text))
  if(!left||Math.abs(left.y-right.y)>left.h*2)return p.lines
  for(const t of p.lines) {
    if(t.y<Math.min(left.y,right.y)) prefix.push(t)
    else if(t.y>p.H*.94) suffix.push(t)
    else if(t.x+t.w<right.x-t.h) columns[0].push(t)
    else if(t.x>=right.x-t.h*.5) columns[1].push(t)
    else return p.lines
  }
  return columns.every(c=>c.length>=2)?[...prefix,...columns.flat(),...suffix]:p.lines
}
const numbers=/^(\d+(?:\.\d+)*)(?:[.)])?\s+/
const label=/^(?:description|details|overview|notes?|resources?|reading|links?|url|proof|deliverable|deadline|due(?: date)?)\s*:/i
const loud=/^[A-Z][A-Z\s&/]{4,55}:?$/
export function outline(pages,d,mode,{src,task,phase}) {
  const lines=pages.flatMap(p=>(mode==='list'?p.lines:readingOrder(p)).map(t=>({...t,source:src(p,t)})))
  const first=lines[0]
  if(!first)return
  const size=lines.map(t=>t.h).sort((a,b)=>a-b)[Math.floor((lines.length-1)/2)]||1
  const listMode=mode==='list'
  if(!listMode && !heading.test(first.text) && !bullet.test(first.text) && lines.length>1 &&
    (first.h>size*1.25 || /^#\s/.test(first.text) || (heading.test(lines[1].text)&&first.h>=lines[1].h && !loud.test(first.text)))) {
    d.title=first.text.replace(/^#\s+/,'')
    d.notes.push(first.source)
    lines.shift()
  }
  const numbered=lines.filter(t=>/^\d+[.)]\s+/.test(t.text)).length
  const subheadings=lines.some(t=>bullet.test(t.text)||/^\d+\.\d+/.test(t.text))
  const marked=lines.some(t=>heading.test(t.text)||/^#{1,2}\s/.test(t.text)||loud.test(t.text))
  const explicit=lines.some(t=>heading.test(t.text))
  const numericSections=lines.some(t=>/^\d+\.\d+/.test(t.text))
  const mdPhase=lines.some(t=>/^##\s/.test(t.text))
  const headerSize=Math.max(0,...lines.filter(t=>heading.test(t.text)).map(t=>t.h))
  let cur,last,indent=0,prev,depth=0
  for (const t of lines) {
    const txt=t.text, list=bullet.test(txt), num=txt.match(numbers)
    const value=txt.replace(bullet,'').replace(/^#{1,5}\s+/,'').trim()||txt
    if(/^(?:page\s+)?\d+\s*(?:of|\/)\s*\d+$/i.test(txt)||(/^\d+$/.test(txt)&&t.source.y>.9)||
      (t.source.page!==first.source.page && txt===d.title&&t.source.y<.12)){
      d.notes.push(t.source)
      continue
    }
    const level=num?.[1].split('.').length??0
    const numberedHead=(numbered>=2||numericSections)&&!marked&&level===1&&subheadings
    const large=t.h>size*1.135&&!list&&txt.length<125
    const top=!listMode&&!list&&!label.test(txt)&&!designated.test(value)&&
      (heading.test(txt)||numberedHead||/^#{1,2}\s/.test(txt)||
       (large&&(!explicit||t.h>=headerSize)&&!/^###/.test(txt)&&level<2)||
       (!explicit&&(loud.test(txt)||txt.endsWith(':')&&txt.length<65&&!/^https?/i.test(txt))))
    if(top) {
      cur=phase(value,t.source)
      attach(cur,t,cur)
      d.phases.push(cur)
      last=null
      prev=t
      continue
    }
    if(!cur) {
      cur=phase(d.title,t.source)
      cur.review='No section heading found. Check the grouping.'
      d.phases.push(cur)
    }
    const gap=prev&&prev.source.page===t.source.page?t.y-prev.y:Infinity
    const detail=!listMode&&(!list||!!last)&&(label.test(value)||/^(?:https?:\/\/|due\b|deadline\b|submit by\b)/i.test(value))
    if(detail){
      const target=last||cur
      const field=/^notes?\s*:/i.test(value)?'notes':'prompt'
      target[field]=(target[field]?target[field]+'\n':'')+txt
      attach(target,t,cur)
    } else if(!listMode&&last&&!designated.test(value)&&(
      list&&mdPhase&&/^###\s/.test(last.source.text) || (list||num)&&t.x>indent+t.h*.85 || (level>depth&&depth>0) || /^####+\s/.test(txt) ||
      (/^subtopic\s*:/i.test(value)))){
      last.steps.push(value)
      attach(last,t,cur)
    } else if(!listMode&&last&&!list&&!num&&!designated.test(value)&&!large&&!/^#{3}/.test(txt)&&
      (t.x>indent+t.h*.85||t.h<prev.h*.9&&/[.!?]$/.test(txt)||/^[^.!?]{45,}[.!?]$/.test(txt))){
      last.prompt+=(last.prompt?'\n':'')+txt
      attach(last,t,cur)
      cur.review||='Check description and topic boundaries'
    } else if(!listMode&&last&&!list&&!num&&!large&&!designated.test(value)&&gap<t.h*1.48&&gap>0&&
      (prev.source.x+prev.source.w>.74||(/^[a-z]/.test(txt)&&!/[.!?]$/.test(prev.text)))){
      if(last.steps.length) last.steps[last.steps.length-1]+=' '+txt
      else if(last.prompt) last.prompt+=' '+txt
      else last.title+=' '+txt
      attach(last,t,cur)
      cur.review||='Check wrapped lines'
    } else {
      last=task(value,t.source)
      attach(last,t,cur)
      indent=t.x
      depth=level
      cur.quests.push(last)
      if(!list&&txt.length>160)cur.review||='Check paragraph breaks'
    }
    prev=t
  }
}

// An explicit arrow list is a graph, not a linear outline. Only coalesce
// repeated labels within the same arrow diagram, never across chapters.
export function arrowDiagram(p) {
  const arrow=/\s*(→|←|->|<-|=>|⟶|⇒)\s*/u
  const rows=p.lines.filter(t=>arrow.test(t.text)&&!/^https?:/i.test(t.text))
  if(!rows.length||rows.length<p.lines.length-1||p.lines.some(t=>heading.test(t.text)&&!arrow.test(t.text)))return
  const groups=[], links=[], ids=new Map()
  function ref(text,t,start) {
    if(!ids.has(text)) {
      ids.set(text,groups.length)
      groups.push({...t,text,x:t.x+t.w*start/t.text.length,w:t.w*text.length/t.text.length,children:[],
        review:'Check arrow labels and direction'})
    }
    return ids.get(text)
  }
  for(const t of rows) {
    const parts=t.text.split(arrow)
    if(parts.some(s=>!s.trim()))return
    let prev=ref(parts[0],t,0), offset=parts[0].length
    for(let i=2;i<parts.length;i+=2) {
      const start=t.text.indexOf(parts[i],offset)
      const next=ref(parts[i],t,start)
      const [a,b]=/←|<-/.test(parts[i-1])?[next,prev]:[prev,next]
      if(a!==b&&!links.some(v=>v[0]===a&&v[1]===b))links.push([a,b])
      prev=next
      offset=start+parts[i].length
    }
  }
  if(links.length)return {groups,links,remaining:p.lines.filter(t=>!rows.includes(t))}
}
