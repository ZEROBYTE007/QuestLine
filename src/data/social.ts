import { createId } from '../lib/id'
export type Kind='Achievement'|'Suggestion'|'New roadmap'|'Proof'|'Update'
export type Post={groupCode?:string;mapId?:string;id:string;author:string;time:number;road:string;kind:Kind;text:string;title?:string;image?:string;xp?:number;count:number;squad:boolean}
export type Reaction={liked?:boolean;saved?:boolean;comments?:string[]}
export type MessageData={id:string;author:string;time:number;text:string;quote?:string;reaction?:string;reactions?:Record<string,string>;edited?:boolean;deleted?:boolean;quoteId?:string;card?:{title:string;type:string;postId?:string;proofKey?:string};pinned?:boolean}
export type Thread={id:string;title:string;group:boolean;unread:number;items:MessageData[]}

// A reply owns its text, but its quote belongs to the original message.
// Older saves used a deleted flag and stored a placeholder in both places.
export function cleanThread(thread: Thread, remove?: (message: MessageData) => boolean): Thread {
  const kept = thread.items.filter(message => !message.deleted && !remove?.(message))
  const ids = new Set(kept.map(message => message.id))
  const items = kept.map(message => {
    if (!message.quoteId || ids.has(message.quoteId)) return message
    const { quote, quoteId, ...reply } = message
    return reply
  })
  if (items.length === thread.items.length && items.every((item, i) => item === thread.items[i])) return thread
  return { ...thread, items, unread: Math.min(thread.unread, items.length) }
}

export function cleanChats(threads: Thread[], chatLog: Record<string, Thread[]> = {},
  remove?: (message: MessageData) => boolean) {
  const clean = (thread: Thread) => cleanThread(thread, remove)
  return {
    threads: threads.map(clean),
    chatLog: Object.fromEntries(Object.entries(chatLog).map(([code, saved]) => [code, saved.map(clean)])),
  }
}
export type Social={posts:Post[];interactions:Record<string,Reaction>;threads:Thread[];active:string;since:number;activity?:{name:string;title:string;time:number}}
export function seedSocial(legacy:Record<string,string[]>):Social{
 const since=Date.now(),ago=(m:number)=>since-m*60000,road='Full-Stack Backend Engineer'
 const posts:Post[]=[
 {id:'api',author:'Alex',time:ago(14),road,kind:'Achievement',text:'Cleared the final boss! My API is live, with health checks and automatic deployments on every merge.',title:'Deploy Live API',xp:500,count:18,squad:true},
 {id:'runner',author:'Chloe',time:ago(120),road:'0 to 5K Runner',kind:'New roadmap',text:'Starting my first 90-day running quest. Who’s joining me for the first kilometer?',title:'0 to 5K Runner',count:8,squad:false},
 {id:'tip',author:'Alex',time:ago(240),road,kind:'Suggestion',text:'Run EXPLAIN ANALYZE before adding an index, then compare the query plans. It’s a quick way to see which columns actually matter.',title:'Database indexing',count:11,squad:true},
 {id:'wake',author:'Sam',time:ago(1450),road,kind:'Achievement',text:'Back in action. Two quests down today!',title:'Two quests completed',xp:100,count:7,squad:true}]
 const threads=Object.entries(legacy).map(([id,strings])=>{
 const group=id==='Squad';const items:MessageData[]=strings.map((s,i)=>{const split=s.indexOf(': ');return {id:createId(),text:s.slice(split<0?0:split+2),author:split<0?id:s.slice(0,split),time:ago((strings.length-i)*15+(group?1440:0))}})
 if(group)items.push({id:'mine',author:'You',time:ago(65),text:'I can take a look after lunch.'},{id:'deploy',author:'Alex',time:ago(14),text:'It’s live!',card:{type:'Proof',title:'Deploy Live API',postId:'api'},pinned:true},{id:'congrats',reactions:{Alex:'❤️'},author:'Chloe',time:ago(8),text:'Nice work, Alex! How was the deploy?'})
 return {id,group,title:group?'Backend Clan Squad':id,items,unread:group?0:id==='Alex'?2:id==='Chloe'?1:0}})
 return {posts,threads,active:'Squad',since,interactions:{api:{comments:['Chloe: That first green build feels so good.']}}}
}
export function relative(time:number){const m=Math.max(0,Math.floor((Date.now()-time)/60000));return m<1?'now':m<60?`${m}m`:m<1440?`${Math.floor(m/60)}h`:`${Math.floor(m/1440)}d`}
export const clock=(time:number)=>new Date(time).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})
