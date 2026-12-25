import type { Kind, MessageData } from '../data/social'

export type ChatRoom = {
  id:string; title:string; members:string[]; unread:number; last:string|null
  time:string|null; read:string|null; typing:string|null
}
type Entry = {id:string;author:string;body:string;created:string}
export type SocialData = {
  posts: (Entry & {kind:Kind;title:string;image:boolean;outline:unknown})[]
  comments: (Entry & {post:string})[]
  messages: (Entry & {room:string;quoted?:string;changed?:string;milestone?:string;card?:MessageData['card']})[]
  marks: {author:string;item:string;kind:'save'|'like'|'pin'|'emoji';value:string}[]
}
export type SocialViewState = {room:string; posts:number; messages:number; focus:string}
export const initialSocial:SocialViewState={room:'',posts:20,messages:50,focus:''}
export type SocialUpdate = {rooms?:ChatRoom[]; social?:SocialData; version?:string}
export const directRoom=(a:string,b:string)=>[a,b].sort().join('-')
