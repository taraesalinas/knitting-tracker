import type { Pattern, Project, Yarn } from './db'

/** The shape of the file kept in the sync repository. References between records use shared ids. */
export type RProject = Omit<Project, 'id'> & { sid: string }
export interface RSession { sid: string; updatedAt: number; projectSid: string; start: number; end: number | null }
export interface RPhoto { sid: string; updatedAt: number; projectSid: string; takenAt: number }
export interface RFile { sid: string; updatedAt: number; projectSid: string; name: string; type: string; addedAt: number }
export interface RTool { sid: string; updatedAt: number; projectSid: string | null; name: string; kind: string; size: string; place: string; loanedTo: string }
export interface RavelryCopy { syncedAt: number; patterns: Pattern[]; yarns: Yarn[] }

export interface SyncDoc {
  version: 1
  projects: RProject[]
  sessions: RSession[]
  photos: RPhoto[]
  tools: RTool[]
  /** Documents kept with projects. Their contents are separate files in the repository. */
  files: RFile[]
  /** Deleted records: shared id to time of deletion. */
  tombstones: Record<string, number>
  ravelry?: RavelryCopy
}

export const emptyDoc = (): SyncDoc => ({ version: 1, projects: [], sessions: [], photos: [], tools: [], files: [], tombstones: {} })

function mergeList<T extends { sid: string; updatedAt: number }>(a: T[], b: T[], tombstones: Record<string, number>): T[] {
  const bySid = new Map<string, T>()
  for (const r of [...a, ...b]) {
    const seen = bySid.get(r.sid)
    if (!seen || r.updatedAt > seen.updatedAt) bySid.set(r.sid, r)
  }
  return [...bySid.values()]
    .filter((r) => !(tombstones[r.sid] >= r.updatedAt))
    .sort((x, y) => (x.sid < y.sid ? -1 : 1))
}

/** Combine two copies of the data. For each record the most recently saved copy wins,
 *  and a deletion wins over any save made before it. The result is the same whichever way round the copies are given. */
export function mergeDocs(a: SyncDoc, b: SyncDoc): SyncDoc {
  const tombstones: Record<string, number> = { ...a.tombstones }
  for (const [sid, at] of Object.entries(b.tombstones)) tombstones[sid] = Math.max(tombstones[sid] ?? 0, at)

  const projects = mergeList(a.projects, b.projects, tombstones)
  const alive = new Set(projects.map((p) => p.sid))
  // Time and photos logged on one device for a project deleted on another go with the project.
  const dropOrphans = <T extends { sid: string; updatedAt: number; projectSid: string }>(list: T[]) =>
    list.filter((r) => {
      if (alive.has(r.projectSid)) return true
      tombstones[r.sid] = Math.max(tombstones[r.sid] ?? 0, r.updatedAt)
      return false
    })
  const sessions = dropOrphans(mergeList(a.sessions, b.sessions, tombstones))
  const photos = dropOrphans(mergeList(a.photos, b.photos, tombstones))
  const files = dropOrphans(mergeList(a.files ?? [], b.files ?? [], tombstones))
  const tools = mergeList(a.tools, b.tools, tombstones).map((t) => (t.projectSid && !alive.has(t.projectSid) ? { ...t, projectSid: null } : t))

  const ravelry = !b.ravelry ? a.ravelry : !a.ravelry ? b.ravelry : b.ravelry.syncedAt > a.ravelry.syncedAt ? b.ravelry : a.ravelry
  const sortedTombstones = Object.fromEntries(Object.entries(tombstones).sort(([x], [y]) => (x < y ? -1 : 1)))
  return { version: 1, projects, sessions, photos, tools, files, tombstones: sortedTombstones, ...(ravelry ? { ravelry } : {}) }
}

/** Order-independent comparison, used to decide whether anything needs uploading. */
export function sameDoc(a: SyncDoc, b: SyncDoc): boolean {
  const canon = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(canon)
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, x]) => [k, canon(x)]))
      : v
  const norm = (d: SyncDoc) => JSON.stringify(canon(mergeDocs(d, emptyDoc())))
  return norm(a) === norm(b)
}
