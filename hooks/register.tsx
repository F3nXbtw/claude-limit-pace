import { atom, read, update } from 'claude-code'
import type { Color, EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { Snapshot } from '../types'
import { C, daysSvg, ringSvg, sparkline, stateOf } from './svg'
import { compute, statusLine, type History } from './calc'

const PANE = 'limit-pace'
const snapAtom = atom({ plugin: 'limit-pace', key: 'snap' } as const, null, { shape: 'snap-2' })
const goalAtom = atom({ plugin: 'limit-pace', key: 'goal' } as const, 100)

async function getGoal($: EngineInterface): Promise<number> {
  const g = Number(await $.store.get('goal'))
  return Number.isFinite(g) && g > 0 ? g : 100
}

async function refresh($: EngineInterface, limits: SessionRateLimit[]) {
  const week = limits.find(l => l.kind === 'seven_day')
  if (!week || !week.resetsAt) return
  const goal = await getGoal($)
  const five = limits.find(l => l.kind === 'five_hour')?.percentUsed
  const { history, snap } = compute(
    (await $.store.get('history')) as History | undefined,
    week.percentUsed,
    week.resetsAt,
    await $.clock.now(),
    goal,
    five,
  )
  await $.store.set('history', history)
  await update($, snapAtom, () => snap)
  await update($, goalAtom, () => goal)
  $.ui.status(statusLine(snap))
}

function fmtReset(iso: string): string {
  const d = new Date(iso)
  const days = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
  const p = (n: number) => String(n).padStart(2, '0')
  return `${days[d.getDay()]} ${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function report(s: Snapshot): string {
  const gap = Math.round((s.paceNow - s.weekUsed) * 10) / 10
  return [
    `**День ${s.dayIndex + 1} из 7** (сброс: ${fmtReset(s.resetsAt)}), цель на неделю: **${s.goal}%**`,
    '',
    '| Показатель | Значение |',
    '| --- | --- |',
    `| Неделя потрачено | **${s.weekUsed}%** |`,
    `| Мог бы потратить к этому моменту | ${s.paceNow}% |`,
    `| ${gap >= 0 ? 'Недотрачено (запас)' : 'Перерасход'} | ${Math.abs(gap)}% |`,
    `| Сегодня прибавилось к недельному | ${s.isTodayApprox ? '≈' : ''}${s.todaySpent}% |`,
    `| Норма на сегодня (с учётом прошлых дней) | ${s.dailyBudget}% |`,
    `| Ровная норма (цель / 7) | ${s.dailyFlat}% |`,
    `| Сегодня от нормы | ${s.dailyBudget > 0 ? Math.round((s.todaySpent / s.dailyBudget) * 100) : 0}% |`,
    `| Ещё потратить сегодня, чтобы быть на графике | ${Math.max(0, s.toPaceEndOfDay)}% |`,
    `| Тратить в день до конца недели, чтобы дойти до цели | ${s.perDayToGoal}% |`,
    ...(s.fiveHour !== undefined ? [`| 5-часовой лимит | ${s.fiveHour}% |`] : []),
  ].join('\n')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'limits',
      description: 'Темп трат лимита: /limits, /limits pane, /limits goal 90',
    })
    const ran = await next(e)
    void $.ui.open({ id: PANE, title: 'Лимиты Claude', columns: 44 })
    // темп «мог бы потратить» растёт со временем: пересчитываем каждые 5 минут
    $.clock.every(5 * 60_000, () => {
      void $.session.usage().then(u => refresh($, u.rateLimits)).catch(() => {})
    })
    void $.session.usage().then(u => refresh($, u.rateLimits)).catch(() => {})
    return ran
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) await refresh($, e.rateLimits)
    return next(e)
  })

  on('command.run', { command: 'limits' }, async ($, e) => {
    const [sub, arg] = e.args.trim().split(/\s+/)
    if (sub === 'goal') {
      const g = Number(arg)
      if (!Number.isFinite(g) || g <= 0 || g > 100) {
        return { text: `Цель сейчас ${await getGoal($)}%. Задать: /limits goal 90` }
      }
      await $.store.set('goal', g)
      await refresh($, (await $.session.usage()).rateLimits)
      return { text: `Цель на неделю: ${g}% (≈${Math.round((g / 7) * 10) / 10}% в день).` }
    }
    if (sub === 'pane') {
      await $.ui.open({ id: PANE, title: 'Лимиты Claude', columns: 44 })
      return { text: 'Панель лимитов открыта.' }
    }
    if (sub === 'reset') {
      await $.store.delete('history')
      await refresh($, (await $.session.usage()).rateLimits)
      return { text: 'История дня сброшена: сегодняшний счёт начнётся с текущего значения.' }
    }
    await refresh($, (await $.session.usage()).rateLimits)
    const s = await read($, snapAtom)
    return {
      text: s
        ? report(s)
        : 'Нет данных о недельном лимите: они приходят с ответом API при входе по подписке (Pro/Max). Отправьте сообщение и повторите /limits.',
    }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const s = await read($, snapAtom)
    if (e.surface === 'terminal') return terminalView($, e, s)

    const { Box, Text, Svg } = $.ui.resolve(e)
    if (!s) {
      return (
        <Box flexDirection="column" padding={2} gap={1}>
          <Text size="heading" weight="bold">Лимиты Claude</Text>
          <Text dimColor>Жду данные о недельном лимите — они придут с первым ответом модели (подписка Pro/Max).</Text>
        </Box>
      )
    }

    const r1 = (n: number) => Math.round(n * 10) / 10
    const st = stateOf(s)
    const gap = r1(Math.abs(s.paceNow - s.weekUsed))
    const todayPart = s.dailyBudget > 0 ? s.todaySpent / s.dailyBudget : 0
    const advice =
      st.word === 'over'
        ? 'Притормози, чтобы хватило до сброса'
        : st.word === 'under'
          ? 'Можно смело нагружать проекты'
          : 'Отличный темп, так держать'

    const card = (label: string, value: string, sub: string, color?: string) => (
      <Box
        flexDirection="column"
        flexGrow={1}
        borderStyle="round"
        borderColor="subtle"
        paddingX={1}
        paddingY={1}
        minWidth={110}
      >
        <Text size="caption" dimColor>{label}</Text>
        <Text size="heading" weight="bold" tabular color={color}>{value}</Text>
        <Text size="caption" dimColor>{sub}</Text>
      </Box>
    )

    return (
      <Box flexDirection="column" padding={2} gap={2}>
        <Box flexDirection="row" justifyContent="space-between" alignItems="center">
          <Text size="heading" weight="bold">Лимиты Claude</Text>
          <Text size="caption" dimColor>День {s.dayIndex + 1}/7 · сброс {fmtReset(s.resetsAt)}</Text>
        </Box>

        <Box flexDirection="row" alignItems="center" gap={2}>
          <Svg
            source={ringSvg(s)}
            alt={`Неделя: потрачено ${s.weekUsed}% из ${s.paceNow}% возможных к этому моменту`}
            width={136}
            height={136}
          />
          <Box flexDirection="column" gap={1} flexShrink={1}>
            <Text size="caption" dimColor>{st.word === 'over' ? 'ПЕРЕРАСХОД' : st.word === 'under' ? 'НЕДОТРАЧЕНО' : 'В ГРАФИКЕ · ЗАПАС'}</Text>
            <Text size="title" weight="bold" tabular color={st.color}>{gap}%</Text>
            <Text size="footnote" dimColor>
              потрачено {s.weekUsed}% · мог бы {s.paceNow}%
            </Text>
            <Text size="footnote" weight="semibold" color={st.color}>{advice}</Text>
          </Box>
        </Box>

        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {card(
            'СЕГОДНЯ',
            `${s.isTodayApprox ? '≈' : ''}+${s.todaySpent}%`,
            `${Math.round(todayPart * 100)}% нормы ${s.dailyBudget}%`,
            todayPart > 1 ? st.color : '#8b5cf6',
          )}
          {card('ЕЩЁ СЕГОДНЯ', `${r1(Math.max(0, s.toPaceEndOfDay))}%`, 'чтобы быть на графике')}
          {card('В ДЕНЬ ДО ЦЕЛИ', `${s.perDayToGoal}%`, `ровно ${s.dailyFlat}% · цель ${s.goal}%`)}
        </Box>

        <Box flexDirection="column" gap={1}>
          <Text size="caption" dimColor>ПО ДНЯМ · прибавка к недельному</Text>
          <Svg source={daysSvg(s)} alt={`Траты по дням: ${s.days.map(d => d ?? '—').join(', ')}`} />
        </Box>

        {s.fiveHour !== undefined && (
          <Text size="caption" dimColor>5-часовой лимит: {s.fiveHour}%</Text>
        )}
        <Text size="caption" dimColor>/limits goal 90 — сменить цель</Text>
      </Box>
    )
  })
}

function terminalView($: EngineInterface, e: Parameters<EngineInterface['ui']['resolve']>[0], s: Snapshot | null) {
  const { Box, Text } = $.ui.resolve(e)
  const width = Math.max(16, Math.min(36, ((e as { props?: { bodyColumns?: number } }).props?.bodyColumns ?? 40) - 6))
  if (!s) {
    return (
      <Box flexDirection="column" paddingX={1}>
        <Text bold>Лимиты Claude</Text>
        <Text dimColor>Жду данные о недельном лимите — они придут с первым ответом модели.</Text>
      </Box>
    )
  }
  const r1 = (n: number) => Math.round(n * 10) / 10
  const st = stateOf(s)
  const gap = r1(s.paceNow - s.weekUsed)
  const todayPart = s.dailyBudget > 0 ? s.todaySpent / s.dailyBudget : 0
  const verdict =
    st.word === 'over' ? `▲ Перерасход ${-gap}% — притормози` : st.word === 'under' ? `▼ Недотрачено ${gap}% — грузи проекты` : `● В графике, запас ${gap}%`

  const bar = (used: number, pace: number) => {
    const u = Math.round((Math.min(100, used) / 100) * width)
    const p = Math.min(width - 1, Math.round((Math.min(100, pace) / 100) * width))
    const cells: string[] = Array.from({ length: width }, (_, i) => (i < u ? '━' : i < p ? '╌' : '─'))
    if (p >= u) cells[p] = '┃'
    return { a: cells.slice(0, u).join(''), b: cells.slice(u).join('') }
  }
  const w = bar(s.weekUsed, s.paceNow)
  const t = bar(Math.min(100, todayPart * 100), 100)
  const row = (label: string, value: string, color?: string, bold?: boolean) => (
    <Box flexDirection="row" justifyContent="space-between">
      <Text dimColor>{label}</Text>
      <Text bold={bold} color={color}>{value}</Text>
    </Box>
  )
  return (
    <Box flexDirection="column" paddingX={1} gap={1}>
      <Box flexDirection="row" justifyContent="space-between">
        <Text bold>Лимиты Claude</Text>
        <Text dimColor>д{s.dayIndex + 1}/7 · {fmtReset(s.resetsAt)}</Text>
      </Box>
      <Box borderStyle="round" borderColor={st.color} paddingX={1}>
        <Text bold color={st.color}>{verdict}</Text>
      </Box>
      <Box flexDirection="column">
        {row('Неделя', `${s.weekUsed}% / ${s.paceNow}%`, st.color, true)}
        <Text><Text color={st.color}>{w.a}</Text><Text dimColor>{w.b}</Text></Text>
      </Box>
      <Box flexDirection="column">
        {row('Сегодня', `${s.isTodayApprox ? '≈' : ''}+${s.todaySpent}% / ${s.dailyBudget}%`, C.violet, true)}
        <Text><Text color={todayPart > 1 ? C.red : C.violet}>{t.a}</Text><Text dimColor>{t.b}</Text></Text>
      </Box>
      <Box flexDirection="column">
        {row('Ещё сегодня до графика', `${r1(Math.max(0, s.toPaceEndOfDay))}%`)}
        {row('В день до цели', `${s.perDayToGoal}%`, undefined, true)}
        {row('Ровная норма', `${s.dailyFlat}%`)}
        {s.fiveHour !== undefined && row('5-часовой', `${s.fiveHour}%`)}
      </Box>
      <Box flexDirection="column">
        <Text dimColor>По дням</Text>
        <Text color={C.green}>{sparkline(s)}</Text>
      </Box>
    </Box>
  )
}
