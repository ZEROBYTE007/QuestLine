// Names are also stable outfit IDs in local saves and the server catalog.
export const companions = [
  'Honey', 'Pebble', 'Tux', 'Mocha', 'Lumi', 'Maple', 'Onyx', 'Mist', 'Momo', 'Pip',
] as const
export type Companion = typeof companions[number]
export const isCompanion = (name?: string): name is Companion =>
  companions.some((candidate) => candidate === name)

export const companionItems = companions.map(name => ({ slot: 'coat', name, price: 0 } as const))

// Old IDs can still arrive in exported saves and on servers awaiting the catalog update.
export function companionFor(name: unknown, variant = 0): Companion {
  if (typeof name === 'string' && isCompanion(name)) return name
  switch (name) {
    case 'Tuxedo': return 'Tux'
    case 'Tabby': return 'Pebble'
    case 'Panda': return 'Pip'
    case 'Ginger': return 'Honey'
    default: return companions[variant % companions.length] ?? 'Honey'
  }
}
