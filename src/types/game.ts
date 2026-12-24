import type {XYPosition,Edge} from '@xyflow/react'
import type { Progression } from '../store/season'
export type Kind='Phase'|'Quest'|'Boss'
export type Category='Tech'|'Fitness'|'Academics'|'Creative'
export interface SkillNode {
  /** Optional in V5.8. Kept parallel to steps at the local storage boundary only. */
  stepIds?: string[]
  notes?:string;resources?:string[];proofType?:'any'|'image'|'link'|'text';challenge?:boolean;optional?:boolean;level?:string;unscheduled?:boolean;stepDue?:Record<number,number>;source?:{page:number;text:string};resource?:string;id:string;kind:Kind;title:string;position:XYPosition;mobile?:XYPosition;xp:number;due:number;done:boolean;prompt:string;steps:string[];checked:boolean[]
}
export interface Roadmap {
  party?: {id:string; code:string; shape:string}
  /** Absent on V5.8 maps until the first adapter graph edit. */
  graphRevision?: number
  archivedAt?:number;vacant?:boolean;imported?:boolean;pdfName?:string;paused?:boolean;start?:string;reference?:string;id:string;title:string;category:Category;days:number;nodes:SkillNode[];edges:Edge[];current:string;level:string;hours:number
}
export interface CatState {idleDays:number}
export interface Member extends CatState{name:string;xp:number;spot:number}
export interface Squad {mode:string;code:string;muted:boolean;shared:boolean;name:string;members:Member[]}
export interface Proof {time?:number;road?:string;gain?:number;name:string;title:string;detail:string;image?:string;respect:number;hiddenFromFeed?:boolean}
export interface Season {xp:number;daily:number;day:number;streak:number;sprint:boolean}
export interface Game extends CatState,Season,Progression {
 race?:{code:string; source:string}
 resume?: {page:'Daily';challenge:string;backlog?:boolean} | {page:'Map';mapId:string;task?:string}
 activeChallenge?:string
 challenges?:import('../productivity/challenges').Challenge[]
 teams?:Record<string,Squad>
 focus?:import('../productivity/time').Session
 focusLog?:import('../productivity/time').SessionRecord[]
 version?:string;demo?:boolean;personal?:boolean
 activityDays?:import('../store/activity').ActivityDays
 profile: import('../store/profile').Profile
 requests:string[]; sent:string[]; invites:string[]; applied:string[]; allowInvites:boolean; hideCats:boolean; privacy:string; chatLog?:Record<string,import('../data/social').Thread[]>
 blocked:string[];friends:string[];social?:import('../data/social').Social;maps:Roadmap[];active:number;squad:Squad;proofs:Proof[];stats:Record<Category,number>;lastDay:number;messages:Record<string,string[]>}
export type Page='Map'|'Arena'|'Studio'|'Social'|'Profile'|'Squad'|'Quests'|'Daily'
