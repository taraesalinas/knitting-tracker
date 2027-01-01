import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import Sheet from './Sheet'
import { YarnBrowser } from './Yarn'
import { db, mutateProject, type Project, type ProjectYarn, type Yarn } from './db'
import { Field, num } from './hooks'
import { knitFraction, parseAmount, patternCheck, yarnOutlook, type Outlook } from './yarnEstimate'

const yd = (n: number) => `${Math.round(n).toLocaleString()} yd`

/** Yards set aside for the project: what you typed, else what the stash entry holds. */
export const yardsHave = (y: ProjectYarn, stash: Yarn[]): number | undefined =>
  y.yardsHave ?? stash.find((s) => s.id === y.stashId)?.yards

export function projectYarnOutlooks(p: Project, stash: Yarn[]): Outlook[] {
  const fraction = knitFraction(p.sections)
  return (p.yarns ?? []).map((y) => yarnOutlook(yardsHave(y, stash), y.yardsLeft, fraction))
}

function verdict(o: Outlook): { cls: string; text: string } {
  switch (o.status) {
    case 'short': return { cls: 'bad', text: `Likely to run out: about ${yd(o.needMore)} still needed, ${yd(-o.spare)} more than you have left.` }
    case 'tight': return { cls: 'warn', text: `Cutting it close: about ${yd(o.needMore)} still needed, only ${yd(o.spare)} to spare.` }
    case 'ok': return { cls: 'good', text: `Enough: about ${yd(o.needMore)} still needed, ${yd(o.spare)} to spare.` }
    case 'done': return { cls: 'muted', text: 'Knitting finished.' }
    case 'unknown': return {
      cls: 'muted',
      text: o.reason === 'no-amounts' ? 'Enter how much is left to see whether it will last.'
        : o.reason === 'no-progress' ? 'Add sections and rows above to see whether it will last.'
        : o.reason === 'too-early' ? 'Too early to tell. A projection appears after 5% of the knitting.'
        : 'Nothing used yet according to these amounts.',
    }
  }
}

export default function ProjectYarnCard({ p, stash }: { p: Project; stash: Yarn[] }) {
  const id = p.id!
  const [picking, setPicking] = useState(false)
  const projects = useLiveQuery(() => db.projects.toArray()) ?? []
  const yarns = p.yarns ?? []
  const fraction = knitFraction(p.sections)
  const setYarn = (i: number, c: Partial<ProjectYarn>) => mutateProject(id, (x) => { if (x.yarns?.[i]) Object.assign(x.yarns[i], c) })
  const haves = yarns.map((y) => yardsHave(y, stash))
  const started = fraction !== null && fraction > 0
  const beforeStart = yarns.length === 1 && haves[0] !== undefined && !started
    ? patternCheck(haves[0], p.yardsNeeded, p.patternYardsMin, p.patternYardsMax) : null
  const range = p.patternYardsMin || p.patternYardsMax
    ? [p.patternYardsMin, p.patternYardsMax].filter(Boolean).map((v) => v!.toLocaleString()).filter((v, i, a) => a.indexOf(v) === i).join('–') + ' yd on Ravelry'
    : 'yards for your size'

  return (
    <div className="card">
      <h3>Yarn</h3>
      {yarns.map((y, i) => {
        const inStash = stash.find((s) => s.id === y.stashId)
        const perGram = inStash?.yards && inStash?.grams ? inStash.yards / inStash.grams : undefined
        const v = verdict(yarnOutlook(haves[i], y.yardsLeft, fraction))
        return (
          <div className="section" key={i}>
            <div className="row">
              {y.stashId !== undefined
                ? <span className="grow"><strong>{y.name}</strong>{y.colorway && <span className="muted">{y.colorway}</span>}</span>
                : (
                  // Yarn that is not in the stash is described here, by hand.
                  <span className="grow ownyarn">
                    <Field value={y.name} placeholder="Yarn name" onSave={(t) => setYarn(i, { name: t.trim() })} />
                    <Field value={y.colorway} placeholder="Color" onSave={(t) => setYarn(i, { colorway: t.trim() })} />
                  </span>
                )}
              <button className="x" aria-label={`Remove ${y.name || 'yarn'}`} onClick={() => mutateProject(id, (x) => { x.yarns = (x.yarns ?? []).filter((_, j) => j !== i) })}>×</button>
            </div>
            <div className="grid2">
              <Field label="Have for this project (yd)" type="number" value={haves[i] === undefined ? undefined : Math.round(haves[i]!)}
                onSave={(t) => setYarn(i, { yardsHave: num(t) })} />
              <Field label={perGram ? 'Left now (yd, or weigh: 62g)' : 'Left now (yd)'} value={y.yardsLeft}
                onSave={(t) => setYarn(i, { yardsLeft: t.trim() ? parseAmount(t, perGram) : undefined })} />
            </div>
            <p className={'verdict ' + v.cls}>{v.text}</p>
          </div>
        )
      })}
      {!yarns.length && <p className="muted">No yarn assigned.</p>}
      {yarns.length > 0 && (
        <>
          <Field label="Pattern calls for (yd, your size)" type="number" value={p.yardsNeeded} placeholder={range}
            onSave={(t) => mutateProject(id, (x) => { x.yardsNeeded = num(t) || undefined })} />
          {beforeStart && <p className={'verdict ' + (beforeStart.status === 'ok' ? 'good' : beforeStart.status === 'short' ? 'bad' : 'warn')}>{beforeStart.text}</p>}
          {yarns.length > 1 && <p className="muted">Each yarn is projected on its own, assuming it is used evenly through the project.</p>}
        </>
      )}
      {stash.length > 0
        ? <button className="wide" onClick={() => setPicking(true)}>+ Choose yarn from stash</button>
        : <p className="muted">Connect Ravelry on the <a href="#/more">More</a> tab to pick from your stash.</p>}
      <button className="wide" onClick={() => mutateProject(id, (x) => { x.yarns = [...(x.yarns ?? []), { name: '', colorway: '' }] })}>+ Add yarn that is not in my stash</button>
      {picking && (
        <Sheet title="Choose yarn" onClose={() => setPicking(false)}>
          <YarnBrowser yarns={stash} projects={projects} picked={new Set(yarns.map((y) => y.stashId).filter((x): x is number => x !== undefined))}
            onPick={(y) => mutateProject(id, (x) => { x.yarns = [...(x.yarns ?? []), { stashId: y.id, name: y.name, colorway: y.colorway }] })} />
        </Sheet>
      )}
    </div>
  )
}
