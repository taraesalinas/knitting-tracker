import Dexie, { type Table } from 'dexie'

export const STATUSES = ['In progress', 'Finishing', 'Hibernating', 'Planned', 'Done', 'Frogged'] as const
export type Status = (typeof STATUSES)[number]

/** A stretch of the pattern worked in rows or rounds. Stitch counts are optional;
 *  when given, progress is weighted by stitches so growing rows count for more. */
export interface Section {
  id: string
  name: string
  rows: number
  rowsDone: number
  stStart?: number
  stEnd?: number
  /** Anything that applies to the whole section. */
  notes?: string
  /** Row-by-row instructions. When present, `rows` is worked out from them. */
  steps?: RowStep[]
  /** How many times the steps are worked, for cable and lace repeats. */
  repeats?: number
  /** Keys of the project colors used in this section. */
  colors?: string[]
  chart?: Chart
}

/** One line of the pattern covering one or more rows, e.g. "Rows 3-6: knit". */
export interface RowStep {
  id: string
  rows: number
  text: string
  colors?: string[]
}

/** A colorwork or cable chart. `cells[0]` is the top line as drawn; row 1 of the knitting is the bottom line.
 *  A cell holds a project color key, a stitch symbol, or nothing. */
export interface Chart {
  cols: number
  cells: string[][]
}

/** A color the pattern names (MC, CC1, A…) and what you are using for it. */
export interface ColorKey {
  key: string
  name: string
  hex: string
  /** Position in the project's yarn list, when assigned. */
  yarn?: number
}

/** Work that is not counted in rows: blocking, seaming, weaving in ends. */
export interface Step {
  id: string
  name: string
  done: boolean
  minutes?: number
}

/** Fields the sync uses. Filled in automatically whenever a record is saved. */
export interface Synced {
  /** Identity shared by every device; the numeric id is local to one browser. */
  sid?: string
  updatedAt?: number
}

export interface Project {
  id?: number
  name: string
  pattern: string
  status: Status
  recipient: string
  deadline: string
  size: string
  gauge: string
  stoppedAt: string
  notes: string
  sections: Section[]
  steps: Step[]
  createdAt: number
  updatedAt: number
  sid?: string
  /** Set on projects imported from Ravelry. */
  ravelryId?: number
  coverUrl?: string
  patternUrl?: string
  needles?: string
  yarns?: ProjectYarn[]
  /** Yardage the pattern calls for in your size, typed in by you. */
  yardsNeeded?: number
  /** Yardage range from the Ravelry pattern page, across all sizes. */
  patternYardsMin?: number
  patternYardsMax?: number
  colors?: ColorKey[]
}

/** Yarn used on a project; `stashId` points at a stash entry when there is one. */
export interface ProjectYarn {
  stashId?: number
  name: string
  colorway: string
  /** Yards set aside for this project. Falls back to what the stash entry holds. */
  yardsHave?: number
  /** Yards not yet knitted, as last measured. */
  yardsLeft?: number
}

/** A pattern from the Ravelry library or queue. */
export interface Pattern {
  key: string
  source: 'library' | 'queue'
  patternId?: number
  title: string
  author: string
  imageUrl?: string
  url: string
  yardsMin?: number
  yardsMax?: number
  /** Yarn weight the pattern calls for, e.g. Fingering. */
  weight?: string
  /** Kind of item, e.g. Hat, Sweater, Socks; and its finer name, e.g. Cardigan. */
  type?: string
  subtype?: string
  /** PDFs attached to this library entry on Ravelry. */
  files?: PatternFile[]
}

export interface PatternFile {
  id: number
  filename: string
}

/** Ravelry's own download page for a library PDF. It needs you to be signed in to Ravelry in the browser. */
export const ravelryDownloadUrl = (f: PatternFile) => `https://www.ravelry.com/download/${f.id}/checkout`

/** A stash entry from Ravelry. */
export interface Yarn {
  id: number
  name: string
  colorway: string
  dyeLot: string
  location: string
  status: string
  skeins?: number
  yards?: number
  grams?: number
  imageUrl?: string
  url: string
  /** Ravelry weight name, e.g. Fingering, DK, Worsted. */
  weight?: string
  /** Fibers, most plentiful first. */
  fibers?: string[]
  colorFamily?: string
  /** Ravelry's last-changed stamp, used to avoid looking the entry up again. */
  ravelryUpdatedAt?: string
}

export interface Session extends Synced {
  id?: number
  projectId: number
  start: number
  end: number | null
}

export interface Photo extends Synced {
  id?: number
  projectId: number
  blob: Blob
  takenAt: number
}

/** A document kept with a project, such as the pattern PDF. */
export interface ProjectFile extends Synced {
  id?: number
  projectId: number
  name: string
  type: string
  blob: Blob
  addedAt: number
}

export const TOOL_KINDS = ['Circular needle', 'DPNs', 'Straight needles', 'Interchangeable tip', 'Cable', 'Crochet hook', 'Notion'] as const

export interface Tool extends Synced {
  id?: number
  name: string
  kind: string
  size: string
  place: string
  projectId: number | null
  loanedTo: string
}

class KnitDB extends Dexie {
  projects!: Table<Project, number>
  sessions!: Table<Session, number>
  photos!: Table<Photo, number>
  tools!: Table<Tool, number>
  patterns!: Table<Pattern, string>
  yarns!: Table<Yarn, number>
  files!: Table<ProjectFile, number>
  constructor() {
    super('knitting-tracker')
    this.version(1).stores({
      projects: '++id, status',
      sessions: '++id, projectId',
      photos: '++id, projectId',
      tools: '++id, projectId',
    })
    this.version(2).stores({
      projects: '++id, status, ravelryId',
      patterns: 'key, source',
      yarns: 'id',
    })
    this.version(3).stores({
      projects: '++id, status, ravelryId, sid',
      sessions: '++id, projectId, sid',
      photos: '++id, projectId, sid',
      tools: '++id, projectId, sid',
    }).upgrade(async (tx) => {
      const now = Date.now()
      for (const name of SYNCED_TABLES) {
        if (name === 'files') continue // added in a later version
        await tx.table(name).toCollection().modify((r: Synced) => { r.sid ??= crypto.randomUUID(); r.updatedAt ??= now })
      }
    })
    this.version(4).stores({ files: '++id, projectId, sid' })
  }
}

export const SYNCED_TABLES = ['projects', 'sessions', 'photos', 'tools', 'files'] as const

export const db = new KnitDB()

// ---- Change tracking for sync ----
// Every save is stamped with a shared id and a time, and every delete leaves a marker,
// so two devices can work out which copy of a record is newer.

const TOMBSTONES = 'sync-tombstones'
export function loadTombstones(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(TOMBSTONES) ?? '{}') } catch { return {} }
}
export const saveTombstones = (t: Record<string, number>) => localStorage.setItem(TOMBSTONES, JSON.stringify(t))

let tracking = true
let onChange: () => void = () => {}
export const onLocalChange = (fn: () => void) => { onChange = fn }

/** Run a bulk write (applying synced data, restoring a backup) without stamping it as a local edit. */
export async function withoutTracking<T>(fn: () => Promise<T>): Promise<T> {
  tracking = false
  try { return await fn() } finally { tracking = true }
}

for (const name of SYNCED_TABLES) {
  const table = db[name] as Table<Synced, number>
  table.hook('creating', (_key, obj) => {
    obj.sid ??= crypto.randomUUID()
    if (tracking) { obj.updatedAt = Date.now(); onChange() } else obj.updatedAt ??= Date.now()
  })
  table.hook('updating', () => {
    if (!tracking) return undefined
    onChange()
    return { updatedAt: Date.now() }
  })
  table.hook('deleting', (_key, obj) => {
    if (!tracking || !obj?.sid) return
    saveTombstones({ ...loadTombstones(), [obj.sid]: Date.now() })
    onChange()
  })
}

export const uid = () => crypto.randomUUID()

export function blankProject(): Project {
  const now = Date.now()
  return {
    name: 'New project', pattern: '', status: 'In progress', recipient: '', deadline: '',
    size: '', gauge: '', stoppedAt: '', notes: '', sections: [], steps: [],
    createdAt: now, updatedAt: now,
  }
}

export function newProject(from: Partial<Project> = {}): Promise<number> {
  return db.projects.add({ ...blankProject(), ...from })
}

export function saveProject(id: number, changes: Partial<Project>) {
  return db.projects.update(id, { ...changes, updatedAt: Date.now() })
}

/** Apply a change to the stored project itself, so quick successive edits never overwrite each other. */
export function mutateProject(id: number, change: (p: Project) => void) {
  return db.projects.where(':id').equals(id).modify((p) => { change(p); p.updatedAt = Date.now() })
}

/** Start timing a project. Only one timer runs at a time. */
export async function startTimer(projectId: number) {
  await stopTimers()
  await db.sessions.add({ projectId, start: Date.now(), end: null })
}

export async function stopTimers() {
  const now = Date.now()
  await db.sessions.filter((s) => s.end === null).modify({ end: now })
}

export async function deleteProject(id: number) {
  await db.transaction('rw', [db.projects, db.sessions, db.photos, db.tools, db.files], async () => {
    await db.files.where('projectId').equals(id).delete()
    await db.sessions.where('projectId').equals(id).delete()
    await db.photos.where('projectId').equals(id).delete()
    await db.tools.where('projectId').equals(id).modify({ projectId: null })
    await db.projects.delete(id)
  })
}
