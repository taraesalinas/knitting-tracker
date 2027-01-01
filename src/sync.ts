import { db, loadTombstones, onLocalChange, saveTombstones, withoutTracking, type Photo, type Project, type ProjectFile, type Session, type Tool } from './db'
import { checkAccess, deleteFile, getFile, GitHubError, listDir, putFile, type SyncConfig } from './github'
import { emptyDoc, mergeDocs, sameDoc, type SyncDoc } from './syncMerge'

const CONFIG = 'sync-config'
const DATA = 'data.json'
const photoFile = (sid: string) => `${sid}.jpg`
/** Documents larger than this stay on the device they were added on. */
export const MAX_SYNC_FILE = 25 * 1024 * 1024

export function loadSyncConfig(): SyncConfig | null {
  try {
    const c = JSON.parse(localStorage.getItem(CONFIG) ?? 'null')
    return c && c.owner && c.repo && c.token ? c : null
  } catch { return null }
}
export const saveSyncConfig = (c: SyncConfig) => localStorage.setItem(CONFIG, JSON.stringify(c))
export const clearSyncConfig = () => localStorage.removeItem(CONFIG)

// ---- This device's data in the shared shape ----

async function localDoc(): Promise<SyncDoc> {
  const [projects, sessions, photos, tools, patterns, yarns, files] = await Promise.all([
    db.projects.toArray(), db.sessions.toArray(), db.photos.toArray(), db.tools.toArray(), db.patterns.toArray(), db.yarns.toArray(), db.files.toArray(),
  ])
  const sidOf = new Map(projects.map((p) => [p.id!, p.sid!]))
  const syncedAt = Date.parse(localStorage.getItem('ravelry-last-sync') ?? '')
  return {
    version: 1,
    projects: projects.map(({ id: _id, ...p }) => ({ ...p, sid: p.sid! })),
    sessions: sessions.filter((s) => sidOf.has(s.projectId))
      .map((s) => ({ sid: s.sid!, updatedAt: s.updatedAt!, projectSid: sidOf.get(s.projectId)!, start: s.start, end: s.end })),
    photos: photos.filter((p) => sidOf.has(p.projectId))
      .map((p) => ({ sid: p.sid!, updatedAt: p.updatedAt!, projectSid: sidOf.get(p.projectId)!, takenAt: p.takenAt })),
    tools: tools.map((t) => ({
      sid: t.sid!, updatedAt: t.updatedAt!, projectSid: t.projectId === null ? null : sidOf.get(t.projectId) ?? null,
      name: t.name, kind: t.kind, size: t.size, place: t.place, loanedTo: t.loanedTo,
    })),
    files: files.filter((f) => sidOf.has(f.projectId) && f.blob.size <= MAX_SYNC_FILE)
      .map((f) => ({ sid: f.sid!, updatedAt: f.updatedAt!, projectSid: sidOf.get(f.projectId)!, name: f.name, type: f.type, addedAt: f.addedAt })),
    tombstones: loadTombstones(),
    ...(Number.isFinite(syncedAt) && (patterns.length || yarns.length) ? { ravelry: { syncedAt, patterns, yarns } } : {}),
  }
}

/** Bring this device in line with the merged data. A record edited here while the sync was running is newer and is left alone. */
async function applyDoc(doc: SyncDoc, blobs: Map<string, Blob>) {
  await withoutTracking(() => db.transaction('rw', [db.projects, db.sessions, db.photos, db.tools, db.patterns, db.yarns, db.files], async () => {
    const idOf = new Map<string, number>()
    const reconcile = async <L extends { id?: number; sid?: string; updatedAt?: number }, R extends { sid: string; updatedAt: number }>(
      table: { toArray(): Promise<L[]>; put(r: L): Promise<number>; delete(id: number): Promise<void> },
      remote: R[], toLocal: (r: R) => L | null, onId?: (sid: string, id: number) => void,
    ) => {
      const local = new Map((await table.toArray()).map((r) => [r.sid!, r]))
      const wanted = new Set(remote.map((r) => r.sid))
      for (const r of remote) {
        const mine = local.get(r.sid)
        let id = mine?.id
        if (!mine || r.updatedAt > (mine.updatedAt ?? 0)) {
          const row = toLocal(r)
          if (row) id = await table.put(mine ? { ...row, id: mine.id } : row)
        }
        if (id !== undefined) onId?.(r.sid, id)
      }
      for (const [sid, mine] of local) {
        if (!wanted.has(sid) && doc.tombstones[sid] >= (mine.updatedAt ?? 0)) await table.delete(mine.id!)
      }
    }
    await reconcile<Project, SyncDoc['projects'][number]>(db.projects, doc.projects, (p) => ({ ...p }), (sid, id) => idOf.set(sid, id))
    await reconcile<Session, SyncDoc['sessions'][number]>(db.sessions, doc.sessions, ({ projectSid, ...s }) =>
      idOf.has(projectSid) ? { ...s, projectId: idOf.get(projectSid)! } : null)
    await reconcile<Tool, SyncDoc['tools'][number]>(db.tools, doc.tools, ({ projectSid, ...t }) =>
      ({ ...t, projectId: projectSid ? idOf.get(projectSid) ?? null : null }))
    const existing = new Map((await db.photos.toArray()).map((p) => [p.sid!, p]))
    await reconcile<Photo, SyncDoc['photos'][number]>(db.photos, doc.photos, ({ projectSid, ...p }) => {
      const blob = existing.get(p.sid)?.blob ?? blobs.get(p.sid)
      return blob && idOf.has(projectSid) ? { ...p, projectId: idOf.get(projectSid)!, blob } : null
    })
    const keptFiles = new Map((await db.files.toArray()).map((f) => [f.sid!, f]))
    // A document too large to sync is not in the merged copy; it stays here all the same.
    const tooLarge = [...keptFiles.values()].filter((f) => f.blob.size > MAX_SYNC_FILE && !doc.tombstones[f.sid!]).map((f) => f.sid!)
    await reconcile<ProjectFile, SyncDoc['files'][number]>(
      { toArray: async () => (await db.files.toArray()).filter((f) => !tooLarge.includes(f.sid!)), put: (r) => db.files.put(r), delete: (id) => db.files.delete(id) },
      doc.files, ({ projectSid, ...f }) => {
        const blob = keptFiles.get(f.sid)?.blob ?? blobs.get(f.sid)
        return blob && idOf.has(projectSid) ? { ...f, projectId: idOf.get(projectSid)!, blob } : null
      })

    const mine = Date.parse(localStorage.getItem('ravelry-last-sync') ?? '') || 0
    if (doc.ravelry && doc.ravelry.syncedAt > mine) {
      await db.patterns.clear(); await db.patterns.bulkPut(doc.ravelry.patterns)
      await db.yarns.clear(); await db.yarns.bulkPut(doc.ravelry.yarns)
      localStorage.setItem('ravelry-last-sync', new Date(doc.ravelry.syncedAt).toISOString())
    }
  }))
  saveTombstones({ ...loadTombstones(), ...doc.tombstones })
}

/** One full round: fetch the saved copy, merge, update this device, upload photos and the merged copy. */
async function syncOnce(c: SyncConfig): Promise<void> {
  const [root, photoFiles, docFiles] = await Promise.all([listDir(c, ''), listDir(c, 'photos'), listDir(c, 'files')])
  const remote: SyncDoc = root[DATA] ? { ...emptyDoc(), ...JSON.parse(await (await getFile(c, DATA)).text()) } : emptyDoc()
  const local = await localDoc()
  const merged = mergeDocs(local, remote)

  // Photos this device is missing. One that cannot be fetched is skipped and picked up next time.
  const have = new Set((await db.photos.toArray()).map((p) => p.sid))
  const blobs = new Map<string, Blob>()
  for (const p of merged.photos) {
    if (have.has(p.sid) || !photoFiles[photoFile(p.sid)]) continue
    try { blobs.set(p.sid, new Blob([await getFile(c, `photos/${photoFile(p.sid)}`)], { type: 'image/jpeg' })) } catch (e) {
      if (e instanceof GitHubError && e.status === 0) throw e
    }
  }
  const haveFiles = new Set((await db.files.toArray()).map((f) => f.sid))
  for (const f of merged.files) {
    if (haveFiles.has(f.sid) || !docFiles[f.sid]) continue
    try { blobs.set(f.sid, new Blob([await getFile(c, `files/${f.sid}`)], { type: f.type })) } catch (e) {
      if (e instanceof GitHubError && e.status === 0) throw e
    }
  }
  await applyDoc(merged, blobs)

  // Photos the repository is missing, then photos deleted on some device.
  const localPhotos = new Map((await db.photos.toArray()).map((p) => [p.sid!, p]))
  for (const p of merged.photos) {
    const mine = localPhotos.get(p.sid)
    if (mine && !photoFiles[photoFile(p.sid)]) await putFile(c, `photos/${photoFile(p.sid)}`, mine.blob, 'Add photo')
  }
  for (const [name, sha] of Object.entries(photoFiles)) {
    if (merged.tombstones[name.replace(/\.jpg$/, '')]) await deleteFile(c, `photos/${name}`, sha)
  }
  const localFiles = new Map((await db.files.toArray()).map((f) => [f.sid!, f]))
  for (const f of merged.files) {
    const mine = localFiles.get(f.sid)
    if (mine && !docFiles[f.sid]) await putFile(c, `files/${f.sid}`, mine.blob, `Add ${f.name}`)
  }
  for (const [name, sha] of Object.entries(docFiles)) {
    if (merged.tombstones[name]) await deleteFile(c, `files/${name}`, sha)
  }

  if (!root[DATA] || !sameDoc(merged, remote)) {
    await putFile(c, DATA, new Blob([JSON.stringify(merged)], { type: 'application/json' }), 'Sync knitting data', root[DATA])
  }
}

// ---- Scheduling and status ----

export interface SyncStatus { state: 'off' | 'idle' | 'syncing' | 'error'; lastSynced?: number; error?: string }
let status: SyncStatus = { state: loadSyncConfig() ? 'idle' : 'off', lastSynced: Number(localStorage.getItem('sync-last')) || undefined }
const listeners = new Set<() => void>()
const setStatus = (s: SyncStatus) => { status = s; listeners.forEach((l) => l()) }
export const getSyncStatus = () => status
export const subscribeSync = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

let running: Promise<void> | null = null
let again = false
let timer: ReturnType<typeof setTimeout> | undefined

/** Sync now. Calls made while a sync is running are folded into one follow-up round. */
export function syncNow(): Promise<void> {
  const c = loadSyncConfig()
  if (!c) { setStatus({ state: 'off' }); return Promise.resolve() }
  if (running) { again = true; return running }
  setStatus({ ...status, state: 'syncing', error: undefined })
  running = (async () => {
    try {
      for (let attempt = 0; ; attempt++) {
        try { again = false; await syncOnce(c); if (!again) break } catch (e) {
          // The other device saved in the meantime: start over from its copy.
          const conflict = e instanceof GitHubError && (e.status === 409 || e.status === 422)
          if (!conflict || attempt >= 3) throw e
        }
      }
      const now = Date.now()
      localStorage.setItem('sync-last', String(now))
      setStatus({ state: 'idle', lastSynced: now })
    } catch (e) {
      setStatus({ ...status, state: 'error', error: e instanceof Error ? e.message : 'Sync failed.' })
    } finally { running = null }
  })()
  return running
}

/** First connection: check the repository and token before saving them. */
export async function connectSync(c: SyncConfig) {
  await checkAccess(c)
  saveSyncConfig(c)
  await syncNow()
}

export function disconnectSync() {
  clearSyncConfig()
  setStatus({ state: 'off' })
}

/** Sync when the app opens or comes back into view, and a few seconds after each change. */
export function startAutoSync() {
  onLocalChange(() => {
    if (!loadSyncConfig()) return
    clearTimeout(timer)
    timer = setTimeout(syncNow, 4000)
  })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow() })
  window.addEventListener('online', () => syncNow())
  syncNow()
}
