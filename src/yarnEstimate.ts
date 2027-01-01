import type { Section } from './db'
import { sectionDone, sectionTotal } from './estimate'

/** Share of the knitting done, by stitches. null when the project has no rows to count. */
export function knitFraction(sections: Section[]): number | null {
  const total = sections.reduce((n, s) => n + sectionTotal(s), 0)
  if (total <= 0) return null
  return sections.reduce((n, s) => n + sectionDone(s), 0) / total
}

export type Outlook =
  | { status: 'unknown'; reason: 'no-progress' | 'too-early' | 'no-amounts' | 'nothing-used' }
  | { status: 'done' }
  | { status: 'ok' | 'tight' | 'short'; used: number; needMore: number; spare: number }

/** Below this much progress the projection swings too much to be worth showing. */
export const MIN_FRACTION = 0.05

/** Project yarn use to the end of the project from what has been used so far.
 *  Assumes the yarn is used evenly across the whole project. */
export function yarnOutlook(have: number | undefined, left: number | undefined, fraction: number | null): Outlook {
  if (have === undefined || left === undefined) return { status: 'unknown', reason: 'no-amounts' }
  if (fraction === null) return { status: 'unknown', reason: 'no-progress' }
  if (fraction >= 1) return { status: 'done' }
  if (fraction < MIN_FRACTION) return { status: 'unknown', reason: 'too-early' }
  const used = have - left
  if (used <= 0) return { status: 'unknown', reason: 'nothing-used' }
  const needMore = (used * (1 - fraction)) / fraction
  const spare = left - needMore
  const status = spare < 0 ? 'short' : spare < 0.1 * (used + needMore) ? 'tight' : 'ok'
  return { status, used, needMore, spare }
}

/** Compare what you have with what the pattern asks for, before there is progress to project from. */
export function patternCheck(have: number, needed?: number, min?: number, max?: number):
  { status: 'ok' | 'short' | 'depends'; text: string } | null {
  const yd = (n: number) => `${Math.round(n).toLocaleString()} yd`
  if (needed) {
    return have >= needed
      ? { status: 'ok', text: `You have ${yd(have)} for the ${yd(needed)} the pattern calls for.` }
      : { status: 'short', text: `You have ${yd(have)}, ${yd(needed - have)} less than the ${yd(needed)} the pattern calls for.` }
  }
  if (!min && !max) return null
  const lo = min ?? max!, hi = max ?? min!
  const range = lo === hi ? yd(lo) : `${Math.round(lo).toLocaleString()}–${yd(hi)}`
  if (have >= hi) return { status: 'ok', text: `You have ${yd(have)}; the pattern calls for ${range}.` }
  if (have < lo) return { status: 'short', text: `You have ${yd(have)}, less than the ${range} the pattern calls for.` }
  return { status: 'depends', text: `You have ${yd(have)}; the pattern calls for ${range} depending on size. Enter the figure for your size.` }
}

/** Read an amount typed as yards ("450") or as grams ("62g"), using yards per gram when known. */
export function parseAmount(text: string, yardsPerGram?: number): number | undefined {
  const m = text.trim().match(/^(\d+(?:\.\d+)?)\s*(g|grams?|yd|yds|yards?)?$/i)
  if (!m) return undefined
  const value = parseFloat(m[1])
  if (m[2] && m[2].toLowerCase().startsWith('g')) return yardsPerGram ? Math.round(value * yardsPerGram) : undefined
  return value
}
