import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Yarn as YarnRow } from './db'

export const amount = (y: YarnRow): string =>
  [y.skeins !== undefined && `${+y.skeins.toFixed(2)} skein${y.skeins === 1 ? '' : 's'}`,
   y.yards !== undefined && `${Math.round(y.yards).toLocaleString()} yd`,
   y.grams !== undefined && `${Math.round(y.grams)} g`].filter(Boolean).join(' · ')

export default function Yarn() {
  const yarns = useLiveQuery(() => db.yarns.toArray())
  const projects = useLiveQuery(() => db.projects.toArray()) ?? []
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  if (!yarns) return null

  const usedOn = (id: number) => projects.filter((p) => p.status !== 'Done' && p.status !== 'Frogged' && p.yarns?.some((y) => y.stashId === id))
  const needle = q.toLowerCase()
  const shown = yarns
    .filter((y) => all || y.status === 'In stash')
    .filter((y) => !needle || `${y.name} ${y.colorway} ${y.location} ${y.dyeLot}`.toLowerCase().includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name))
  const yards = shown.reduce((sum, y) => sum + (y.yards ?? 0), 0)

  return (
    <>
      <header className="top"><h1>Yarn</h1></header>
      {yarns.length === 0 ? (
        <p className="empty">Your stash comes from Ravelry. Connect it on the <a href="#/more">More</a> tab.</p>
      ) : (
        <>
          <input type="search" placeholder="Find a yarn, colour or location" aria-label="Find a yarn" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="row between">
            <span className="muted">{shown.length} yarns · {Math.round(yards).toLocaleString()} yd</span>
            {yarns.some((y) => y.status !== 'In stash') && (
              <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Include used up and traded</label>
            )}
          </div>
          {shown.map((y) => (
            <a className="card project" key={y.id} href={y.url} target="_blank" rel="noreferrer">
              <div className="thumb" style={y.imageUrl ? { backgroundImage: `url(${y.imageUrl})` } : undefined} />
              <div className="body">
                <strong>{y.name}</strong>
                <span className="muted">{[y.colorway, y.dyeLot && `lot ${y.dyeLot}`].filter(Boolean).join(' · ')}</span>
                <span className="muted">{amount(y) || 'Amount not recorded'}</span>
                {(y.location || y.status !== 'In stash') && <span className="muted">{[y.location, y.status !== 'In stash' && y.status].filter(Boolean).join(' · ')}</span>}
                {usedOn(y.id).map((p) => <span className="pill busy" key={p.id}>On: {p.name}</span>)}
              </div>
            </a>
          ))}
        </>
      )}
    </>
  )
}
