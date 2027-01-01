import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, TOOL_KINDS, type Tool } from './db'
import { Field } from './hooks'

export default function Tools() {
  const tools = useLiveQuery(() => db.tools.toArray()) ?? []
  const projects = useLiveQuery(() => db.projects.toArray()) ?? []
  const [draft, setDraft] = useState({ name: '', kind: TOOL_KINDS[0] as string, size: '', place: '' })
  const [filter, setFilter] = useState('')

  const add = async () => {
    if (!draft.name.trim()) return
    const tool = { ...draft, name: draft.name.trim(), projectId: null, loanedTo: '' }
    setDraft((d) => ({ ...d, name: '', size: '' }))
    await db.tools.add(tool)
  }
  const where = (t: Tool) => {
    if (t.loanedTo) return `Loaned to ${t.loanedTo}`
    if (t.projectId !== null) return `On: ${projects.find((p) => p.id === t.projectId)?.name ?? 'a project'}`
    return t.place || 'No home set'
  }
  const q = filter.toLowerCase()
  const shown = tools
    .filter((t) => !q || `${t.name} ${t.kind} ${t.size} ${where(t)}`.toLowerCase().includes(q))
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name))

  return (
    <>
      <header className="top"><h1>Tools</h1></header>
      <div className="card">
        <h3>Add a tool</h3>
        <input placeholder="Name, e.g. ChiaoGoo 32in circular" aria-label="Tool name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <div className="grid2">
          <select aria-label="Kind" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}>
            {TOOL_KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
          <input placeholder="Size, e.g. US 6 / 4mm" aria-label="Size" value={draft.size} onChange={(e) => setDraft({ ...draft, size: e.target.value })} />
        </div>
        <input placeholder="Where it lives, e.g. blue needle case" aria-label="Home" value={draft.place} onChange={(e) => setDraft({ ...draft, place: e.target.value })} />
        <button className="primary wide" onClick={add}>Add tool</button>
      </div>

      {tools.length > 3 && <input type="search" placeholder="Find a tool, size or place" aria-label="Find a tool" value={filter} onChange={(e) => setFilter(e.target.value)} />}
      {!tools.length && <p className="empty">Nothing here yet. Add your needles, hooks and notions, then assign them to projects so you always know where they are.</p>}

      {shown.map((t) => (
        <div className="card tool" key={t.id}>
          <div className="row">
            <div className="grow">
              <strong>{t.name}</strong>
              <span className="muted">{t.kind}{t.size && ` · ${t.size}`}</span>
            </div>
            <span className={'pill ' + (t.loanedTo ? 'out' : t.projectId !== null ? 'busy' : '')}>{where(t)}</span>
          </div>
          <details>
            <summary>Move or edit</summary>
            <label className="field"><span>In use on</span>
              <select value={t.projectId ?? ''} onChange={(e) => db.tools.update(t.id!, { projectId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Not in use</option>
                {projects.filter((p) => p.status !== 'Done' && p.status !== 'Frogged' || p.id === t.projectId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <Field label="Lives in" value={t.place} onSave={(v) => db.tools.update(t.id!, { place: v })} />
            <Field label="Loaned to" value={t.loanedTo} placeholder="Leave empty if you have it" onSave={(v) => db.tools.update(t.id!, { loanedTo: v })} />
            <Field label="Name" value={t.name} onSave={(v) => v && db.tools.update(t.id!, { name: v })} />
            <Field label="Size" value={t.size} onSave={(v) => db.tools.update(t.id!, { size: v })} />
            <button className="danger" onClick={() => confirm(`Delete ${t.name}?`) && db.tools.delete(t.id!)}>Delete tool</button>
          </details>
        </div>
      ))}
    </>
  )
}
