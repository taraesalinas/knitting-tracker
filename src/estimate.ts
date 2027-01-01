import type { Project, Section, Session } from './db'

const stitches = (s: Section): [number, number] => {
  const a = s.stStart && s.stStart > 0 ? s.stStart : 1
  const b = s.stEnd && s.stEnd > 0 ? s.stEnd : a
  return [a, b]
}

/** Total work in a section, in stitches (or rows when no stitch counts are given). */
export function sectionTotal(s: Section): number {
  const [a, b] = stitches(s)
  return (Math.max(s.rows, 0) * (a + b)) / 2
}

/** Work done so far, assuming the stitch count changes evenly from first row to last. */
export function sectionDone(s: Section): number {
  if (s.rows <= 0) return 0
  const [a, b] = stitches(s)
  const r = Math.min(Math.max(s.rowsDone, 0), s.rows)
  return r * a + ((b - a) * r * r) / (2 * s.rows)
}

export function loggedMs(sessions: Session[], now: number): number {
  return sessions.reduce((sum, s) => sum + Math.max((s.end ?? now) - s.start, 0), 0)
}

export interface Estimate {
  /** 0 to 1, by stitches knitted. */
  fraction: number
  spentMs: number
  /** null when there is not yet enough logged time and progress to work out a pace. */
  remainingMs: number | null
}

export function estimate(p: Pick<Project, 'sections' | 'steps'>, sessions: Session[], now: number): Estimate {
  const total = p.sections.reduce((n, s) => n + sectionTotal(s), 0)
  const done = p.sections.reduce((n, s) => n + sectionDone(s), 0)
  const spentMs = loggedMs(sessions, now)
  const stepsMs = p.steps.filter((s) => !s.done).reduce((n, s) => n + (s.minutes ?? 0) * 60000, 0)
  const left = total - done

  let remainingMs: number | null
  if (left <= 0) remainingMs = stepsMs
  else if (done > 0 && spentMs > 0) remainingMs = (spentMs * left) / done + stepsMs
  else remainingMs = null

  let fraction: number
  if (total > 0) fraction = done / total
  else if (p.steps.length) fraction = p.steps.filter((s) => s.done).length / p.steps.length
  else fraction = 0
  return { fraction, spentMs, remainingMs }
}

export function formatDuration(ms: number): string {
  const mins = Math.round(ms / 60000)
  if (mins < 60) return `${mins}m`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h}h ${m}m` : `${h}h`
}

export function formatClock(ms: number): string {
  const s = Math.floor(ms / 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`
}
