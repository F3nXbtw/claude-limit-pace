import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'limit-pace', component: 'Pane', requestId: 'limit-pace',
  props: { title: 'Лимиты Claude', isFocused: false, bodyColumns: 44, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('панель показывает неделю и сегодня', async ($, on) => {
  const reset = Date.parse('2026-12-08T10:00:00Z')
  const now = reset - 2 * 86_400_000 // прошло 5 дней
  const store: Record<string, unknown> = {}
  on('store.get', (_, e: any) => ({ value: store[e.key] }))
  on('store.set', (_, e: any) => { store[e.key] = e.value; return { value: undefined } })
  on('clock.every', () => ({ value: undefined }))
  on('clock.now', () => ({ value: now }))
  on('command.register', () => ({ value: { command: 'limits' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.run', () => ({ text: '' }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 } as never, rateLimits: [{ kind: 'seven_day', percentUsed: 30, resetsAt: new Date(reset).toISOString() }] } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'limits', args: '' } as never)

  const term = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await term.find({ type: 'Text', text: /Недотрачено 41.4%/ }))?.text).toContain('грузи')
  await term.unmount()

  const desk = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await desk.find({ type: 'Text', text: /^41.4%$/ }))).toBeTruthy()
  expect((await desk.find({ type: 'Text', text: /потрачено 30%/ }))).toBeTruthy()
  await desk.unmount()
})
