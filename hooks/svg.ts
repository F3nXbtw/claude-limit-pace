import type { Snapshot } from '../types'

export const C = {
  green: '#22c55e',
  amber: '#f59e0b',
  red: '#ef4444',
  violet: '#8b5cf6',
  sky: '#38bdf8',
  track: 'rgba(128,128,128,0.22)',
  label: '#8a8f98',
}

export function stateOf(s: Snapshot): { color: string; word: 'over' | 'under' | 'ok' } {
  const gap = s.paceNow - s.weekUsed
  if (gap < 0) return { color: C.red, word: 'over' }
  if (gap > s.dailyFlat) return { color: C.amber, word: 'under' }
  return { color: C.green, word: 'ok' }
}

const f = (n: number) => n.toFixed(2)

function arc(cx: number, cy: number, r: number, from: number, to: number): string {
  const a0 = (from - 0.25) * 2 * Math.PI
  const a1 = (to - 0.25) * 2 * Math.PI
  const large = to - from > 0.5 ? 1 : 0
  return `M ${f(cx + r * Math.cos(a0))} ${f(cy + r * Math.sin(a0))} A ${r} ${r} 0 ${large} 1 ${f(cx + r * Math.cos(a1))} ${f(cy + r * Math.sin(a1))}`
}

/** Кольцо недели: цветная дуга — потрачено, бледная — можно было, засечка — темп сейчас. */
export function ringSvg(s: Snapshot): string {
  const { color } = stateOf(s)
  const used = Math.min(0.9999, s.weekUsed / 100)
  const pace = Math.min(0.9999, s.paceNow / 100)
  const cx = 60, cy = 60, r = 48
  const parts: string[] = [
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.track}" stroke-width="12"/>`,
  ]
  if (pace > used) {
    parts.push(`<path d="${arc(cx, cy, r, used, pace)}" fill="none" stroke="${color}" stroke-opacity="0.28" stroke-width="12"/>`)
  }
  if (used > 0.002) {
    parts.push(`<path d="${arc(cx, cy, r, 0, used)}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round"/>`)
  }
  const a = (pace - 0.25) * 2 * Math.PI
  parts.push(
    `<line x1="${f(cx + (r - 11) * Math.cos(a))}" y1="${f(cy + (r - 11) * Math.sin(a))}" x2="${f(cx + (r + 11) * Math.cos(a))}" y2="${f(cy + (r + 11) * Math.sin(a))}" stroke="${C.label}" stroke-width="3" stroke-linecap="round"/>`,
  )
  // 7 делений дней
  for (let i = 1; i < 7; i++) {
    const t = (i / 7 - 0.25) * 2 * Math.PI
    parts.push(`<circle cx="${f(cx + (r + 16) * Math.cos(t))}" cy="${f(cy + (r + 16) * Math.sin(t))}" r="1.6" fill="${C.label}"/>`)
  }
  parts.push(
    `<text x="${cx}" y="${cy + 4}" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="22" font-weight="700" fill="${color}">${Math.round(s.weekUsed)}%</text>`,
    `<text x="${cx}" y="${cy + 22}" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="10" fill="${C.label}">из ${Math.round(s.paceNow)}%</text>`,
  )
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 136 136" width="136" height="136">${parts.join('')}</svg>`
}

/** Столбики по 7 дням окна и пунктир дневной нормы. */
export function daysSvg(s: Snapshot): string {
  const W = 280, H = 120, top = 16, bottom = 20, left = 4
  const plotH = H - top - bottom
  const known = s.days.filter((d): d is number => d !== null)
  const max = Math.max(s.dailyFlat * 1.5, ...known, 1)
  const slot = (W - left) / 7
  const bw = slot * 0.58
  const y = (v: number) => top + plotH - (v / max) * plotH
  const parts: string[] = []
  for (let i = 0; i < 7; i++) {
    const x = left + i * slot + (slot - bw) / 2
    const v = s.days[i] ?? null
    const isToday = i === s.dayIndex
    const isFuture = i > s.dayIndex
    if (isFuture) {
      const ty = y(s.dailyFlat)
      parts.push(`<rect x="${f(x + 0.75)}" y="${f(ty)}" width="${f(bw - 1.5)}" height="${f(top + plotH - ty)}" rx="5" fill="none" stroke="${C.label}" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="3 3"/>`)
    } else if (v === null) {
      parts.push(`<rect x="${f(x)}" y="${f(top + plotH - 3)}" width="${f(bw)}" height="3" rx="1.5" fill="${C.track}"/>`)
      parts.push(`<text x="${f(x + bw / 2)}" y="${f(top + plotH - 8)}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" fill="${C.label}">?</text>`)
    } else {
      const fill = isToday ? C.violet : v >= s.dailyFlat ? C.green : C.sky
      const hgt = Math.max(3, top + plotH - y(v))
      parts.push(`<rect x="${f(x)}" y="${f(top + plotH - hgt)}" width="${f(bw)}" height="${f(hgt)}" rx="5" fill="${fill}"/>`)
      parts.push(`<text x="${f(x + bw / 2)}" y="${f(top + plotH - hgt - 4)}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" font-weight="600" fill="${fill}">${Math.round(v)}</text>`)
    }
    parts.push(`<text x="${f(x + bw / 2)}" y="${H - 5}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" font-weight="${isToday ? 700 : 400}" fill="${isToday ? C.violet : C.label}">${isToday ? 'сег.' : `д${i + 1}`}</text>`)
  }
  const ny = y(s.dailyFlat)
  parts.push(`<line x1="0" x2="${W}" y1="${f(ny)}" y2="${f(ny)}" stroke="${C.label}" stroke-width="1.2" stroke-dasharray="4 4"/>`)
  parts.push(`<text x="${W}" y="${f(ny - 4)}" text-anchor="end" font-family="system-ui,sans-serif" font-size="9" fill="${C.label}">норма ${s.dailyFlat}%</text>`)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${parts.join('')}</svg>`
}

/** Текстовая мини-диаграмма дней для терминала. */
export function sparkline(s: Snapshot): string {
  const blocks = '▁▂▃▄▅▆▇█'
  const max = Math.max(s.dailyFlat * 1.5, ...s.days.filter((d): d is number => d !== null), 1)
  return s.days
    .map((d, i) => (i > s.dayIndex ? '·' : d === null ? '?' : blocks[Math.min(7, Math.round((d / max) * 7))]))
    .join(' ')
}
