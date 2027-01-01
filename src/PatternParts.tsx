import { useRef, useState } from 'react'
import { mutateProject, uid, type Chart, type ColorKey, type Project, type Section } from './db'
import { Field, num } from './hooks'
import { detectGrid, matchColors, pixelsOf, traceGrid, type Grid, type Pixels, type Traced } from './chartImage'
import { shrinkImage } from './image'
import { loadClaudeKey, PatternReadError, readChart, toChart } from './patternReader'
import { blankChart, chartLine, normalizeSection, position, resizeChart, SYMBOLS } from './pattern'

const textOn = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? '#2d2226' : '#fff'
}

/** Small swatches for the colors a step or section uses; tappable when `onToggle` is given. */
export function Swatches({ all, selected, onToggle }: { all: ColorKey[]; selected?: string[]; onToggle?: (key: string) => void }) {
  const shown = onToggle ? all : all.filter((c) => selected?.includes(c.key))
  if (!shown.length) return null
  return (
    <span className="swatches">
      {shown.map((c) => {
        const on = selected?.includes(c.key)
        const style = { background: c.hex, color: textOn(c.hex), opacity: onToggle && !on ? 0.3 : 1 }
        return onToggle
          ? <button key={c.key} className="swatch" style={style} aria-pressed={on} aria-label={`${c.key} ${c.name}`} onClick={() => onToggle(c.key)}>{c.key}</button>
          : <span key={c.key} className="swatch" style={style} title={c.name}>{c.key}</span>
      })}
    </span>
  )
}

export function ChartGrid({ chart, colors, current, onCell }: { chart: Chart; colors: ColorKey[]; current?: number; onCell?: (line: number, col: number) => void }) {
  const byKey = new Map(colors.map((c) => [c.key, c]))
  // Wide charts use smaller squares; when editing they stay big enough to tap.
  const size = onCell ? (chart.cols > 30 ? 20 : 26) : chart.cols > 40 ? 11 : chart.cols > 24 ? 16 : 26
  return (
    <div className="chartwrap">
      <div className="chart" role="grid" style={{ gridTemplateColumns: `repeat(${chart.cols}, var(--cell)) auto`, ['--cell' as string]: `${size}px` }}>
        {chart.cells.map((line, i) => {
          const rowNo = chart.cells.length - i
          const dim = current !== undefined && current !== i
          return [
            ...line.map((cell, j) => {
              const color = byKey.get(cell)
              const style = color ? { background: color.hex, color: textOn(color.hex) } : undefined
              const cls = 'cell' + (current === i ? ' now' : '') + (dim ? ' dim' : '')
              return onCell
                ? <button key={`${i}-${j}`} className={cls} style={style} aria-label={`Row ${rowNo}, stitch ${chart.cols - j}`} onClick={() => onCell(i, j)}>{color ? '' : cell}</button>
                : <span key={`${i}-${j}`} className={cls} style={style}>{color ? '' : cell}</span>
            }),
            <span key={`n${i}`} className={'rowno' + (current === i ? ' now' : '')}>{rowNo}</span>,
          ]
        })}
      </div>
    </div>
  )
}

/** The instruction, repeat count and chart line for the row about to be knitted. */
export function PatternNow({ p, s }: { p: Project; s: Section }) {
  const pos = position(s)
  if (!pos) return null
  const colors = p.colors ?? []
  const rows = (a?: number, b?: number) => (a === b ? `Row ${a}` : `Rows ${a}–${b}`)
  return (
    <div className="nowbox">
      {pos.step && (
        <>
          <p className="muted">
            {pos.repeats > 1 && `Repeat ${pos.repeat} of ${pos.repeats} · `}row {pos.rowInRepeat} of {pos.rowsPerRepeat}
          </p>
          <p className="instruction"><b>{rows(pos.stepFrom, pos.stepTo)}:</b> {pos.step.text || 'No instruction written.'} <Swatches all={colors} selected={pos.step.colors} /></p>
          {pos.next && pos.next !== pos.step && <p className="muted">Then: {pos.next.text} <Swatches all={colors} selected={pos.next.colors} /></p>}
        </>
      )}
      {!pos.step && s.colors?.length ? <p className="muted">Colors: <Swatches all={colors} selected={s.colors} /></p> : null}
      {s.notes && <p className="muted">{s.notes}</p>}
      {s.chart && <ChartGrid chart={s.chart} colors={colors} current={chartLine(s.chart, pos.rowInRepeat)} />}
    </div>
  )
}

const toggle = (list: string[] | undefined, key: string) => (list?.includes(key) ? list.filter((k) => k !== key) : [...(list ?? []), key])

/** Editor for one section's steps, repeats, colors and chart. */
export function SectionPattern({ p, s }: { p: Project; s: Section }) {
  const colors = p.colors ?? []
  const [brush, setBrush] = useState('')
  const [reading, setReading] = useState('')
  const [readNote, setReadNote] = useState<{ bad: boolean; lines: string[] } | null>(null)
  const apiKey = loadClaudeKey()
  // Measuring a chart from a picture: the pixels and grid found, the squares read, and which color each one is.
  const picture = useRef<{ pixels: Pixels; grid: Grid } | null>(null)
  const [traced, setTraced] = useState<{ t: Traced; keys: string[] } | null>(null)
  const [traceError, setTraceError] = useState('')
  const show = (t: Traced) => setTraced({ t, keys: matchColors(t.palette.map((c) => c.hex), colors) })
  const traceFromPicture = async (file?: File) => {
    if (!file) return
    setTraceError(''); setTraced(null)
    try {
      const pixels = await pixelsOf(file)
      const grid = detectGrid(pixels)
      if (!grid) { setTraceError('No chart grid stood out in that picture. Crop it closer to the chart, keep it straight, and try again.'); return }
      picture.current = { pixels, grid }
      show(traceGrid(pixels, grid))
    } catch { setTraceError('That picture could not be opened.') }
  }
  const resize = (cols: number, rows: number) => {
    if (!picture.current || !(cols >= 1 && rows >= 1 && cols <= 200 && rows <= 200)) return
    picture.current.grid = { ...picture.current.grid, cols, rows }
    show(traceGrid(picture.current.pixels, picture.current.grid))
  }
  const useTraced = async () => {
    if (!traced) return
    if (s.chart && !confirm('Replace the chart in this section with this one?')) return
    const { t, keys } = traced
    await mutateProject(p.id!, (x) => {
      const sec = x.sections.find((y) => y.id === s.id)
      if (!sec) return
      const list = [...(x.colors ?? [])]
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
      const final = keys.map((k, i) => {
        if (k && list.some((c) => c.key === k)) return k
        const key = letters.find((l) => !list.some((c) => c.key === l)) ?? `C${list.length + 1}`
        list.push({ key, name: 'From chart', hex: t.palette[i].hex })
        return key
      })
      x.colors = list
      sec.chart = { cols: t.cols, cells: t.cells.map((line) => line.map((i) => final[i])) }
      if (!sec.steps?.length && sec.rows === 0) sec.rows = t.rows
      normalizeSection(sec)
    })
    picture.current = null; setTraced(null)
  }
  const readFromPicture = async (file?: File) => {
    if (!file) return
    if (s.chart && !confirm('Replace the chart in this section with the one in the picture?')) return
    setReadNote(null); setReading('Sending the picture…')
    try {
      const { chart: read, costUsd } = await readChart(await shrinkImage(file, 2400), colors, `${s.name} chart`, apiKey, (n) => setReading(`Reading the chart… ${n.toLocaleString()} characters so far`))
      const { chart, newColors } = toChart(read, colors)
      if (!chart) throw new PatternReadError('No chart could be read from that picture.')
      const ragged = read.lines.some((l) => l.length !== chart.cols) || (read.columns > 0 && read.columns !== chart.cols) || (read.rows > 0 && read.rows !== chart.cells.length)
      await mutateProject(p.id!, (x) => {
        const sec = x.sections.find((y) => y.id === s.id)
        if (!sec) return
        sec.chart = chart
        x.colors = [...(x.colors ?? []), ...newColors.filter((c) => !(x.colors ?? []).some((k) => k.key === c.key))]
      })
      setReadNote({ bad: false, lines: [
        `Read a chart ${chart.cols} stitches wide and ${chart.cells.length} rows tall for about $${costUsd.toFixed(2)}. Check it against the pattern and tap squares to fix any that are wrong.`,
        ...(newColors.length ? [`Added color${newColors.length === 1 ? '' : 's'}: ${newColors.map((c) => c.key).join(', ')}.`] : []),
        ...(ragged ? ['The rows did not all come back the same width, so some squares are probably shifted. A closer, straighter picture usually fixes that.'] : []),
        ...read.warnings,
      ] })
    } catch (e) {
      setReadNote({ bad: true, lines: [e instanceof PatternReadError ? e.message : `Could not read the chart: ${e instanceof Error ? e.message : String(e)}`] })
    } finally { setReading('') }
  }
  const edit = (fn: (sec: Section) => void) => mutateProject(p.id!, (x) => {
    const sec = x.sections.find((y) => y.id === s.id)
    if (sec) { fn(sec); normalizeSection(sec) }
  })
  const steps = s.steps ?? []
  let from = 1
  const filled = steps.length || s.chart || s.notes || s.colors?.length

  return (
    <details className="pattern">
      <summary>{filled ? `Steps, colors and chart${steps.length ? ` (${steps.length} step${steps.length === 1 ? '' : 's'})` : ''}` : 'Add steps, colors or a chart'}</summary>
      <Field multiline label="Notes for this section" value={s.notes} onSave={(v) => edit((x) => { x.notes = v || undefined })} />
      {colors.length > 0 && !steps.length && (
        <div className="field"><span>Colors used in this section</span><Swatches all={colors} selected={s.colors} onToggle={(k) => edit((x) => { x.colors = toggle(x.colors, k) })} /></div>
      )}

      <h4>Row-by-row steps</h4>
      {steps.map((st) => {
        const to = from + st.rows - 1
        const label = st.rows === 1 ? `Row ${from}` : `Rows ${from}–${to}`
        from = to + 1
        const set = (fn: (t: typeof st) => void) => edit((x) => { const t = x.steps?.find((y) => y.id === st.id); if (t) fn(t) })
        return (
          <div className="step" key={st.id}>
            <div className="row">
              <b className="grow">{label}</b>
              <Field className="mins" type="number" label="Rows" value={st.rows} onSave={(v) => set((t) => { t.rows = Math.max(Math.round(num(v) ?? 1), 1) })} />
              <button className="x" aria-label={`Delete ${label}`} onClick={() => edit((x) => { x.steps = x.steps?.filter((y) => y.id !== st.id) })}>×</button>
            </div>
            <Field multiline value={st.text} placeholder="What to do on these rows" onSave={(v) => set((t) => { t.text = v })} />
            <Swatches all={colors} selected={st.colors} onToggle={(k) => set((t) => { t.colors = toggle(t.colors, k) })} />
          </div>
        )
      })}
      <div className="row">
        <button onClick={() => edit((x) => { x.steps = [...(x.steps ?? []), { id: uid(), rows: 1, text: '' }] })}>+ Add step</button>
        {steps.length > 0 && <Field className="mins" type="number" label="Work these" value={s.repeats ?? 1} onSave={(v) => edit((x) => { x.repeats = Math.max(Math.round(num(v) ?? 1), 1) })} />}
        {steps.length > 0 && <span className="muted">time{(s.repeats ?? 1) === 1 ? '' : 's'} = {s.rows} rows</span>}
      </div>

      <h4>Chart</h4>
      {traced ? (
        <div className="trace">
          <p><b>Found a chart {traced.t.cols} stitches wide and {traced.t.rows} rows tall, in {traced.t.palette.length} color{traced.t.palette.length === 1 ? '' : 's'}.</b></p>
          <ChartGrid chart={{ cols: traced.t.cols, cells: traced.t.cells.map((line) => line.map((i) => `#${i}`)) }} colors={traced.t.palette.map((c, i) => ({ key: `#${i}`, name: '', hex: c.hex }))} />
          <div className="row">
            <Field className="mins" type="number" label="Stitches" value={traced.t.cols} onSave={(v) => resize(Math.round(num(v) ?? 0), traced.t.rows)} />
            <Field className="mins" type="number" label="Rows" value={traced.t.rows} onSave={(v) => resize(traced.t.cols, Math.round(num(v) ?? 0))} />
            <span className="grow muted">Correct these if the count is off; the chart is measured again.</span>
          </div>
          <p className="muted">Say which of the project's colors each chart color is. Ones left as “New color” are added to the project.</p>
          {traced.t.palette.map((c, i) => (
            <div className="row" key={i}>
              <span className="swatch big" style={{ background: c.hex }} />
              <span className="muted grow">{c.count} squares</span>
              <select aria-label={`Chart color ${i + 1}`} value={traced.keys[i]} onChange={(e) => setTraced({ ...traced, keys: traced.keys.map((k, j) => (j === i ? e.target.value : k)) })}>
                <option value="">New color</option>
                {colors.map((k) => <option key={k.key} value={k.key}>{k.key}{k.name ? ` · ${k.name}` : ''}</option>)}
              </select>
            </div>
          ))}
          <button className="primary wide" onClick={useTraced}>Use this chart</button>
          <button className="danger" onClick={() => { picture.current = null; setTraced(null) }}>Discard</button>
        </div>
      ) : (
        <>
          <label className="button wide">
            Trace colorwork chart from a picture
            <input type="file" accept="image/*" hidden onChange={(e) => { traceFromPicture(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          <p className="muted">For colorwork charts of any size. The app measures the grid and takes each square's printed color, on your device, with no AI and no cost. Use a straight screenshot of the chart.</p>
          {traceError && <p role="alert" className="verdict bad">{traceError}</p>}
        </>
      )}
      {reading ? <p role="status">{reading}<br /><span className="muted">Keep the app open.</span></p> : apiKey ? (
        <>
          <label className="button wide">
            Read chart with Claude instead
            <input type="file" accept="image/*" hidden onChange={(e) => { readFromPicture(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          <p className="muted">For small charts with stitch symbols, such as cables. Crop close and include the key. The picture is sent to Anthropic.</p>
        </>
      ) : null}
      {readNote && <div role={readNote.bad ? 'alert' : 'status'} className={'verdict ' + (readNote.bad ? 'bad' : 'warn')}><ul className="found">{readNote.lines.map((l, i) => <li key={i}>{l}</li>)}</ul></div>}
      {s.chart ? (
        <>
          <div className="chips brushes">
            <button className={brush === '' ? 'sel' : ''} onClick={() => setBrush('')}>Blank</button>
            {colors.map((c) => <button key={c.key} className={brush === c.key ? 'sel' : ''} onClick={() => setBrush(c.key)}><i style={{ background: c.hex }} /> {c.key}</button>)}
            {SYMBOLS.map((y) => <button key={y.s} className={brush === y.s ? 'sel' : ''} aria-label={y.name} title={y.name} onClick={() => setBrush(y.s)}>{y.s}</button>)}
          </div>
          <ChartGrid chart={s.chart} colors={colors} onCell={(i, j) => edit((x) => { if (x.chart) x.chart.cells[i][j] = x.chart.cells[i][j] === brush ? '' : brush })} />
          <div className="row">
            <Field className="mins" type="number" label="Stitches" value={s.chart.cols} onSave={(v) => edit((x) => { if (x.chart) x.chart = resizeChart(x.chart, Math.round(num(v) ?? 1), x.chart.cells.length) })} />
            <Field className="mins" type="number" label="Rows" value={s.chart.cells.length} onSave={(v) => edit((x) => { if (x.chart) x.chart = resizeChart(x.chart, x.chart.cols, Math.round(num(v) ?? 1)) })} />
            <span className="grow muted">Row 1 is the bottom line. Pick a color or symbol, then tap squares.</span>
          </div>
          <button className="danger" onClick={() => { if (confirm('Remove this chart?')) edit((x) => { x.chart = undefined }) }}>Remove chart</button>
        </>
      ) : <button onClick={() => edit((x) => { x.chart = blankChart(12, 8) })}>+ Add chart</button>}
    </details>
  )
}

const PRESETS = ['#7a3b4e', '#f3e9dc', '#2f4858', '#c98a6b', '#6b8f71', '#e0b84c', '#3b3b3b', '#9db4c0']

/** The pattern's named colors and what you are knitting each one in. */
export function ColorsCard({ p }: { p: Project }) {
  const colors = p.colors ?? []
  const yarns = p.yarns ?? []
  const edit = (i: number, c: Partial<ColorKey>) => mutateProject(p.id!, (x) => { if (x.colors?.[i]) Object.assign(x.colors[i], c) })
  const rename = (i: number, key: string) => mutateProject(p.id!, (x) => {
    const old = x.colors?.[i]?.key
    if (!old || !key || key === old || x.colors!.some((c) => c.key === key)) return
    x.colors![i].key = key
    // Follow the rename everywhere the old key was used.
    for (const s of x.sections) {
      s.colors = s.colors?.map((k) => (k === old ? key : k))
      s.steps?.forEach((t) => { t.colors = t.colors?.map((k) => (k === old ? key : k)) })
      s.chart?.cells.forEach((line) => line.forEach((cell, j) => { if (cell === old) line[j] = key }))
    }
  })
  const add = () => mutateProject(p.id!, (x) => {
    const list = x.colors ?? []
    const names = ['MC', 'CC1', 'CC2', 'CC3', 'CC4', 'CC5', 'CC6', 'CC7']
    const key = names.find((k) => !list.some((c) => c.key === k)) ?? `C${list.length + 1}`
    x.colors = [...list, { key, name: key === 'MC' ? 'Main color' : 'Contrast color', hex: PRESETS[list.length % PRESETS.length] }]
  })
  return (
    <div className="card">
      <h3>Colors</h3>
      <p className="muted">Name each color the pattern calls for, choose how it looks, and say which yarn you are using. Steps and charts then show your colors.</p>
      {colors.map((c, i) => (
        <div className="section colorrow" key={i}>
          <div className="row">
            <input type="color" aria-label={`Color for ${c.key}`} value={c.hex} onChange={(e) => edit(i, { hex: e.target.value })} />
            <Field className="keyfield" value={c.key} label="Key" onSave={(v) => rename(i, v.trim())} />
            <Field className="grow" value={c.name} label="Name" onSave={(v) => edit(i, { name: v })} />
            <button className="x" aria-label={`Delete color ${c.key}`} onClick={() => mutateProject(p.id!, (x) => { x.colors = x.colors?.filter((_, j) => j !== i) })}>×</button>
          </div>
          {yarns.length > 0 && (
            <select aria-label={`Yarn for ${c.key}`} value={c.yarn ?? ''} onChange={(e) => edit(i, { yarn: e.target.value === '' ? undefined : Number(e.target.value) })}>
              <option value="">No yarn assigned</option>
              {yarns.map((y, j) => <option key={j} value={j}>{y.name || 'Unnamed yarn'}{y.colorway ? ` · ${y.colorway}` : ''}</option>)}
            </select>
          )}
        </div>
      ))}
      <button onClick={add}>+ Add color</button>
    </div>
  )
}
