import {useHomeRace} from '../../online/Home'
import {inboxCount} from '../../store/profile'
import {Map, ListChecks, Trophy, PanelsTopLeft, MessagesSquare, UserRound} from 'lucide-react'
import {LayoutGroup,motion} from 'motion/react'
import {useGame} from '../../store/useGameStore'

const tabs = {Map,Daily:ListChecks,Arena:Trophy,Studio:PanelsTopLeft,Social:MessagesSquare,Profile:UserRound}
export function TopNav({mobile=false}:{mobile?:boolean}){
 const {page,set,game,dialog}=useGame()
 const home=useHomeRace()
 const unread=game.demo ? game.allowInvites && inboxCount(game) : (home?.requests??0)+(home?.unread??0)
 return <LayoutGroup id={mobile?'mobile':'desktop'}><nav className={mobile?'bottom':'top-nav'} aria-label="Primary">
 {(Object.keys(tabs) as Array<keyof typeof tabs>).map(name=>{
 const Icon=tabs[name]; const current=(dialog==='pdf'?'Studio':page)===name
 return <button key={name} title={{Map:'View your journey',Daily:'30-day challenges',Arena:'Leaderboard and ranks',Studio:'Edit your roadmap',Social:game.demo||home?.ready?'Feed and chat':'Invite friends and sign in',Profile:'Progress and settings'}[name]} aria-current={current?'page':undefined} onClick={()=>set({page:name,selected:'',...(name==='Profile' ? {profileTab:'Overview' as const} : {})})}>
 {current&&<motion.span className="nav-halo" layoutId="active-nav-glow" transition={{type:'spring',stiffness:380,damping:32}}/>}
 <Icon/>{name}{name===(game.demo?'Profile':'Social')&&!!unread&&<b aria-hidden="true" className="nav-count">{unread}</b>}</button>})}</nav></LayoutGroup>
}
