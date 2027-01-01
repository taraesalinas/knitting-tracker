import type { Chart, RowStep, Section } from './db'

export const stepRows = (steps: RowStep[] = []): number => steps.reduce((n, s) => n + Math.max(Math.round(s.rows) || 0, 0), 0)

/** Keep a section's row total in line with its steps and repeats. Call after any edit to either. */
export function normalizeSection(s: Section): void {
  if (s.steps?.length) s.rows = stepRows(s.steps) * Math.max(Math.round(s.repeats ?? 1) || 1, 1)
  s.rowsDone = Math.min(Math.max(s.rowsDone, 0), s.rows)
}

export interface Position {
  /** The row about to be knitted, counted from the start of the section. */
  row: number
  repeat: number
  repeats: number
  rowInRepeat: number
  rowsPerRepeat: number
  step?: RowStep
  /** First and last row of the current step within the repeat. */
  stepFrom?: number
  stepTo?: number
  next?: RowStep
}

/** Where the next row falls within a section's steps and repeats. null once the section is finished. */
export function position(s: Section): Position | null {
  if (s.rows <= 0 || s.rowsDone >= s.rows) return null
  const steps = s.steps ?? []
  const per = stepRows(steps)
  if (!per) return { row: s.rowsDone + 1, repeat: 1, repeats: 1, rowInRepeat: s.rowsDone + 1, rowsPerRepeat: s.rows }
  const repeats = Math.max(Math.round(s.repeats ?? 1) || 1, 1)
  const within = s.rowsDone % per
  let from = 1
  for (let i = 0; i < steps.length; i++) {
    const to = from + steps[i].rows - 1
    if (within + 1 <= to) {
      const lastRowOfAll = s.rowsDone + (to - within) >= s.rows
      const next = steps[i + 1] ?? (lastRowOfAll ? undefined : steps[0])
      return { row: s.rowsDone + 1, repeat: Math.floor(s.rowsDone / per) + 1, repeats, rowInRepeat: within + 1, rowsPerRepeat: per, step: steps[i], stepFrom: from, stepTo: to, next }
    }
    from = to + 1
  }
  return null
}

/** Which drawn line of the chart a knitted row is: row 1 is the bottom line, and the chart repeats upward. */
export function chartLine(chart: Chart, row: number): number {
  const n = chart.cells.length
  return n ? n - 1 - ((row - 1) % n) : -1
}

export const blankChart = (cols: number, rows: number): Chart => ({ cols, cells: Array.from({ length: rows }, () => Array(cols).fill('')) })

export function resizeChart(c: Chart, cols: number, rows: number): Chart {
  cols = Math.min(Math.max(cols, 1), 60); rows = Math.min(Math.max(rows, 1), 80)
  // Lines are added and removed at the top so row 1 stays where it is.
  const kept = c.cells.slice(Math.max(c.cells.length - rows, 0))
  const padded = [...Array.from({ length: rows - kept.length }, () => [] as string[]), ...kept]
  return { cols, cells: padded.map((line) => Array.from({ length: cols }, (_, i) => line[i] ?? '')) }
}

/** Stitch symbols offered when drawing a chart, besides the project's colors. */
export const SYMBOLS: { s: string; name: string }[] = [
  { s: '•', name: 'purl' }, { s: '╲', name: 'cable or decrease leaning left' }, { s: '╱', name: 'cable or decrease leaning right' },
  { s: '○', name: 'yarn over' }, { s: '∨', name: 'slip' }, { s: '✕', name: 'no stitch' },
]
