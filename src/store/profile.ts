import { progress } from '../productivity/challenges'
import { createId } from '../lib/id'
import { companionItems } from '../data/companions'
import type { Game } from '../types/game'
import type { MessageData } from '../data/social'
export { levelFor, levelProgress } from './season'

export const dailyGoal = 250
export const dailyPrize = 50
export const goalFor = (game: Game) => [100, 250, 400].includes(game.profile.goal) ? game.profile.goal : dailyGoal
export const bonusInterval = 7
export const bonusPrize = 100
export function goalPayout(game: Game) {
  const { claimedDay, goalDays } = game.profile
  const count = goalDays + Number(claimedDay !== game.lastDay)
  return dailyPrize + (count > 0 && count % bonusInterval === 0 ? bonusPrize : 0)
}
type WalletEntry = { day: number; label: string; amount: number }
const recordGold = (p: Profile, entry: WalletEntry) => [entry, ...p.wallet].slice(0, 30)
export function daysToAfford(p: Profile, price: number) {
  let days = 0, coins = p.coins
  while (coins < price) {
    days++
    coins += dailyPrize + ((p.goalDays + days) % bonusInterval === 0 ? bonusPrize : 0)
  }
  return days
}
export const wardrobe = [
  ...companionItems,
  { slot: 'collar', name: 'No collar', price: 0 },
  { slot: 'collar', name: 'Sage', price: 0 },
  { slot: 'collar', name: 'Rose', price: 0 },
  { slot: 'collar', name: 'Sunbell', price: 50 },
  { slot: 'accessory', name: 'None', price: 0 },
  { slot: 'accessory', name: 'Glasses', price: 150 },
  { slot: 'accessory', name: 'Headphones', price: 300 },
  { slot: 'accessory', name: 'Crown', price: 750 },
  { slot: 'effect', name: 'No effect', price: 0 },
  { slot: 'effect', name: 'Stardust', price: 1000 },
] as const
export type Item = typeof wardrobe[number]
export type Outfit = Record<Item['slot'], string>

export function newProfile() {
  const id = 'Q' + createId().replaceAll('-', '').slice(0, 8).toUpperCase() + crypto.getRandomValues(new Uint8Array(1))[0] % 10
  return {
    id, linked:false, name: 'You', username: 'player_' + id.slice(-5).toLowerCase(), bio: '', status: '',
    goal: dailyGoal, tourDone: true, title: 'Explorer', badges: ['Explorer'], banner: '', photo: '', usePhoto: false,
    catName: 'Mochi', catStyle: '3D' as '2D' | '3D', coins: 0, claimedDay: -1, owned: [] as string[],
    goalDays: 0, wallet: [] as WalletEntry[],
    outfit: { coat: 'Honey', collar: 'No collar', accessory: 'None', effect: 'No effect' } as Outfit,
    theme: 'Light', accent: 'Black', visibility: 'Friends', online: true,
    messages: 'Friends only', friendRequests: true, messageRequests: [] as MessageData[],
    approved: [] as string[], animations: true, timer: true, sounds: false,
    readReceipts: true, chatAlerts: true, achievementAlerts: true,
  }
}
export type Profile = ReturnType<typeof newProfile>
export const titles = [
  { name: 'Explorer', hint: 'Start a journey', earned: () => true },
  { name: 'Consistent Learner', hint: 'Reach a 7-day streak', earned: (g: Game) => g.streak >= 7 },
  { name: 'Trailblazer', hint: 'Earn 1,000 lifetime XP', earned: (g: Game) => g.lifetimeXp >= 1000 },
  { name: 'Quest Master', hint: 'Defeat a boss', earned: (g: Game) => g.maps.some(m => m.nodes.some(n => (n.kind === 'Boss'||n.challenge) && n.done)) },
  { name: 'Finish', hint: 'Complete 80% of a 30-day challenge', earned: (g: Game) => !!g.challenges?.some(c => progress(c).finish) },
  { name: 'Accomplishment', hint: 'Complete every task in a 30-day challenge', earned: (g: Game) => !!g.challenges?.some(c => progress(c).accomplishment) },
  { name: 'Night Owl', hint: 'Finish a quest after 9 pm', earned: (g: Game) => g.daily > 0 && new Date().getHours() >= 21 },
]

export function awardProfile(game: Game, completed = false) {
  const p = game.profile
  const badges = titles.filter(t => !p.badges.includes(t.name) && (t.name !== 'Night Owl' || completed) && t.earned(game))
  const reward = game.daily >= goalFor(game) && game.lastDay > p.claimedDay
  if (!reward && !badges.length) return game
  const goalDays = p.goalDays + Number(reward)
  const bonus = reward && goalDays % bonusInterval === 0
  const payout = reward ? goalPayout(game) : 0
  return { ...game, seasonGold: game.seasonGold + payout, profile: {
    ...p, badges: [...p.badges, ...badges.map(t => t.name)],
    coins: p.coins + payout, goalDays,
    wallet: reward ? recordGold(p, { day: game.lastDay, label: bonus ? 'Daily goal + 7-goal bonus' : 'Daily goal', amount: payout }) : p.wallet,
    claimedDay: reward ? game.lastDay : p.claimedDay,
  }}
}

export function equip(p: Profile, item: Item, day = p.claimedDay): Profile {
  const cost = p.owned.includes(item.name) ? 0 : item.price
  if (cost > p.coins) return p
  return { ...p, coins: p.coins - cost, owned: cost ? [...p.owned, item.name] : p.owned,
    wallet: cost ? recordGold(p, { day, label: item.name, amount: -cost }) : p.wallet,
    outfit: { ...p.outfit, [item.slot]: item.name } }
}

// The local directory uses stable handles as keys, independent of rank or list order.
export function playerId(name: string) {
  let hash = 2166136261
  for (const c of name.toLowerCase()) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619)
  return 'PL' + (hash >>> 0).toString(36).padStart(8, '0').toUpperCase()
}
export function matchesPlayer(name: string, query: string) {
  const term = query.trim().replace(/^@/, '').toLowerCase()
  return name.toLowerCase().includes(term) || playerId(name).toLowerCase() === term
}
export function presence(g: Game, name: string) {
  if (name === 'You') return g.profile.online ? 'Online' : 'Offline'
  const idle = g.squad.members.find(m => m.name === name)?.idleDays
  if (idle !== undefined && idle > 5) return 'Offline'
  if (name === 'Sam') return 'Offline'
  if (name === 'Chloe') return 'Focusing'
  return name === 'Alex' || idle === 0 ? 'Online' : 'Away'
}

export function inboxCount(g: Game) {
  return g.requests.length + g.invites.length + g.profile.messageRequests.length
}
