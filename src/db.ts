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
  constructor() {
    super('knitting-tracker')
    this.version(1).stores({
      projects: '++id, status',
      sessions: '++id, projectId',
      photos: '++id, projectId',
      tools: '++id, projectId',
    })
  }
}

export const db = new KnitDB()

export const uid = () => crypto.randomUUID()

export async function newProject(): Promise<number> {
  const now = Date.now()
  return db.projects.add({
    name: 'New project', pattern: '', status: 'In progress', recipient: '', deadline: '',
    size: '', gauge: '', stoppedAt: '', notes: '', sections: [], steps: [],
    createdAt: now, updatedAt: now,
  })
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
