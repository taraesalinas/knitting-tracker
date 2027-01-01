import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import Sheet from './Sheet'
import { PatternBrowser, startFromPattern } from './Patterns'
import { db, newProject, STATUSES, type Photo, type Project, type Session, type Yarn } from './db'
import { estimate, formatDuration } from './estimate'
import { useNow, useObjectUrl } from './hooks'
import { projectYarnOutlooks } from './ProjectYarnCard'

export default function ProjectList() {
  const projects = useLiveQuery(() => db.projects.toArray())
  const sessions = useLiveQuery(() => db.sessions.toArray()) ?? []
  const photos = useLiveQuery(() => db.photos.toArray()) ?? []
  const stash = useLiveQuery(() => db.yarns.toArray()) ?? []
  const now = useNow(sessions.some((s) => s.end === null))

  const patterns = useLiveQuery(() => db.patterns.toArray()) ?? []
  const [choosing, setChoosing] = useState(false)
  const blank = async () => { location.hash = `#/p/${await newProject()}` }
  // With a Ravelry library on hand, a new project starts by choosing its pattern.
  const create = () => (patterns.length ? setChoosing(true) : blank())

  return (
    <>
      <header className="top">
        <h1>Projects</h1>
        <button className="primary" onClick={create}>+ New</button>
      </header>
      {choosing && (
        <Sheet title="New project" onClose={() => setChoosing(false)}>
          <button className="wide" onClick={blank}>Start without a pattern</button>
          <h2>Or choose a pattern from Ravelry</h2>
          <PatternBrowser patterns={patterns} onPick={(p) => startFromPattern(p, 'In progress')} />
        </Sheet>
      )}
      {projects && projects.length === 0 && (
        <p className="empty">No projects yet. Tap <b>+ New</b> to add the one on your needles right now.</p>
      )}
      {STATUSES.map((status) => {
        const group = (projects ?? []).filter((p) => p.status === status).sort((a, b) => b.updatedAt - a.updatedAt)
        if (!group.length) return null
        return (
          <section key={status}>
            <h2>{status} <small>{group.length}</small></h2>
            {group.map((p) => (
              <Card key={p.id} p={p} now={now} stash={stash}
                sessions={sessions.filter((s) => s.projectId === p.id)}
                photo={photos.filter((ph) => ph.projectId === p.id).at(-1)} />
            ))}
          </section>
        )
      })}
    </>
  )
}

function Card({ p, sessions, photo, now, stash }: { p: Project; sessions: Session[]; photo?: Photo; now: number; stash: Yarn[] }) {
  const url = useObjectUrl(photo?.blob) ?? p.coverUrl
  const e = estimate(p, sessions, now)
  const running = sessions.some((s) => s.end === null)
  const closed = p.status === 'Done' || p.status === 'Frogged'
  const outlooks = closed ? [] : projectYarnOutlooks(p, stash).map((o) => o.status)
  const yarnFlag = outlooks.includes('short') ? 'Yarn likely to run out' : outlooks.includes('tight') ? 'Yarn is tight' : ''
  return (
    <a className="card project" href={`#/p/${p.id}`}>
      <div className="thumb" style={url ? { backgroundImage: `url(${url})` } : undefined} />
      <div className="body">
        <strong>{p.name}{running && <span className="live"> ● timing</span>}</strong>
        {p.pattern && <span className="muted">{p.pattern}</span>}
        <div className="bar"><i style={{ width: `${Math.round(e.fraction * 100)}%` }} /></div>
        <span className="muted">
          {Math.round(e.fraction * 100)}%
          {!closed && (e.remainingMs === null ? ' · log time for an estimate' : ` · about ${formatDuration(e.remainingMs)} left`)}
          {p.deadline && !closed && ` · due ${new Date(p.deadline + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}
        </span>
        {yarnFlag && <span className={'pill ' + (yarnFlag.includes('run out') ? 'out' : 'amber')}>{yarnFlag}</span>}
      </div>
    </a>
  )
}
