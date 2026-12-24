import {useState} from 'react'
import {active,useGame} from '../../store/useGameStore'
import {CatAvatar} from '../cat/CatAvatar'
export function Copy({text,label}:{text:string;label:string}){const [status,S]=useState(label);return <><button className="black" onClick={async()=>{try{await navigator.clipboard.writeText(text);S('Copied')}catch{S('Select and copy below')}}}>{status}</button>{status==='Select and copy below'&&<textarea readOnly onFocus={e=>e.target.select()} value={text}/>}</>}
export function ShareInviteModal(){const {game}=useGame();const link=location.href.split(/[?#]/)[0]+'?race='+encodeURIComponent(active(game).title);return <><small>Questline · Season {game.seasonNumber}</small><CatAvatar mine days={game.idleDays} size={100}/><h1>Race With Friends</h1><h3>{active(game).title}</h3><p>Share a local challenge with a simulated squad. Progress stays on each device.</p><input readOnly aria-label="Invite link" value={link}/><Copy text={link} label="Copy invite link"/></>}
