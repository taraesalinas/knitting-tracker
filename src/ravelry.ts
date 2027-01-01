import { colorFamily, fibersOf } from './yarnFacets'
import { typeOf } from './patternFacets'
import { blankProject, db, type Pattern, type PatternFile, type Project, type ProjectYarn, type Status, type Yarn } from './db'

const API = 'https://api.ravelry.com'
const SITE = 'https://www.ravelry.com'
const KEY = 'ravelry-connection'

/** Ravelry account name plus the "Basic Auth: personal" keys from ravelry.com/pro/developer. */
export interface Connection {
  username: string
  apiUser: string
  apiPassword: string
}

export function loadConnection(): Connection | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return c && c.username && c.apiUser && c.apiPassword ? c : null
  } catch { return null }
}
export const saveConnection = (c: Connection) => localStorage.setItem(KEY, JSON.stringify(c))
export const clearConnection = () => localStorage.removeItem(KEY)

// ---- Turning Ravelry records into the app's own ----

type Rec = Record<string, any>
/** What the app keeps about a Ravelry pattern, by pattern id. */
export type PatternInfo = Record<number, { permalink?: string; yardsMin?: number; yardsMax?: number; weight?: string; type?: string; subtype?: string }>
const photo = (p?: Rec | null): string | undefined => p?.small2_url ?? p?.medium_url ?? p?.square_url ?? undefined
const n = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

export function mapStatus(name: string): Status {
  switch (name) {
    case 'Finished': return 'Done'
    case 'Hibernating': return 'Hibernating'
    case 'Frogged': return 'Frogged'
    default: return 'In progress'
  }
}

/** `detail` is the entry's full record, which is where Ravelry keeps weight and fiber. */
export function mapYarn(s: Rec, username: string, detail?: Rec): Yarn {
  const first = s.primary_pack ?? {}
  const left = s.remaining_pack ?? first
  return {
    id: s.id,
    name: s.name ?? first.yarn_name ?? 'Unnamed yarn',
    colorway: s.colorway_name ?? first.colorway ?? '',
    dyeLot: s.dye_lot ?? '',
    location: s.location ?? '',
    status: s.stash_status?.name ?? 'In stash',
    skeins: n(left.skeins),
    yards: n(left.total_yards),
    grams: n(left.total_grams),
    imageUrl: photo(s.first_photo),
    url: `${SITE}/people/${username}/stash/${s.permalink}`,
    weight: detail?.yarn_weight_name ?? detail?.personal_yarn_weight?.name ?? detail?.yarn?.yarn_weight?.name ?? undefined,
    fibers: fibersOf((detail?.yarn?.yarn_fibers ?? []).map((f: Rec) => ({ name: f.fiber_type?.name ?? '', percentage: f.percentage })).filter((f: { name: string }) => f.name), s.name ?? ''),
    colorFamily: colorFamily(s.color_family_name ?? detail?.color_family_name, s.colorway_name ?? first.colorway ?? '') || undefined,
    ravelryUpdatedAt: detail ? s.updated_at : undefined,
  }
}

export const mapFiles = (volume: Rec): PatternFile[] =>
  (volume.volume_attachments ?? [])
    .filter((a: Rec) => a.product_attachment_id && (a.content_type === 'application/pdf' || /\.pdf$/i.test(a.filename ?? '')))
    .map((a: Rec) => ({ id: a.product_attachment_id, filename: a.filename ?? 'pattern.pdf' }))

export function mapVolume(v: Rec, username: string, info: PatternInfo, files?: PatternFile[]): Pattern {
  const found = v.pattern_id ? info[v.pattern_id] : undefined
  const link = found?.permalink
  return {
    key: `v${v.id}`,
    source: 'library',
    patternId: v.pattern_id ?? undefined,
    title: v.title ?? 'Untitled',
    author: v.author_name ?? '',
    imageUrl: photo(v.first_photo) ?? v.cover_image_url ?? undefined,
    url: link ? `${SITE}/patterns/library/${link}` : `${SITE}/people/${username}/library`,
    yardsMin: found?.yardsMin,
    yardsMax: found?.yardsMax,
    weight: found?.weight,
    type: found?.type,
    subtype: found?.subtype,
    ...(files?.length ? { files } : {}),
  }
}

export function mapQueued(q: Rec, username: string, info: PatternInfo): Pattern {
  const found = q.pattern_id ? info[q.pattern_id] : undefined
  const link = found?.permalink
  return {
    key: `q${q.id}`,
    source: 'queue',
    patternId: q.pattern_id ?? undefined,
    title: q.short_pattern_name ?? q.pattern_name ?? q.name ?? 'Untitled',
    author: q.pattern_author_name ?? '',
    imageUrl: photo(q.best_photo),
    url: link ? `${SITE}/patterns/library/${link}` : `${SITE}/people/${username}/queue`,
    yardsMin: found?.yardsMin,
    yardsMax: found?.yardsMax,
    weight: found?.weight,
    type: found?.type,
    subtype: found?.subtype,
  }
}

const gauge = (p: Rec): string => {
  if (!p.gauge) return ''
  const rows = p.row_gauge ? ` and ${p.row_gauge} rows` : ''
  const over = p.gauge_divisor ? ` = ${p.gauge_divisor}in` : ''
  return `${p.gauge} sts${rows}${over}${p.gauge_pattern ? ` in ${p.gauge_pattern}` : ''}`
}

/** A new local project from a Ravelry project's detail record. */
export function mapProject(p: Rec, info: PatternInfo): Project {
  const yarns: ProjectYarn[] = (p.packs ?? []).map((k: Rec) => ({
    stashId: k.stash_id ?? undefined,
    name: k.yarn_name ?? k.personal_name ?? 'Yarn',
    colorway: k.colorway ?? '',
  }))
  const found = p.pattern_id ? info[p.pattern_id] : undefined
  const link = found?.permalink
  return {
    ...blankProject(),
    name: p.name ?? 'Untitled',
    pattern: p.pattern_name ?? p.personal_source_name ?? '',
    status: mapStatus(p.status_name),
    recipient: p.made_for ?? '',
    deadline: typeof p.finish_by === 'string' ? p.finish_by.replace(/\//g, '-') : '',
    size: p.size ?? '',
    gauge: gauge(p),
    notes: p.notes ?? '',
    ravelryId: p.id,
    coverUrl: photo(p.first_photo ?? p.photos?.[0]),
    patternUrl: link ? `${SITE}/patterns/library/${link}` : undefined,
    needles: (p.needle_sizes ?? []).map((s: Rec) => String(s.name).replace(/\s+/g, ' ')).join(', '),
    yarns,
    patternYardsMin: found?.yardsMin,
    patternYardsMax: found?.yardsMax,
  }
}

// ---- Talking to Ravelry ----

async function get(c: Connection, path: string): Promise<Rec> {
  let res: Response
  try {
    res = await fetch(`${API}/${path}`, { headers: { Authorization: 'Basic ' + btoa(`${c.apiUser}:${c.apiPassword}`) } })
  } catch {
    throw new Error('Could not reach Ravelry. Check your internet connection.')
  }
  if (res.status === 401) throw new Error('Ravelry did not accept the API username and password.')
  if (res.status === 403) throw new Error('Ravelry refused access. The keys must be the "Basic Auth: personal" type, and the Ravelry username must be yours.')
  if (res.status === 404) throw new Error('Ravelry could not find that username.')
  if (!res.ok) throw new Error(`Ravelry returned an error (${res.status}).`)
  return res.json()
}

async function getAll(c: Connection, path: string, field: string): Promise<Rec[]> {
  const out: Rec[] = []
  for (let page = 1; ; page++) {
    const d = await get(c, `${path}${path.includes('?') ? '&' : '?'}page_size=100&page=${page}`)
    out.push(...(d[field] ?? []))
    if (!d.paginator || page >= d.paginator.last_page) return out
  }
}

async function getPatternInfo(c: Connection, ids: number[]): Promise<PatternInfo> {
  const out: PatternInfo = {}
  const unique = [...new Set(ids)]
  for (let i = 0; i < unique.length; i += 50) {
    const d = await get(c, `patterns.json?ids=${unique.slice(i, i + 50).join('+')}`)
    for (const [id, p] of Object.entries<Rec>(d.patterns ?? {})) {
      if (!p) continue
      // The category is a chain from the specific name up through its parents.
      const chain: string[] = []
      for (let c = p.pattern_categories?.[0]; c?.name; c = c.parent) chain.push(c.name)
      out[Number(id)] = { permalink: p.permalink ?? undefined, yardsMin: n(p.yardage) || undefined, yardsMax: n(p.yardage_max) || undefined, weight: p.yarn_weight?.name ?? undefined, ...typeOf(chain) }
    }
  }
  return out
}

export interface SyncResult { patterns: number; queued: number; yarns: number; projectsAdded: number; projectsKept: number }

/** Copy the library, queue, stash and projects from Ravelry. Nothing is written to Ravelry.
 *  Patterns and yarn are replaced with Ravelry's current list. Projects already in the app are left untouched. */
export async function syncFromRavelry(c: Connection, progress: (msg: string) => void = () => {}): Promise<SyncResult> {
  const u = encodeURIComponent(c.username)
  progress('Checking connection…')
  await get(c, `people/${u}.json`)
  progress('Reading your pattern library…')
  const volumes = await getAll(c, `people/${u}/library/search.json`, 'volumes')
  const queue = await getAll(c, `people/${u}/queue/list.json`, 'queued_projects')
  // Which PDFs each library entry has. Entries already looked up on this device are not asked for again.
  progress('Finding your pattern PDFs…')
  const before = new Map((await db.patterns.toArray()).map((p) => [p.key, p.files]))
  const files = new Map<number, PatternFile[]>()
  const todo = volumes.filter((v) => v.has_downloads && !before.get(`v${v.id}`))
  for (const v of volumes) { const known = before.get(`v${v.id}`); if (known) files.set(v.id, known) }
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let v = todo.pop(); v; v = todo.pop()) {
      try { files.set(v.id, mapFiles((await get(c, `volumes/${v.id}.json`)).volume ?? {})) } catch { /* the entry still imports, without its PDF link */ }
    }
  }))
  progress('Reading your stash…')
  const stash = await getAll(c, `people/${u}/stash/list.json`, 'stash')
  // Weight and fiber live on each entry's own record. Entries unchanged since the last lookup are reused.
  progress('Reading yarn weights and fibers…')
  const known = new Map((await db.yarns.toArray()).map((y) => [y.id, y]))
  const details = new Map<number, Rec>()
  const lookups = stash.filter((x) => known.get(x.id)?.ravelryUpdatedAt !== x.updated_at)
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let x = lookups.pop(); x; x = lookups.pop()) {
      try { details.set(x.id, (await get(c, `people/${u}/stash/${x.id}.json`)).stash ?? {}) } catch { /* listed without weight and fiber */ }
    }
  }))
  const toYarn = (x: Rec): Yarn => {
    const detail = details.get(x.id), prior = known.get(x.id)
    const y = mapYarn(x, c.username, detail)
    return detail || !prior ? y : { ...y, weight: prior.weight, fibers: prior.fibers, colorFamily: y.colorFamily ?? prior.colorFamily, ravelryUpdatedAt: prior.ravelryUpdatedAt }
  }
  progress('Reading your projects…')
  const list = await getAll(c, `projects/${u}/list.json`, 'projects')

  const existing = await db.projects.toArray()
  const have = new Set(existing.map((p) => p.ravelryId).filter(Boolean))
  const fresh = list.filter((p) => !have.has(p.id))
  const projectDetails: Rec[] = []
  for (const p of fresh) projectDetails.push((await get(c, `projects/${u}/${p.id}.json`)).project)

  progress('Looking up pattern links…')
  const ids = [...volumes, ...queue, ...list].map((x) => x.pattern_id).filter(Boolean)
  const permalinks = await getPatternInfo(c, ids)
  // Imported projects from before yardage was read: fill in the pattern's range, nothing else.
  const patternOf = new Map(list.map((p) => [p.id, p.pattern_id]))
  const backfill = existing.filter((p) => p.ravelryId && p.patternYardsMin === undefined && p.patternYardsMax === undefined)
    .map((p) => ({ id: p.id!, found: permalinks[patternOf.get(p.ravelryId!)] ?? {} }))
    .filter((x) => x.found?.yardsMin || x.found?.yardsMax)

  const patterns = [...volumes.map((v) => mapVolume(v, c.username, permalinks, files.get(v.id))), ...queue.map((q) => mapQueued(q, c.username, permalinks))]
  const yarns = stash.map(toYarn)
  progress('Saving…')
  await db.transaction('rw', db.patterns, db.yarns, db.projects, async () => {
    await db.patterns.clear(); await db.patterns.bulkPut(patterns)
    await db.yarns.clear(); await db.yarns.bulkPut(yarns)
    await db.projects.bulkAdd(projectDetails.map((p) => mapProject(p, permalinks)))
    for (const x of backfill) await db.projects.update(x.id, { patternYardsMin: x.found.yardsMin, patternYardsMax: x.found.yardsMax })
  })
  localStorage.setItem('ravelry-last-sync', new Date().toISOString())
  return { patterns: volumes.length, queued: queue.length, yarns: yarns.length, projectsAdded: projectDetails.length, projectsKept: list.length - fresh.length }
}
