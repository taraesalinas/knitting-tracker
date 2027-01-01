import { useState } from 'react'
import { syncNow } from './sync'
import { clearConnection, loadConnection, saveConnection, syncFromRavelry, type Connection } from './ravelry'

export default function RavelryCard() {
  const [saved, setSaved] = useState<Connection | null>(loadConnection)
  const [draft, setDraft] = useState<Connection>({ username: '', apiUser: '', apiPassword: '' })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const last = localStorage.getItem('ravelry-last-sync')

  const sync = async (c: Connection, firstTime: boolean) => {
    setBusy(true)
    try {
      const r = await syncFromRavelry(c, setMsg)
      if (firstTime) { saveConnection(c); setSaved(c) }
      syncNow()
      setMsg(`Done: ${r.patterns} library patterns, ${r.queued} queued, ${r.yarns} yarns, ${r.projectsAdded} new project${r.projectsAdded === 1 ? '' : 's'}` +
        (r.projectsKept ? ` (${r.projectsKept} already here, left as they are).` : '.'))
    } catch (e) {
      setMsg((e as Error).message)
    } finally { setBusy(false) }
  }
  const set = (k: keyof Connection) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [k]: e.target.value.trim() })

  return (
    <div className="card">
      <h3>Ravelry</h3>
      {saved ? (
        <>
          <p>Connected as <b>{saved.username}</b>.{last && <span className="muted"> Last synced {new Date(last).toLocaleString()}.</span>}</p>
          <p className="muted">Syncing copies your library, queue, stash and any new projects from Ravelry. It never changes anything on Ravelry, and projects already here keep your edits.</p>
          <button className="primary wide" disabled={busy} onClick={() => sync(saved, false)}>{busy ? 'Syncing…' : 'Sync from Ravelry'}</button>
          <button className="danger" disabled={busy} onClick={() => { if (confirm('Remove the Ravelry keys from this device? Imported data stays.')) { clearConnection(); setSaved(null); setMsg('') } }}>Disconnect</button>
        </>
      ) : (
        <>
          <p className="muted">Enter your Ravelry username and the “Basic Auth: personal” keys from ravelry.com/pro/developer. They are stored only in this browser on this device.</p>
          <input placeholder="Ravelry username" aria-label="Ravelry username" autoCapitalize="none" autoCorrect="off" value={draft.username} onChange={set('username')} />
          <input placeholder="API username" aria-label="API username" autoCapitalize="none" autoCorrect="off" value={draft.apiUser} onChange={set('apiUser')} />
          <input placeholder="API password" aria-label="API password" type="password" autoComplete="off" value={draft.apiPassword} onChange={set('apiPassword')} />
          <button className="primary wide" disabled={busy || !draft.username || !draft.apiUser || !draft.apiPassword} onClick={() => sync(draft, true)}>{busy ? 'Connecting…' : 'Connect and import'}</button>
        </>
      )}
      {msg && <p role="status">{msg}</p>}
    </div>
  )
}
