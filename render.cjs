const es=require('esbuild'),assert=require('node:assert/strict')
global.location={href:'http://localhost/'}
global.localStorage={getItem:()=>null,setItem:()=>{}}
const js=es.buildSync({stdin:{contents:`
import {renderToStaticMarkup} from 'react-dom/server'
import {useGame} from './src/store/useGameStore'
import {migrate} from './src/store/migration'
import {CatAvatar} from './src/components/cat/CatAvatar'
import {companions} from './src/data/companions'
import {ProfileView} from './src/components/profile/ProfileView'
import {ShareToChat} from './src/components/social/ShareToChat'
import {SocialView} from './src/components/social/SocialView'
import {Create,Hub,Arena,Side} from './src/V5'
import {team,person} from './src/world'
export function test(){
 useGame.getState().switchMode(true)
 const s=useGame.getState();Object.assign(useGame.getInitialState(),{game:s.game});const refresh=()=>Object.assign(useGame.getInitialState(),useGame.getState())
 const render=renderToStaticMarkup
 const legacy=structuredClone(s.game)
 delete legacy.profile.catStyle
 if(migrate(legacy).profile.catStyle!=='3D') throw Error('Missing default cat style for legacy profiles')
 for(const catStyle of ['2D','3D']){
   s.updateProfile({catStyle})
   refresh()
   if(migrate(useGame.getState().game).profile.catStyle!==catStyle) throw Error('Lost cat style '+catStyle)
   for(const [variant,coat] of companions.entries()){
     for(const pose of ['idle','resting','sleeping']){
       const avatar=render(<CatAvatar variant={variant} pose={pose}/>)
       if(!avatar.includes('data-coat="'+coat+'"') || !avatar.includes('data-state="'+pose+'"') ||
          !avatar.includes('class="companion-picture"') || avatar.includes('<canvas')!==(catStyle==='3D'))
         throw Error('Cat preview '+[catStyle,coat,pose].join(' '))
     }
   }
 }
 for(const profileTab of ['Overview','Friends','Inbox','Cat Studio']){
   s.set({page:'Profile',profileTab})
   refresh()
   const profile=render(<ProfileView/>)
   if(!profile.includes('Settings')||profile.includes('Weight'))throw Error('Profile '+profileTab)
   if(profileTab==='Overview' && (profile.match(/class="activity-cell"/g)||[]).length!==365)throw Error('Activity calendar')
   if(profileTab==='Cat Studio'){
     for(const coat of companions){
       if(!profile.includes('data-coat="'+coat+'"'))throw Error('Missing preview for '+coat)
     }
     if(!profile.includes('Pet Mochi') || !profile.includes('companion-picture') || profile.includes('Classic coats'))throw Error('Incorrect cat choices')
   }
 }
 for(const mode of ['Solo','Duo','Trio','Quad','Custom']){
 const t=team(mode,'Test',{members:mode==='Solo'?[]:[person('Chloe')]})
 s.save({squad:t});refresh()
 const picker=render(<ShareToChat post={s.game.social.posts[0]} close={()=>{}}/>)
 if(!picker.includes('Search people and groups') || !picker.includes('aria-label="Alex"') ||
    picker.includes('aria-pressed="true"') || !picker.includes('disabled=""')) throw Error('Share picker '+mode)
 const social=render(<SocialView/>)
 if(!social.includes('Write a message')||!social.includes('Share to Chat')||!social.includes('Friends'))throw Error('Social '+mode)
 for(const dialog of ['lobby','lobbyMenu','capacity','pick','byID','group','mode','options','invite','leave','join','friends','player','privacy','discover','report']){
 s.set({dialog,player:dialog==='player'?'Chloe':''})
 refresh();if(!render(<Hub/>).length)throw Error(dialog)
 }
 s.set({page:'Studio',dialog:''});refresh()
 if(!render(<Side/>).includes('Play mode')) throw Error('Studio '+mode)
 s.set({page:'Map'});refresh()
 if(!render(<Side/>).includes('Open full race')) throw Error('Comparison '+mode)
 render(<Create/>);render(<Arena/>)
 }
 console.log('Rendered Social, Arena, sidebar and dialogs in five modes')
}`,loader:'tsx',resolveDir:process.cwd()},bundle:true,jsx:'automatic',format:'cjs',platform:'node',write:false,define:{'process.env.NODE_ENV':'"production"'}}).outputFiles[0].text
const mod={}
const source=js.replaceAll('window.setInterval(', '(()=>0)(')
new Function('module','require',source)(mod,require)
mod.exports.test()
process.exit(0)

