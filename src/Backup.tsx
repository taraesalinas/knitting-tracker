import { useState } from 'react'
import { db } from './db'

const toDataUrl = (b: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader()
  r.onload = () => res(r.result as string)
  r.onerror = () => rej(r.error)
  r.readAsDataURL(b)
})

export async function exportAll(): Promise<string> {
  const photos = await Promise.all((await db.photos.toArray()).map(async (p) => ({ ...p, blob: await toDataUrl(p.blob) })))
  return JSON.stringify({
    app: 'knitting-tracker', version: 1, exportedAt: new Date().toISOString(),
    projects: await db.projects.toArray(), sessions: await db.sessions.toArray(), tools: await db.tools.toArray(), photos,
  })
}

export async function importAll(text: string) {
  const data = JSON.parse(text)
  if (data.app !== 'knitting-tracker' || !Array.isArray(data.projects)) throw new Error('This is not a Knitting Tracker backup file.')
  const photos = await Promise.all((data.photos ?? []).map(async (p: any) => ({ ...p, blob: await (await fetch(p.blob)).blob() })))
  await db.transaction('rw', db.projects, db.sessions, db.photos, db.tools, async () => {
    await Promise.all([db.projects.clear(), db.sessions.clear(), db.photos.clear(), db.tools.clear()])
    await db.projects.bulkAdd(data.projects)
    await db.sessions.bulkAdd(data.sessions ?? [])
    await db.tools.bulkAdd(data.tools ?? [])
    await db.photos.bulkAdd(photos)
  })
}

export default function Backup() {
  const [msg, setMsg] = useState('')
  const download = async () => {
    const url = URL.createObjectURL(new Blob([await exportAll()], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `knitting-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    setMsg('Backup downloaded.')
  }
  const restore = async (file?: File) => {
    if (!file || !confirm('Replace everything in the app with this backup?')) return
    try { await importAll(await file.text()); setMsg('Backup restored.') }
    catch (e) { setMsg(`Could not restore: ${(e as Error).message}`) }
  }
  return (
    <>
      <header className="top"><h1>Backup</h1></header>
      <div className="card">
        <p>Your projects, photos and tools are stored in this browser on this device only. Download a backup now and then, and use it to move everything to another device.</p>
        <button className="primary wide" onClick={download}>Download backup</button>
        <label className="button wide">
          Restore from a backup file
          <input type="file" accept="application/json,.json" hidden onChange={(e) => { restore(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        {msg && <p role="status">{msg}</p>}
      </div>
    </>
  )
}
