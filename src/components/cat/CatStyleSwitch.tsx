import { useGame } from '../../store/useGameStore'
import { StyleButtons } from './CatControls'

export function CatStyleSwitch() {
  const style = useGame((s) => s.game.profile.catStyle)
  const updateProfile = useGame((s) => s.updateProfile)
  return <StyleButtons style={style} change={catStyle => updateProfile({ catStyle })} />
}
