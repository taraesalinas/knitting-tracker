import type { Pattern } from './db'
import { WEIGHTS } from './yarnFacets'

// Ravelry files each pattern under a chain such as Cardigan > Sweater > Clothing. These levels are
// shelves, not kinds of item, so the kind is the most general level below them.
const SHELVES = new Set(['Categories', 'Accessories', 'Clothing', 'Home', 'Toys and Hobbies', 'Components', 'Pet', 'Neck / Torso', 'Hands', 'Feet / Legs', 'Other Headwear', 'Other'])

/** The kind of item (Hat, Sweater, Socks…) and its finer name (Beanie, Cardigan…) from Ravelry's category chain, leaf first. */
export function typeOf(chain: string[]): { type?: string; subtype?: string } {
  const kinds = chain.filter((c) => c && !SHELVES.has(c))
  if (!kinds.length) return {}
  const type = kinds[kinds.length - 1], leaf = kinds[0]
  return { type, subtype: leaf !== type ? leaf : undefined }
}

export type PatternFacet = 'name' | 'type' | 'weight' | 'yardage'

const BANDS: [number, string][] = [[200, 'Under 200 yd'], [400, '200–400 yd'], [800, '400–800 yd'], [1500, '800–1,500 yd'], [Infinity, 'Over 1,500 yd']]
const yards = (p: Pattern) => p.yardsMin ?? p.yardsMax
const band = (p: Pattern) => { const y = yards(p); return y ? BANDS.findIndex(([max]) => y < max) : BANDS.length }

/** Group patterns under headings for the chosen facet. Yardage goes by the smallest size's amount. */
export function groupPatterns(patterns: Pattern[], facet: PatternFacet): { heading: string; patterns: Pattern[] }[] {
  const byName = (a: Pattern, b: Pattern) => a.title.localeCompare(b.title)
  if (facet === 'name') return [{ heading: '', patterns: [...patterns].sort(byName) }]
  const groups = new Map<string, Pattern[]>()
  const add = (k: string, p: Pattern) => groups.set(k, [...(groups.get(k) ?? []), p])
  for (const p of patterns) add(facet === 'yardage' ? String(band(p)) : (facet === 'type' ? p.type : p.weight) ?? '', p)
  if (facet === 'yardage') {
    return [...groups.entries()].sort(([a], [b]) => Number(a) - Number(b))
      .map(([k, list]) => ({ heading: BANDS[Number(k)]?.[1] ?? 'Yardage not given', patterns: list.sort((a, b) => (yards(a) ?? 0) - (yards(b) ?? 0) || byName(a, b)) }))
  }
  const rank = (h: string) => (h === '' ? 999 : facet === 'weight' ? (WEIGHTS.indexOf(h) < 0 ? WEIGHTS.length : WEIGHTS.indexOf(h)) : 0)
  return [...groups.entries()].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([heading, list]) => ({ heading: heading || (facet === 'type' ? 'Type not given' : 'Weight not given'), patterns: list.sort(byName) }))
}
