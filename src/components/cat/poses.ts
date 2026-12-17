export type CatPose = 'idle' | 'resting' | 'sleeping'
export const coats = ['Tuxedo', 'Tabby', 'Panda', 'Ginger'] as const
export type Coat = (typeof coats)[number]

// Signed angles in degrees. Both renderers use the same side, tilt and timing.
export const traits = {
  Tuxedo: { side: 1, tilt: -3, rest: 6, sleep: -13, paw: 0, ear: 0, rhythm: 1, idle: 19, nap: 14 },
  Tabby: { side: -1, tilt: 4, rest: -8, sleep: 14, paw: -1, ear: 5, rhythm: 0.86, idle: 15, nap: 18 },
  Panda: { side: 1, tilt: 11, rest: 11, sleep: -20, paw: 0, ear: 9, rhythm: 0.72, idle: 13, nap: 21 },
  Ginger: { side: -1, tilt: -7, rest: -4, sleep: 9, paw: 1, ear: -4, rhythm: 1.22, idle: 22, nap: 11 },
} as const

export function coatOf(name: string | undefined, variant = 0): Coat {
  return coats.find((c) => c === name) ?? coats[variant % coats.length] ?? 'Tuxedo'
}

export const cycle: CatPose[] = ['idle', 'resting', 'sleeping', 'resting']
