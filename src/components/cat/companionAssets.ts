import type { Companion } from '../../data/companions'
import type { CatPose } from './poses'

// The portable HTML build supplies a data URL for each of these same assets.
const files: Record<string, string> = {} /* embeddedCompanions */
const states = { idle: 'idle', resting: 'rest', sleeping: 'sleep' }

export function companionAsset(name: Companion, pose: CatPose, format: 'svg' | 'webp' | 'glb') {
  const file = name + '-' + states[pose] + '.' + format
  return files[file] ?? './companions/' + file
}
