import { Crown, Download, FileUp, GitFork, Layers, PanelLeft, PanelRight, SquareCheck, Users, Workflow } from 'lucide-react'
import { StudioHistory } from '../../store/history'
import { active, useGame } from '../../store/useGameStore'
import { canEdit } from '../../world'
import { download, Options } from '../../V5'
import { Switcher } from '../../productivity/Maps'
import { createNode, arrangeMap } from './layout'
import type { Kind } from '../../types/game'
import { createId } from '../../lib/id'

type Props = {
  left:boolean
  right:boolean
  toggleLeft:()=>void
  toggleRight:()=>void
  focus:(id:string)=>void
  fit:()=>void
}
export function CreativeToolbar({left,right,toggleLeft,toggleRight,focus,fit}:Props) {
  const {game,save,set,map,selected,notify}=useGame()
  const m=active(game), edit=canEdit(game)
  function add(kind:Kind) {
    if (m.nodes.length>=300) return notify('This roadmap has reached 300 nodes.')
    const {n,nodes,edges}=createNode(m,kind,selected)
    map({nodes,edges})
    focus(n.id)
    if (edges.length===m.edges.length) notify('New node is disconnected. Select it to add a connection.')
  }
  function fork(){
    const copy = structuredClone(m)
    copy.id=createId()
    copy.title+=' · Remix'
    copy.nodes=copy.nodes.map(v=>({...v,award:v.done?{xp:0,checks:[]}:undefined,
      parts:Object.fromEntries(v.steps.map((_,i)=>[v.id+':'+i,{xp:0}]))}))
    save({maps:[...game.maps,copy],active:game.maps.length})
    set({selected:'',searchHit:undefined})
    notify('Editable copy saved')
  }
  return <div className="studio-bar" role="toolbar" aria-label="Studio tools">
    <div className="studio-file">
      <button title="Toggle outline" aria-label="Toggle outline" aria-expanded={left} onClick={toggleLeft}><PanelLeft/></button>
      <Switcher/><Options/>
      <button aria-label={game.demo?'Play mode':'Invite friends'} title={game.demo?'Play mode':'Invite friends'} onClick={()=>set({dialog:'lobby',player:''})}><Users/></button>
      <button className="studio-right" title="Toggle inspector" aria-label="Toggle inspector" aria-expanded={right} onClick={toggleRight}><PanelRight/></button>
    </div>
    <div className="studio-actions">
      {edit && <>
        <StudioHistory/>
        {(['Phase','Quest','Boss'] as const).map((kind,i)=>{
          const Icon=[Layers,SquareCheck,Crown][i]
          return <button className={'add-node add-'+kind} title={'Add '+kind} aria-label={'Add '+kind} key={kind} onClick={()=>add(kind)}><Icon/>{kind}</button>
        })}
        <i/>
        <button title="Auto layout" aria-label="Auto layout" onClick={()=>{
          map({nodes:arrangeMap(m)})
          requestAnimationFrame(fit)
          notify('Layout applied · Undo to restore positions')
        }}><Workflow/><span className="wide-text">Layout</span></button>
      </>}
      <button className={edit?undefined:"read-only-copy"} title="Fork & Remix" aria-label="Fork & Remix" onClick={fork}><GitFork/>{!edit&&'Duplicate to edit'}</button>
      <i/>
      <button className="studio-import" aria-label="Import PDF" title="Import PDF" onClick={()=>set({dialog:'pdf',pdfFile:null})}><FileUp/><span>Import PDF</span></button>
      <button aria-label="Export blueprint" title="Export blueprint · JSON" onClick={()=>download(m)}><Download/><span className="wide-text">Export</span></button>
    </div>
    <button className="studio-end" title="Toggle inspector" aria-label="Toggle inspector" aria-expanded={right} onClick={toggleRight}><PanelRight/></button>
  </div>
}
