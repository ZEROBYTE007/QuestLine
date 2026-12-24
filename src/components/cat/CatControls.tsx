import { Box, PenTool } from 'lucide-react'
import type { CatPose } from './poses'

export type Style = '2D' | '3D'
export type Pose = CatPose | 'auto'

export function StyleButtons({ style, change }: { style: Style; change: (style: Style) => void }) {
  return (
    <div className="cat-style-row">
      <strong>Cat style</strong>
      <div className="cat-options" role="group" aria-label="Cat style">
        {(['2D', '3D'] as const).map(value => (
          <button key={value} type="button" aria-pressed={style === value} onClick={() => change(value)}>
            {value === '2D' ? <PenTool size={15} /> : <Box size={15} />}{value}
          </button>
        ))}
      </div>
    </div>
  )
}

export function PoseButtons({ pose, change }: { pose: Pose; change: (pose: Pose) => void }) {
  return <div role="group" aria-label="Preview pose" className="cat-options cat-poses">
    {(['auto', 'idle', 'resting', 'sleeping'] as const).map(state =>
      <button type="button" key={state} aria-pressed={state === pose} onClick={() => change(state)}>
        {state[0].toUpperCase() + state.slice(1)}
      </button>)}
  </div>
}
