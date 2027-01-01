import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newProject, ravelryDownloadUrl, type Pattern } from './db'

const yardage = (p: Pattern): string | false => {
  const lo = p.yardsMin ?? p.yardsMax, hi = p.yardsMax ?? p.yardsMin
  return !!lo && !!hi && (lo === hi ? `${lo.toLocaleString()} yd` : `${lo.toLocaleString()}–${hi.toLocaleString()} yd`)
}

export default function Patterns() {
  const patterns = useLiveQuery(() => db.patterns.toArray())
  const [q, setQ] = useState('')
  const [queueOnly, setQueueOnly] = useState(false)
  if (!patterns) return null

  const start = async (p: Pattern) => {
    location.hash = `#/p/${await newProject({ name: p.title, pattern: p.title, patternUrl: p.url, coverUrl: p.imageUrl, status: 'Planned', patternYardsMin: p.yardsMin, patternYardsMax: p.yardsMax })}`
  }
  const needle = q.toLowerCase()
  const shown = patterns
    .filter((p) => !queueOnly || p.source === 'queue')
    .filter((p) => !needle || `${p.title} ${p.author}`.toLowerCase().includes(needle))
    .sort((a, b) => a.title.localeCompare(b.title))
  const queued = patterns.filter((p) => p.source === 'queue').length

  return (
    <>
      <header className="top"><h1>Patterns</h1></header>
      {patterns.length === 0 ? (
        <p className="empty">Your pattern library and queue come from Ravelry. Connect it on the <a href="#/more">More</a> tab.</p>
      ) : (
        <>
          <input type="search" placeholder="Find a pattern or designer" aria-label="Find a pattern" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="chips">
            <button className={queueOnly ? '' : 'sel'} onClick={() => setQueueOnly(false)}>All {patterns.length}</button>
            <button className={queueOnly ? 'sel' : ''} onClick={() => setQueueOnly(true)}>Queue {queued}</button>
          </div>
          {shown.map((p) => (
            <div className="card project" key={p.key}>
              <div className="thumb" style={p.imageUrl ? { backgroundImage: `url(${p.imageUrl})` } : undefined} />
              <div className="body">
                <strong>{p.title}</strong>
                <span className="muted">{[p.author, yardage(p), p.source === 'queue' && 'In queue'].filter(Boolean).join(' · ')}</span>
                <div className="row">
                  <a className="button small" href={p.url} target="_blank" rel="noreferrer">Open on Ravelry</a>
                  {p.files?.map((f) => <a key={f.id} className="button small" href={ravelryDownloadUrl(f)} target="_blank" rel="noreferrer" title={f.filename}>PDF</a>)}
                  <button className="small" onClick={() => start(p)}>Start project</button>
                </div>
              </div>
            </div>
          ))}
        </>
      )}
    </>
  )
}
