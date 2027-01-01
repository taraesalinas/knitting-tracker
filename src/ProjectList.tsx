import { useLiveQuery } from 'dexie-react-hooks'
import { db, newProject, STATUSES, type Photo, type Project, type Session } from './db'
import { estimate, formatDuration } from './estimate'
import { useNow, useObjectUrl } from './hooks'

export default function ProjectList() {
  const projects = useLiveQuery(() => db.projects.toArray())
  const sessions = useLiveQuery(() => db.sessions.toArray()) ?? []
  const photos = useLiveQuery(() => db.photos.toArray()) ?? []
  const now = useNow(sessions.some((s) => s.end === null))

  const create = async () => { location.hash = `#/p/${await newProject()}` }

  return (
    <>
      <header className="top">
        <h1>Projects</h1>
        <button className="primary" onClick={create}>+ New</button>
      </header>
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
              <Card key={p.id} p={p} now={now}
                sessions={sessions.filter((s) => s.projectId === p.id)}
                photo={photos.filter((ph) => ph.projectId === p.id).at(-1)} />
            ))}
          </section>
        )
      })}
    </>
  )
}

function Card({ p, sessions, photo, now }: { p: Project; sessions: Session[]; photo?: Photo; now: number }) {
  const url = useObjectUrl(photo?.blob) ?? p.coverUrl
  const e = estimate(p, sessions, now)
  const running = sessions.some((s) => s.end === null)
  const closed = p.status === 'Done' || p.status === 'Frogged'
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
      </div>
    </a>
  )
}
