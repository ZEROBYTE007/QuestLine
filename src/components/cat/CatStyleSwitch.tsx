import { Box, PenTool } from 'lucide-react'
import { useGame } from '../../store/useGameStore'

export function CatStyleSwitch() {
  const style = useGame((s) => s.game.profile.catStyle)
  const updateProfile = useGame((s) => s.updateProfile)
  return (
    <div className="cat-style-row">
      <strong>Cat style</strong>
      <div className="cat-options" role="group" aria-label="Cat style">
        {(['2D', '3D'] as const).map((catStyle) => (
          <button
            key={catStyle}
            type="button"
            aria-pressed={style === catStyle}
            onClick={() => updateProfile({ catStyle })}
          >
            {catStyle === '2D' ? <PenTool size={15} /> : <Box size={15} />}
            {catStyle}
          </button>
        ))}
      </div>
    </div>
  )
}
