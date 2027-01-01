import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, deleteProject, mutateProject, saveProject, startTimer, stopTimers, STATUSES, uid, type Photo, type Project, type Section, type Status, type Step } from './db'
import { estimate, formatClock, formatDuration } from './estimate'
import { Field, num, useNow, useObjectUrl } from './hooks'
import { shrinkImage } from './image'
import { amount } from './Yarn'

export default function ProjectDetail({ id }: { id: number }) {
  const p = useLiveQuery(() => db.projects.get(id).then((x) => x ?? null), [id])
  const sessions = useLiveQuery(() => db.sessions.where('projectId').equals(id).toArray(), [id]) ?? []
  const photos = useLiveQuery(() => db.photos.where('projectId').equals(id).toArray(), [id]) ?? []
  const tools = useLiveQuery(() => db.tools.toArray()) ?? []
  const stash = useLiveQuery(() => db.yarns.toArray()) ?? []
  const running = sessions.find((s) => s.end === null)
  const now = useNow(!!running)
  const [minutes, setMinutes] = useState('')
  const [viewing, setViewing] = useState<Photo | null>(null)

  if (p === undefined) return null
  if (p === null) return <p className="empty">This project no longer exists. <a href="#/">Back to projects</a></p>

  const save = (changes: Partial<Project>) => saveProject(id, changes)
  const e = estimate(p, sessions, now)
  const current = p.sections.find((s) => s.rowsDone < s.rows)
  const setSection = (sid: string, c: Partial<Section>) =>
    mutateProject(id, (x) => { x.sections = x.sections.map((s) => (s.id === sid ? { ...s, ...c } : s)) })
  const setStep = (sid: string, c: Partial<Step>) =>
    mutateProject(id, (x) => { x.steps = x.steps.map((s) => (s.id === sid ? { ...s, ...c } : s)) })
  const addSection = () => mutateProject(id, (x) => { x.sections.push({ id: uid(), name: `Section ${x.sections.length + 1}`, rows: 0, rowsDone: 0 }) })
  const addStep = (name: string) => mutateProject(id, (x) => { x.steps.push({ id: uid(), name, done: false }) })
  const bump = (by: number) => mutateProject(id, (x) => {
    const next = x.sections.find((s) => s.rowsDone < s.rows)
    const target = by > 0 ? next : (next && next.rowsDone > 0 ? next : [...x.sections].reverse().find((s) => s.rowsDone > 0))
    if (target) target.rowsDone = Math.min(Math.max(target.rowsDone + by, 0), target.rows)
  })
  const addPhotos = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) {
      await db.photos.add({ projectId: id, blob: await shrinkImage(f), takenAt: Date.now() })
    }
  }
  const addMinutes = async () => {
    const m = num(minutes)
    if (!m) return
    const end = Date.now()
    await db.sessions.add({ projectId: id, start: end - m * 60000, end })
    setMinutes('')
  }
  const mine = tools.filter((t) => t.projectId === id)
  const free = tools.filter((t) => t.projectId === null && !t.loanedTo)

  return (
    <>
      <header className="top">
        <a href="#/" className="back">‹ Projects</a>
        <select value={p.status} aria-label="Status" onChange={(ev) => save({ status: ev.target.value as Status })}>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </header>

      <Field className="title" value={p.name} placeholder="Project name" onSave={(v) => save({ name: v || 'Untitled' })} />

      <div className="card">
        <div className="bar big"><i style={{ width: `${Math.round(e.fraction * 100)}%` }} /></div>
        <div className="stats">
          <div><b>{Math.round(e.fraction * 100)}%</b><span>done</span></div>
          <div><b>{formatDuration(e.spentMs)}</b><span>spent</span></div>
          <div><b>{e.remainingMs === null ? '—' : formatDuration(e.remainingMs)}</b><span>left (est.)</span></div>
        </div>
        {e.remainingMs === null && <p className="muted">An estimate appears once you have logged some time and some rows.</p>}
        {running
          ? <button className="primary wide stop" onClick={() => stopTimers()}>Stop timer · {formatClock(now - running.start)}</button>
          : <button className="primary wide" onClick={() => startTimer(id)}>Start knitting timer</button>}
      </div>

      <div className="card">
        <h3>Where I am</h3>
        {current ? (
          <div className="counter">
            <button aria-label="Undo a row" onClick={() => bump(-1)}>−</button>
            <div>
              <span className="muted">{current.name}</span>
              <b>Row {Math.min(current.rowsDone + 1, current.rows)}</b>
              <span className="muted">{current.rowsDone} of {current.rows} done</span>
            </div>
            <button className="plus" aria-label="Finish a row" onClick={() => bump(1)}>+</button>
          </div>
        ) : (
          <p className="muted">{p.sections.length ? 'All sections are knitted.' : 'Add sections below to get a row counter.'}</p>
        )}
        <Field multiline label="Note to future me" value={p.stoppedAt} placeholder="e.g. just finished the 3rd cable cross, left sleeve on waste yarn"
          onSave={(v) => save({ stoppedAt: v })} />
      </div>

      <div className="card">
        <h3>Sections</h3>
        <p className="muted">Rows or rounds per part. Stitch counts are optional and make the estimate fairer when rows grow or shrink; fill them in for every section or none.</p>
        {p.sections.map((s) => (
          <div className="section" key={s.id}>
            <div className="row">
              <Field className="grow" value={s.name} placeholder="Section name" onSave={(v) => setSection(s.id, { name: v })} />
              <button className="x" aria-label={`Delete ${s.name}`} onClick={() => mutateProject(id, (x) => { x.sections = x.sections.filter((y) => y.id !== s.id) })}>×</button>
            </div>
            <div className="grid4">
              <Field label="Done" type="number" value={s.rowsDone} onSave={(v) => mutateProject(id, (x) => { const t = x.sections.find((y) => y.id === s.id); if (t) t.rowsDone = Math.min(num(v) ?? 0, t.rows) })} />
              <Field label="Rows" type="number" value={s.rows} onSave={(v) => mutateProject(id, (x) => { const t = x.sections.find((y) => y.id === s.id); if (t) { t.rows = num(v) ?? 0; t.rowsDone = Math.min(t.rowsDone, t.rows) } })} />
              <Field label="Sts first row" type="number" value={s.stStart} onSave={(v) => setSection(s.id, { stStart: num(v) })} />
              <Field label="Sts last row" type="number" value={s.stEnd} onSave={(v) => setSection(s.id, { stEnd: num(v) })} />
            </div>
          </div>
        ))}
        <button onClick={addSection}>+ Add section</button>
      </div>

      <div className="card">
        <h3>Finishing steps</h3>
        {p.steps.map((s) => (
          <div className="row" key={s.id}>
            <input type="checkbox" checked={s.done} aria-label={`${s.name} done`} onChange={(ev) => setStep(s.id, { done: ev.target.checked })} />
            <Field className="grow" value={s.name} placeholder="Step" onSave={(v) => setStep(s.id, { name: v })} />
            <Field className="mins" type="number" value={s.minutes} placeholder="min" onSave={(v) => setStep(s.id, { minutes: num(v) })} />
            <button className="x" aria-label={`Delete ${s.name}`} onClick={() => mutateProject(id, (x) => { x.steps = x.steps.filter((y) => y.id !== s.id) })}>×</button>
          </div>
        ))}
        <div className="chips">
          {['Weave in ends', 'Block', 'Seam', 'Buttons'].filter((n) => !p.steps.some((s) => s.name === n)).map((n) => (
            <button key={n} onClick={() => addStep(n)}>+ {n}</button>
          ))}
          <button onClick={() => addStep('')}>+ Other</button>
        </div>
      </div>

      <div className="card">
        <h3>Tools on this project</h3>
        {mine.map((t) => (
          <div className="row" key={t.id}>
            <span className="grow">{t.name}{t.size && <span className="muted"> · {t.size}</span>}</span>
            <button onClick={() => db.tools.update(t.id!, { projectId: null })}>Put away</button>
          </div>
        ))}
        {!mine.length && <p className="muted">Nothing assigned.</p>}
        {free.length > 0 ? (
          <select value="" aria-label="Add a tool" onChange={(ev) => ev.target.value && db.tools.update(Number(ev.target.value), { projectId: id })}>
            <option value="">+ Use a tool…</option>
            {free.map((t) => <option key={t.id} value={t.id}>{t.name}{t.size ? ` · ${t.size}` : ''}</option>)}
          </select>
        ) : <p className="muted">Add tools on the <a href="#/tools">Tools</a> tab.</p>}
      </div>

      <div className="card">
        <h3>Yarn</h3>
        {(p.yarns ?? []).map((y, i) => {
          const inStash = stash.find((s) => s.id === y.stashId)
          return (
            <div className="row" key={i}>
              <span className="grow">
                {y.name}{y.colorway && <span className="muted"> · {y.colorway}</span>}
                {inStash && amount(inStash) && <span className="muted"> · {amount(inStash)} left in stash</span>}
              </span>
              <button className="x" aria-label={`Remove ${y.name}`} onClick={() => mutateProject(id, (x) => { x.yarns = (x.yarns ?? []).filter((_, j) => j !== i) })}>×</button>
            </div>
          )
        })}
        {!(p.yarns ?? []).length && <p className="muted">No yarn assigned.</p>}
        {stash.length > 0 ? (
          <select value="" aria-label="Add yarn from stash" onChange={(ev) => {
            const y = stash.find((s) => s.id === Number(ev.target.value))
            if (y) mutateProject(id, (x) => { x.yarns = [...(x.yarns ?? []), { stashId: y.id, name: y.name, colorway: y.colorway }] })
          }}>
            <option value="">+ Use yarn from stash…</option>
            {[...stash].filter((s) => s.status === 'In stash' && !(p.yarns ?? []).some((y) => y.stashId === s.id)).sort((a, b) => a.name.localeCompare(b.name))
              .map((s) => <option key={s.id} value={s.id}>{s.name}{s.colorway ? ` · ${s.colorway}` : ''}</option>)}
          </select>
        ) : <p className="muted">Connect Ravelry on the <a href="#/more">More</a> tab to pick from your stash.</p>}
      </div>

      <div className="card">
        <h3>Photos</h3>
        <div className="photos">
          {p.coverUrl && !photos.length && <a className="photo" aria-label="Photo from Ravelry" href={p.coverUrl} target="_blank" rel="noreferrer" style={{ backgroundImage: `url(${p.coverUrl})` }} />}
          {photos.map((ph) => <Thumb key={ph.id} photo={ph} onOpen={() => setViewing(ph)} />)}
          <label className="addphoto">
            + Photo
            <input type="file" accept="image/*" multiple hidden onChange={(ev) => { addPhotos(ev.target.files); ev.target.value = '' }} />
          </label>
        </div>
      </div>

      <div className="card">
        <h3>Details</h3>
        <Field label="Pattern" value={p.pattern} onSave={(v) => save({ pattern: v })} />
        {p.patternUrl && <a className="button small" href={p.patternUrl} target="_blank" rel="noreferrer">Open pattern on Ravelry</a>}
        <Field label="Needles" value={p.needles} placeholder="e.g. US 7 - 4.5 mm" onSave={(v) => save({ needles: v })} />
        <div className="grid2">
          <Field label="For" value={p.recipient} onSave={(v) => save({ recipient: v })} />
          <Field label="Needed by" type="date" value={p.deadline} onSave={(v) => save({ deadline: v })} />
          <Field label="Size" value={p.size} onSave={(v) => save({ size: v })} />
          <Field label="Gauge" value={p.gauge} placeholder="e.g. 22 sts / 4in" onSave={(v) => save({ gauge: v })} />
        </div>
        <Field multiline label="Notes and modifications" value={p.notes} onSave={(v) => save({ notes: v })} />
      </div>

      <div className="card">
        <h3>Time log</h3>
        <div className="row">
          <input className="grow" type="number" inputMode="decimal" placeholder="Add minutes by hand" aria-label="Minutes to add"
            value={minutes} onChange={(ev) => setMinutes(ev.target.value)} />
          <button onClick={addMinutes}>Add</button>
        </div>
        {[...sessions].filter((s) => s.end !== null).sort((a, b) => b.start - a.start).slice(0, 8).map((s) => (
          <div className="row" key={s.id}>
            <span className="grow muted">{new Date(s.start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {formatDuration(s.end! - s.start)}</span>
            <button className="x" aria-label="Delete session" onClick={() => db.sessions.delete(s.id!)}>×</button>
          </div>
        ))}
      </div>

      <button className="danger" onClick={async () => {
        if (confirm(`Delete "${p.name}" with its photos and time log?`)) { await deleteProject(id); location.hash = '#/' }
      }}>Delete project</button>

      {viewing && <Viewer photo={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}

function Thumb({ photo, onOpen }: { photo: Photo; onOpen: () => void }) {
  const url = useObjectUrl(photo.blob)
  return <button className="photo" aria-label="Open photo" style={{ backgroundImage: url ? `url(${url})` : undefined }} onClick={onOpen} />
}

function Viewer({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const url = useObjectUrl(photo.blob)
  return (
    <div className="viewer" onClick={onClose}>
      {url && <img src={url} alt="Project" />}
      <div className="row" onClick={(ev) => ev.stopPropagation()}>
        <span className="grow">{new Date(photo.takenAt).toLocaleDateString()}</span>
        <button onClick={async () => { if (confirm('Delete this photo?')) { await db.photos.delete(photo.id!); onClose() } }}>Delete</button>
        <button onClick={onClose}>Close</button>
      </div>
    </div>
  )
}
