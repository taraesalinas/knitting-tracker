import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, mutateProject, ravelryDownloadUrl, type Project } from './db'
import { Field } from './hooks'
import { applyPattern, loadClaudeKey, PatternReadError, readPattern, saveClaudeKey, toProjectParts, type ReadResult } from './patternReader'

/** Read a pattern PDF with Claude, show what it found, and apply it to the project on confirmation. */
export default function PatternReadCard({ p }: { p: Project }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<ReadResult | null>(null)
  const key = loadClaudeKey()
  // The PDFs of this project's pattern in the Ravelry library, when it came from there.
  const files = useLiveQuery(async () => (p.patternUrl
    ? (await db.patterns.where('source').equals('library').toArray()).filter((x) => x.url === p.patternUrl).flatMap((x) => x.files ?? [])
    : []), [p.patternUrl]) ?? []

  const read = async (file?: File) => {
    if (!file) return
    setError(''); setResult(null); setBusy('Sending the pattern…')
    try {
      setResult(await readPattern(file, p.size, key, (chars) => setBusy(`Laying out the pattern… ${chars.toLocaleString()} characters so far`)))
    } catch (e) {
      setError(e instanceof PatternReadError ? e.message : `Could not read the pattern: ${e instanceof Error ? e.message : String(e)}`)
    } finally { setBusy('') }
  }
  const apply = async () => {
    if (!result) return
    const done = p.sections.reduce((n, s) => n + s.rowsDone, 0)
    if (p.sections.length && !confirm(done
      ? 'Replace the current sections and colors? The rows you have counted on them will be lost.'
      : 'Replace the current sections and colors with this layout?')) return
    await mutateProject(p.id!, (x) => applyPattern(x, result.pattern))
    setResult(null)
  }
  const parts = result && toProjectParts(result.pattern)

  return (
    <div className="card">
      <h3>Read a pattern PDF</h3>
      {!key ? (
        <p className="muted">Add a Claude API key on the <a href="#/more">More</a> tab and the app can read a pattern PDF and lay out its sections, steps, colors and charts for you.</p>
      ) : busy ? (
        <p role="status">{busy}<br /><span className="muted">This can take a few minutes. Keep the app open.</span></p>
      ) : result && parts ? (
        <>
          <p><b>{result.pattern.name || 'Pattern'}</b>{result.pattern.designer && ` by ${result.pattern.designer}`}{result.pattern.size_used && ` · size ${result.pattern.size_used}`}</p>
          <ul className="found">
            {parts.sections.map((s) => (
              <li key={s.id}>{s.name}: {s.rows ? `${s.rows} rows` : 'rows not given'}{s.steps ? `, ${s.steps.length} step${s.steps.length === 1 ? '' : 's'}` : ''}{s.repeats ? ` × ${s.repeats}` : ''}{s.chart ? `, chart ${s.chart.cols} × ${s.chart.cells.length}` : ''}</li>
            ))}
          </ul>
          <p className="muted">{parts.colors.length} color{parts.colors.length === 1 ? '' : 's'} · {parts.steps.length} finishing step{parts.steps.length === 1 ? '' : 's'} · this read cost about ${result.costUsd.toFixed(2)}</p>
          {result.pattern.warnings.length > 0 && (
            <div className="verdict warn">Check these against the pattern:
              <ul className="found">{result.pattern.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
          )}
          <p className="muted">Claude can misread a pattern, charts especially. Compare the layout with the PDF before relying on it.</p>
          <button className="primary wide" onClick={apply}>Use this layout</button>
          <button className="danger" onClick={() => setResult(null)}>Discard</button>
        </>
      ) : (
        <>
          <p className="muted">Pick the pattern PDF from your device. It is sent to Anthropic to be read, using your API key.</p>
          <Field label="Size to read for, as the pattern names it (leave empty to use the first size)" value={p.size} placeholder="e.g. M, or 38 in" onSave={(v) => mutateProject(p.id!, (x) => { x.size = v.trim() })} />
          {files.length > 0 && (
            <div className="getpdf">
              <p className="muted">Ravelry does not let the app download your PDFs directly. Tap to download it from Ravelry (you need to be signed in there), then choose the downloaded file below.</p>
              {files.map((f) => <a key={f.id} className="button small" href={ravelryDownloadUrl(f)} target="_blank" rel="noreferrer">Download {f.filename}</a>)}
            </div>
          )}
          <label className="button wide">
            Choose pattern PDF
            <input type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { read(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          {error && <p role="alert" className="verdict bad">{error}</p>}
        </>
      )}
    </div>
  )
}

/** Where the Claude API key is entered, on the More tab. */
export function ClaudeKeyCard() {
  const [saved, setSaved] = useState(!!loadClaudeKey())
  const [draft, setDraft] = useState('')
  return (
    <div className="card">
      <h3>Pattern reading</h3>
      {saved ? (
        <>
          <p>A Claude API key is saved on this device. Open a project and use <b>Read a pattern PDF</b>.</p>
          <button className="danger" onClick={() => { if (confirm('Remove the Claude API key from this device?')) { saveClaudeKey(''); setSaved(false) } }}>Remove key</button>
        </>
      ) : (
        <>
          <p className="muted">To have the app read pattern PDFs, paste an API key from your Anthropic Console account (platform.claude.com → API keys). Each read is charged to that account. The key is stored only in this browser on this device.</p>
          <input placeholder="Claude API key (sk-ant-…)" aria-label="Claude API key" type="password" autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button className="primary wide" disabled={!draft.trim()} onClick={() => { saveClaudeKey(draft.trim()); setDraft(''); setSaved(true) }}>Save key</button>
        </>
      )}
    </div>
  )
}
