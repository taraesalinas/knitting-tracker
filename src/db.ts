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
}

/** Work that is not counted in rows: blocking, seaming, weaving in ends. */
export interface Step {
  id: string
  name: string
  done: boolean
  minutes?: number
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
}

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
}

export interface Session {
  id?: number
  projectId: number
  start: number
  end: number | null
}

export interface Photo {
  id?: number
  projectId: number
  blob: Blob
  takenAt: number
}

export const TOOL_KINDS = ['Circular needle', 'DPNs', 'Straight needles', 'Interchangeable tip', 'Cable', 'Crochet hook', 'Notion'] as const

export interface Tool {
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
  }
}

export const db = new KnitDB()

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
  await db.transaction('rw', db.projects, db.sessions, db.photos, db.tools, async () => {
    await db.sessions.where('projectId').equals(id).delete()
    await db.photos.where('projectId').equals(id).delete()
    await db.tools.where('projectId').equals(id).modify({ projectId: null })
    await db.projects.delete(id)
  })
}
