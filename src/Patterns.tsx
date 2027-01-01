import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newProject, ravelryDownloadUrl, type Pattern, type Project } from './db'

const yardage = (p: Pattern): string | false => {
  const lo = p.yardsMin ?? p.yardsMax, hi = p.yardsMax ?? p.yardsMin
  return !!lo && !!hi && (lo === hi ? `${lo.toLocaleString()} yd` : `${lo.toLocaleString()}–${hi.toLocaleString()} yd`)
}

/** Create a project from a Ravelry pattern and open it. */
export async function startFromPattern(p: Pattern, status: Project['status'] = 'Planned') {
  location.hash = `#/p/${await newProject({ name: p.title, pattern: [p.title, p.author && `by ${p.author}`].filter(Boolean).join(' '), patternUrl: p.url, coverUrl: p.imageUrl, status, patternYardsMin: p.yardsMin, patternYardsMax: p.yardsMax })}`
}

/** Searchable list of library and queue patterns. `onPick` replaces the two buttons with a single tap. */
export function PatternBrowser({ patterns, onPick }: { patterns: Pattern[]; onPick?: (p: Pattern) => void }) {
  const [q, setQ] = useState('')
  const [queueOnly, setQueueOnly] = useState(false)
  const start = (p: Pattern) => startFromPattern(p)
  const needle = q.toLowerCase()
  const shown = patterns
    .filter((p) => !queueOnly || p.source === 'queue')
    .filter((p) => !needle || `${p.title} ${p.author}`.toLowerCase().includes(needle))
    .sort((a, b) => a.title.localeCompare(b.title))
  const queued = patterns.filter((p) => p.source === 'queue').length

  return (
    <>
      <input type="search" placeholder="Find a pattern or designer" aria-label="Find a pattern" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips">
        <button className={queueOnly ? '' : 'sel'} onClick={() => setQueueOnly(false)}>All {patterns.length}</button>
        <button className={queueOnly ? 'sel' : ''} onClick={() => setQueueOnly(true)}>Queue {queued}</button>
      </div>
      {shown.map((p) => {
        const body = (
          <>
            <div className="thumb" style={p.imageUrl ? { backgroundImage: `url(${p.imageUrl})` } : undefined} />
            <div className="body">
              <strong>{p.title}</strong>
              <span className="muted">{[p.author, yardage(p), p.source === 'queue' && 'In queue', !!p.files?.length && 'PDF'].filter(Boolean).join(' · ')}</span>
              {!onPick && (
                <div className="row">
                  <a className="button small" href={p.url} target="_blank" rel="noreferrer">Open on Ravelry</a>
                  {p.files?.map((f) => <a key={f.id} className="button small" href={ravelryDownloadUrl(f)} target="_blank" rel="noreferrer" title={f.filename}>PDF</a>)}
                  <button className="small" onClick={() => start(p)}>Start project</button>
                </div>
              )}
            </div>
          </>
        )
        return onPick
          ? <button className="card project pick" key={p.key} onClick={() => onPick(p)}>{body}</button>
          : <div className="card project" key={p.key}>{body}</div>
      })}
    </>
  )
}

export default function Patterns() {
  const patterns = useLiveQuery(() => db.patterns.toArray())
  if (!patterns) return null
  return (
    <>
      <header className="top"><h1>Patterns</h1></header>
      {patterns.length === 0
        ? <p className="empty">Your pattern library and queue come from Ravelry. Connect it on the <a href="#/more">More</a> tab.</p>
        : <PatternBrowser patterns={patterns} />}
    </>
  )
}
