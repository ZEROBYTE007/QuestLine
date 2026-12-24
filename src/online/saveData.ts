import type { Game } from '../types/game'
import { freshGame } from '../store/migration'
import { validateBackup } from '../productivity/Backup'

// Explicitly select progress fields. Browser identity, the active sharing source,
// private notebook, photos, proofs and running timer never travel with this save.
export function snapshot(g:Game) {
  if(g.demo)throw Error('DEMO')
  const {active,activeChallenge,resume,challenges,maps,activityDays,focusLog,stats,day,daily,lastDay,
    xp,lifetimeXp,streak,idleDays,sprint,seasonNumber,seasonPeak,seasonTasks,seasonBosses,seasonGold,
    seasonHistory,recapSeenThrough}=g
  const {goal,title,badges,catName,catStyle,coins,claimedDay,owned,goalDays,wallet,outfit}=g.profile
  return JSON.stringify({
    format:1,active,activeChallenge,resume,challenges,maps,activityDays,focusLog,stats,day,daily,lastDay,
    xp,lifetimeXp,streak,idleDays,sprint,seasonNumber,seasonPeak,seasonTasks,seasonBosses,seasonGold,
    seasonHistory,recapSeenThrough,dayStart:(g as Game & {dayStart?:unknown}).dayStart,
    profile:{goal,title,badges,catName,catStyle,coins,claimedDay,owned,goalDays,wallet,outfit},
  })
}

export function readSnapshot(raw:string,local:Game):Game {
  const data=JSON.parse(raw)
  if(local.demo || data?.format!==1 || !data.profile || !Array.isArray(data.maps) ||
    !data.maps.length || !Array.isArray(data.profile.badges) || !Array.isArray(data.profile.owned) ||
    !data.stats || !['Tech','Fitness','Creative','Academics'].every(k=>Number.isFinite(data.stats[k])) ||
    (data.resume && !['Map','Daily'].includes(data.resume.page)))throw Error('INVALID_SAVE')
  // Rebuild from the same allowlist even when a modified client sent extra fields.
  const progress=JSON.parse(snapshot(data))
  const empty=freshGame()
  const teams=Object.fromEntries(data.maps.map((m:Game['maps'][number])=>[m.id,empty.squad]))
  const checked=validateBackup(JSON.stringify({...empty,...progress,teams,
    profile:{...empty.profile,...progress.profile}}),false)
  const safe=JSON.parse(snapshot(checked))
  delete safe.format
  return {...local,...safe,activeChallenge:safe.activeChallenge,challenges:safe.challenges,
    dayStart:safe.dayStart,resume:safe.resume,activityDays:safe.activityDays,focusLog:safe.focusLog,
    teams,squad:empty.squad,profile:{...local.profile,...safe.profile,tourDone:true}}
}

export async function fingerprint(value:string){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
}
