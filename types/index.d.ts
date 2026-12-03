export type Snapshot = {
  /** день окна недельного лимита, 0..6 */
  dayIndex: number
  /** доля недели, прошедшая с начала окна, 0..1 */
  elapsed: number
  weekUsed: number
  /** сколько можно было потратить к этому моменту при ровном темпе к цели */
  paceNow: number
  todaySpent: number
  /** true, если начало дня неизвестно (первое чтение посреди дня) */
  isTodayApprox: boolean
  /** ровная норма в день: цель / 7 */
  dailyFlat: number
  /** норма на сегодня с учётом того, что уже потрачено до сегодня */
  dailyBudget: number
  /** сколько ещё потратить сегодня, чтобы к концу дня быть на графике цели */
  toPaceEndOfDay: number
  /** сколько тратить в каждый оставшийся день, чтобы дойти до цели */
  perDayToGoal: number
  goal: number
  resetsAt: string
  fiveHour?: number
  /** прибавка за каждый из 7 дней окна; null — неизвестно или ещё не наступил */
  days: (number | null)[]
}

declare module 'claude-code' {
  interface PluginState {
    'limit-pace': { snap: Shaped<Snapshot | null>; goal: number }
  }
}
