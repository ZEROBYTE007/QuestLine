import { createId } from '../lib/id'

export const lengthInDays = 30
export type DailyTask = { title: string; done: boolean; completedDay?:number }
export type Challenge = {
  id: string
  name: string
  category: string
  start: number
  days: DailyTask[][]
}

export function createChallenge(name: string, category: string, start: number, titles: string[]): Challenge {
  const days = Array.from({ length: lengthInDays }, () =>
    titles.map(title => ({ title: title.trim(), done: false })))
  return { id: createId(), name: name.trim(), category: category.trim(), start, days }
}

function label(value: unknown, max: number) {
  return typeof value === 'string' && value.trim() && value.length <= max
}

export function validateChallenges(items: Challenge[]) {
  const ids = new Set<string>()
  if (!Array.isArray(items)) throw Error('Invalid challenges')
  for (const c of items) {
    if (!c || !label(c.id, 100) || ids.has(c.id) || !label(c.name, 70) || !label(c.category, 32) ||
        !Number.isSafeInteger(c.start) || Math.abs(c.start) > 99999900 ||
        !Array.isArray(c.days) || c.days.length !== lengthInDays ||
        !c.days.every(tasks => Array.isArray(tasks) && tasks.length > 0 &&
          tasks.every(t => t && label(t.title, 150) && typeof t.done === 'boolean' &&
            (t.completedDay === undefined || (t.done && Number.isSafeInteger(t.completedDay) && t.completedDay >= c.start))))) {
      throw Error('Invalid daily challenge')
    }
    ids.add(c.id)
  }
}

export function progress(c: Challenge) {
  const tasks = c.days.flat()
  const done = tasks.filter(t => t.done).length
  const total = tasks.length
  return { done, total, percent: Math.floor(done * 100 / total),
    finish: done * 5 >= total * 4, accomplishment: done === total }
}

// Derive missed work from local calendar days, even after a long absence.
// Keep the original day and task index so repeated titles never share state.
export function backlog(c: Challenge, today: number) {
  return c.days.flatMap((tasks, index) =>
    index + c.start < today && tasks.some(t => !t.done) ? [index] : [])
}

export function replaceDay(c: Challenge, index: number, tasks: DailyTask[], today: number) {
  if (c.start + index < today || !tasks.length || !c.days[index]) return c
  return { ...c, days: c.days.map((day, i) => i === index ? tasks : day) }
}

export function toggleDailyTask(c: Challenge, index: number, row: number, today: number) {
  if (c.start + index > today || !c.days[index]?.[row]) return c
  const days = c.days.map((day, i) => i === index
    ? day.map((t, j) => j === row ? (t.done ? {title:t.title,done:false} : {...t,done:true,completedDay:today}) : t)
    : day)
  return { ...c, days }
}
