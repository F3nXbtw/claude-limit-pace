import type { Snapshot } from '../types'

export const DAY = 86_400_000
export const WEEK = 7 * DAY

/** Что хранится между сессиями для одного недельного окна. */
export type History = {
  window: string
  /** недельный % в начале каждого дня окна */
  dayStart: Record<string, number>
  approxDays: number[]
  last?: { pct: number; at: number }
}

const r1 = (n: number) => Math.round(n * 10) / 10

/** Обновляет историю новым чтением и считает показатели. Чистая функция. */
export function compute(
  history: History | undefined,
  pct: number,
  resetsAt: string,
  now: number,
  goal: number,
  fiveHour?: number,
): { history: History; snap: Snapshot } {
  const resetMs = Date.parse(resetsAt)
  const start = resetMs - WEEK
  // ключ окна округлён до часа: время сброса в ответах может чуть плавать
  const window = String(Math.round(resetMs / 3_600_000))
  const dayIndex = Math.min(6, Math.max(0, Math.floor((now - start) / DAY)))
  const elapsed = Math.min(1, Math.max(0, (now - start) / WEEK))

  let h: History =
    history && history.window === window
      ? { ...history, dayStart: { ...history.dayStart }, approxDays: [...history.approxDays] }
      : { window, dayStart: {}, approxDays: [] }

  if (h.dayStart[dayIndex] === undefined) {
    const lastDay = h.last ? Math.floor((h.last.at - start) / DAY) : -1
    if (h.last && lastDay < dayIndex && lastDay >= 0) {
      // последнее известное значение до сегодняшнего дня
      h.dayStart[dayIndex] = h.last.pct
    } else if (dayIndex === 0) {
      h.dayStart[dayIndex] = 0
    } else {
      h.dayStart[dayIndex] = pct
      h.approxDays.push(dayIndex)
    }
  }
  h.last = { pct, at: now }

  const base = h.dayStart[dayIndex]
  const daysLeftIncl = 7 - dayIndex
  const remainingWeek = Math.max(1 / 24 / 7, 1 - elapsed) * 7 // дней до сброса

  const days: (number | null)[] = Array.from({ length: 7 }, (_, i) => {
    const a = h.dayStart[i]
    if (a === undefined || i > dayIndex) return null
    const b = i === dayIndex ? pct : h.dayStart[i + 1]
    if (b === undefined || h.approxDays.includes(i + 1)) return null
    return r1(Math.max(0, b - a))
  })

  const snap: Snapshot = {
    days,
    dayIndex,
    elapsed,
    weekUsed: r1(pct),
    paceNow: r1(goal * elapsed),
    todaySpent: r1(Math.max(0, pct - base)),
    isTodayApprox: h.approxDays.includes(dayIndex),
    dailyFlat: r1(goal / 7),
    dailyBudget: r1(Math.max(0, goal - base) / daysLeftIncl),
    toPaceEndOfDay: r1(goal * (dayIndex + 1) / 7 - pct),
    perDayToGoal: r1(Math.max(0, goal - pct) / remainingWeek),
    goal,
    resetsAt,
    fiveHour,
  }
  return { history: h, snap }
}

const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`)

export function statusLine(s: Snapshot): string {
  const gap = r1(s.paceNow - s.weekUsed)
  const gapText = gap >= 0 ? `запас ${gap}%` : `перерасход ${-gap}%`
  const today = `${s.isTodayApprox ? '≈' : ''}${sign(s.todaySpent)}%/${s.dailyBudget}%`
  return `⏳ Д${s.dayIndex + 1}/7 · неделя ${s.weekUsed}% из ${s.paceNow}% (${gapText}) · сегодня ${today} · до цели ${s.perDayToGoal}%/день`
}
