import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { groupPatterns, type PatternFacet } from './patternFacets'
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
  const [facet, setFacet] = useState<PatternFacet>('type')
  const start = (p: Pattern) => startFromPattern(p)
  const needle = q.toLowerCase()
  const shown = patterns
    .filter((p) => !queueOnly || p.source === 'queue')
    .filter((p) => !needle || `${p.title} ${p.author} ${p.type ?? ''} ${p.subtype ?? ''} ${p.weight ?? ''}`.toLowerCase().includes(needle))
  const queued = patterns.filter((p) => p.source === 'queue').length

  return (
    <>
      <input type="search" placeholder="Find by name, designer, type or weight" aria-label="Find a pattern" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips" role="group" aria-label="Group patterns by">
        {([['type', 'Type'], ['weight', 'Weight'], ['yardage', 'Yardage'], ['name', 'Name']] as [PatternFacet, string][]).map(([id, label]) => (
          <button key={id} className={facet === id ? 'sel' : ''} aria-pressed={facet === id} onClick={() => setFacet(id)}>{label}</button>
        ))}
      </div>
      <div className="chips">
        <button className={queueOnly ? '' : 'sel'} onClick={() => setQueueOnly(false)}>All {patterns.length}</button>
        <button className={queueOnly ? 'sel' : ''} onClick={() => setQueueOnly(true)}>Queue {queued}</button>
      </div>
      {!patterns.some((p) => p.type || p.weight) && <p className="muted">Types and weights appear after the next <a href="#/more">Sync from Ravelry</a>.</p>}
      {groupPatterns(shown, facet).map((g) => (
        <section key={g.heading}>
          {g.heading && <h2>{g.heading} <small>{g.patterns.length}</small></h2>}
          {g.patterns.map((p) => {
        const body = (
          <>
            <div className="thumb" style={p.imageUrl ? { backgroundImage: `url(${p.imageUrl})` } : undefined} />
            <div className="body">
              <strong>{p.title}</strong>
              <span className="muted">{[p.author, p.source === 'queue' && 'In queue', !!p.files?.length && 'PDF'].filter(Boolean).join(' · ')}</span>
              <span className="muted">{[p.subtype ?? p.type, p.weight, yardage(p)].filter(Boolean).join(' · ')}</span>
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
        </section>
      ))}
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
