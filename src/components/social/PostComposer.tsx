import {useLive} from './live'
import { createId } from '../../lib/id'
import {useRef,useState} from 'react'
import {ImagePlus,Signpost,Trophy,X} from 'lucide-react'
import {active,useGame} from '../../store/useGameStore'
import type {Kind,Post} from '../../data/social'
import {Avatar} from './FriendsActivityPanel'
export function PostComposer({publish}:{publish:(post:Post)=>void|Promise<boolean>}){
 const live=useLive()
 const [kind,choose]=useState<Kind>(),[text,write]=useState(''),[image,photo]=useState(''),[busy,loading]=useState(false)
 const file=useRef<HTMLInputElement>(null),{game,notify}=useGame(),road=active(game).title
 async function resize(f:File){loading(true);try{if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>12000000)throw Error();const bmp=await createImageBitmap(f);const canvas=document.createElement('canvas'),scale=Math.min(1,900/Math.max(bmp.width,bmp.height));canvas.width=Math.max(1,bmp.width*scale);canvas.height=Math.max(1,bmp.height*scale);canvas.getContext('2d')!.drawImage(bmp,0,0,canvas.width,canvas.height);let jpeg=canvas.toDataURL('image/jpeg',.76)
 if(live){
   while(jpeg.length>98304&&Math.max(canvas.width,canvas.height)>220){
     canvas.width=Math.max(1,Math.floor(canvas.width*.8))
     canvas.height=Math.max(1,Math.floor(canvas.height*.8))
     canvas.getContext('2d')!.drawImage(bmp,0,0,canvas.width,canvas.height)
     jpeg=canvas.toDataURL('image/jpeg',.7)
   }
 }
 bmp.close()
 if(live&&jpeg.length>98304){notify('Choose a smaller photo.');return}
 photo(jpeg)}catch{notify('Choose a JPG, PNG or WebP image under 12 MB.')}finally{loading(false)}}
 function reset(){choose(undefined);write('');photo('')}
 const placeholder=live?'Share an update with friends…':'Share a milestone, roadmap tip, or suggestion with your squad…'
 return <section className="sheet composer"><div className="row"><Avatar name="You"/>{kind?<textarea disabled={busy} aria-label="Post text" autoFocus placeholder={placeholder} maxLength={2000} value={text} onChange={e=>write(e.target.value)}/>:<button className="start-post" onClick={()=>choose('Update')}><span>{placeholder}</span></button>}</div>
 <input ref={file} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f){choose('Proof');void resize(f)}e.target.value=''}}/>
 {image&&<div className="row"><img src={image} className="max-h-32" alt="Proof preview"/><button aria-label="Remove proof" onClick={()=>{photo('');choose('Update')}}><X/></button></div>}
 <div className="row post-actions">{([['Proof','Proof Photo',ImagePlus],['Suggestion','Roadmap Suggestion',Signpost],['Achievement','Achievement Tag',Trophy]] as const).map(([key,label,Icon])=><button key={key} disabled={busy} aria-pressed={kind===key} onClick={()=>{choose(kind===key&&key!=='Proof'?'Update':key);if(key==='Proof')file.current?.click()}}><Icon/>{label}</button>)}</div>
 {live&&!active(game).vacant&&<button className="live-outline" aria-pressed={kind==='New roadmap'} disabled={busy}
 onClick={()=>{choose(kind==='New roadmap'?'Update':'New roadmap');photo('')}}><Signpost size={14}/>Share roadmap outline</button>}
 {live&&kind&&<small className="audience">Friends only{kind==='New roadmap'?' · '+road+' · Phase and task names only':kind==='Suggestion'?' · '+road:kind==='Achievement'?' · '+(active(game).nodes.find(n=>n.id===active(game).current)?.title??'Achievement'):''}{image?' · Includes this photo':''}</small>}
 {kind&&<div className="row"><button disabled={busy} onClick={reset}>Cancel</button><button className="black" disabled={busy||(!text.trim()&&!image&&kind!=='New roadmap')||kind==='Proof'&&!image} onClick={async()=>{loading(true);const sent=await publish({id:createId(),author:'You',time:Date.now(),road,kind,text:text.trim(),image,title:kind==='Achievement'?active(game).nodes.find(n=>n.id===active(game).current)?.title:kind==='Suggestion'||kind==='New roadmap'?road:undefined,count:0,squad:true});loading(false);if(sent!==false)reset()}}>Post</button></div>}</section>
}
