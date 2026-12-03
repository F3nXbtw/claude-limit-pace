import { expect, test } from 'claude-code/testing'
import { compute, statusLine, DAY, WEEK } from './calc'

test('пример: 5 дней прошло, потрачено 30%', async () => {
  const reset = Date.parse('2026-12-08T10:00:00Z')
  const start = reset - WEEK
  const iso = new Date(reset).toISOString()
  // вчера вечером (день 4) было 24%
  let r = compute(undefined, 24, iso, start + 4 * DAY + 20 * 3600e3, 100)
  // ровно 5 дней прошло, сейчас 30%
  r = compute(r.history, 30, iso, start + 5 * DAY, 100)
  const s = r.snap
  expect(s.dayIndex).toBe(5)
  expect(s.paceNow).toBe(71.4)
  expect(s.todaySpent).toBe(6)
  expect(s.dailyFlat).toBe(14.3)
  expect(s.dailyBudget).toBe(38) // (100-24)/2
  expect(s.perDayToGoal).toBe(35)
  expect(s.isTodayApprox).toBe(false)
  expect(statusLine(s)).toBe('⏳ Д6/7 · неделя 30% из 71.4% (запас 41.4%) · сегодня +6%/38% · до цели 35%/день')
})
