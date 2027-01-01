import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Project, type Yarn as YarnRow } from './db'
import { groupYarns, type Facet } from './yarnFacets'

export const amount = (y: YarnRow): string =>
  [y.skeins !== undefined && `${+y.skeins.toFixed(2)} skein${y.skeins === 1 ? '' : 's'}`,
   y.yards !== undefined && `${Math.round(y.yards).toLocaleString()} yd`,
   y.grams !== undefined && `${Math.round(y.grams)} g`].filter(Boolean).join(' · ')

const FACETS: { id: Facet; label: string }[] = [{ id: 'weight', label: 'Weight' }, { id: 'color', label: 'Color' }, { id: 'fiber', label: 'Fiber' }, { id: 'name', label: 'Name' }]

/** The stash as a searchable list with photos, grouped by weight, color or fiber.
 *  With `onPick`, tapping a yarn chooses it; otherwise it opens the yarn on Ravelry. */
export function YarnBrowser({ yarns, projects, onPick, picked }: { yarns: YarnRow[]; projects: Project[]; onPick?: (y: YarnRow) => void; picked?: Set<number> }) {
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const [facet, setFacet] = useState<Facet>('weight')
  const usedOn = (id: number) => projects.filter((p) => p.status !== 'Done' && p.status !== 'Frogged' && p.yarns?.some((y) => y.stashId === id))
  const needle = q.toLowerCase()
  const shown = yarns
    .filter((y) => all || y.status === 'In stash')
    .filter((y) => !needle || `${y.name} ${y.colorway} ${y.location} ${y.dyeLot} ${y.weight ?? ''} ${y.colorFamily ?? ''} ${(y.fibers ?? []).join(' ')}`.toLowerCase().includes(needle))
  const yards = shown.reduce((sum, y) => sum + (y.yards ?? 0), 0)
  const hasDetail = yarns.some((y) => y.weight || y.fibers?.length)

  const body = (y: YarnRow) => (
    <>
      <div className="thumb" style={y.imageUrl ? { backgroundImage: `url(${y.imageUrl})` } : undefined} />
      <div className="body">
        <strong>{y.name}</strong>
        <span className="muted">{[y.colorway, y.dyeLot && `lot ${y.dyeLot}`].filter(Boolean).join(' · ')}</span>
        <span className="muted">{[y.weight, y.fibers?.join(', '), y.colorFamily].filter(Boolean).join(' · ')}</span>
        <span className="muted">{amount(y) || 'Amount not recorded'}</span>
        {(y.location || y.status !== 'In stash') && <span className="muted">{[y.location, y.status !== 'In stash' && y.status].filter(Boolean).join(' · ')}</span>}
        {usedOn(y.id).map((p) => <span className="pill busy" key={p.id}>On: {p.name}</span>)}
        {picked?.has(y.id) && <span className="pill">Added to this project</span>}
      </div>
    </>
  )
  return (
    <>
      <input type="search" placeholder="Find by name, color, weight or fiber" aria-label="Find a yarn" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips" role="group" aria-label="Group yarn by">
        {FACETS.map((f) => <button key={f.id} className={facet === f.id ? 'sel' : ''} aria-pressed={facet === f.id} onClick={() => setFacet(f.id)}>{f.label}</button>)}
      </div>
      <div className="row between">
        <span className="muted">{shown.length} yarns · {Math.round(yards).toLocaleString()} yd</span>
        {yarns.some((y) => y.status !== 'In stash') && (
          <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Include used up and traded</label>
        )}
      </div>
      {!hasDetail && <p className="muted">Weights and fibers appear after the next <a href="#/more">Sync from Ravelry</a>.</p>}
      {groupYarns(shown, facet).map((g) => (
        <section key={g.heading}>
          {g.heading && <h2>{g.heading} <small>{g.yarns.length}</small></h2>}
          {g.yarns.map((y) => onPick
            ? <button className="card project pick" key={y.id} disabled={picked?.has(y.id)} onClick={() => onPick(y)}>{body(y)}</button>
            : <a className="card project" key={y.id} href={y.url} target="_blank" rel="noreferrer">{body(y)}</a>)}
        </section>
      ))}
    </>
  )
}

export default function Yarn() {
  const yarns = useLiveQuery(() => db.yarns.toArray())
  const projects = useLiveQuery(() => db.projects.toArray()) ?? []
  if (!yarns) return null
  return (
    <>
      <header className="top"><h1>Yarn</h1></header>
      {yarns.length === 0
        ? <p className="empty">Your stash comes from Ravelry. Connect it on the <a href="#/more">More</a> tab.</p>
        : <YarnBrowser yarns={yarns} projects={projects} />}
    </>
  )
}
