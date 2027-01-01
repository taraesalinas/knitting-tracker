import { uid, type Chart, type ColorKey, type Project, type Section, type Step } from './db'
import { normalizeSection, SYMBOLS } from './pattern'

const KEY = 'claude-api-key'
export const loadClaudeKey = (): string => localStorage.getItem(KEY) ?? ''
export const saveClaudeKey = (k: string) => (k ? localStorage.setItem(KEY, k) : localStorage.removeItem(KEY))

const MODEL = 'claude-opus-5-6'
// Dollars per million tokens for the model above, used only to show what a read cost.
const PRICE = { input: 4, output: 20 }

const str = { type: 'string' } as const
const int = { type: 'integer' } as const
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'designer', 'size_used', 'gauge', 'needles', 'yardage', 'colors', 'sections', 'finishing', 'warnings'],
  properties: {
    name: str,
    designer: str,
    size_used: { ...str, description: 'The size whose numbers were used for row and stitch counts.' },
    gauge: str,
    needles: str,
    yardage: { ...int, description: 'Yards needed for the size used; 0 if not stated.' },
    colors: {
      type: 'array',
      description: 'Every color the pattern names. Empty for a single-color pattern.',
      items: {
        type: 'object', additionalProperties: false, required: ['key', 'name', 'hex'],
        properties: { key: { ...str, description: 'Short key as the pattern writes it, e.g. MC, CC1, A.' }, name: str, hex: { ...str, description: 'Closest #rrggbb to the sample shown or named.' } },
      },
    },
    sections: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['name', 'notes', 'rows_total', 'repeats', 'stitches_first_row', 'stitches_last_row', 'colors', 'steps', 'chart'],
        properties: {
          name: str,
          notes: { ...str, description: 'Setup, cast-on, shaping reminders, or anything that applies to the whole section. Empty if none.' },
          rows_total: { ...int, description: 'Rows or rounds in the section when it has no steps; otherwise 0.' },
          repeats: { ...int, description: 'How many times the steps are worked in sequence. 1 if worked once.' },
          stitches_first_row: { ...int, description: 'Stitches on the needles at the start; 0 if unknown.' },
          stitches_last_row: { ...int, description: 'Stitches at the end; 0 if unknown.' },
          colors: { type: 'array', items: str },
          steps: {
            type: 'array',
            items: {
              type: 'object', additionalProperties: false, required: ['rows', 'text', 'colors'],
              properties: { rows: { ...int, description: 'How many consecutive rows this instruction covers, at least 1.' }, text: str, colors: { type: 'array', items: str } },
            },
          },
          chart: {
            type: 'array',
            description: 'The chart for this section as drawn, top line first, each line left to right. Empty if the section has no chart.',
            items: { type: 'array', items: str },
          },
        },
      },
    },
    finishing: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['name', 'minutes'], properties: { name: str, minutes: { ...int, description: 'Rough time; 0 if you cannot judge.' } } },
    },
    warnings: { type: 'array', description: 'Anything you were unsure of or had to estimate, in plain words for the knitter to check.', items: str },
  },
} as const

export interface PatternRead {
  name: string; designer: string; size_used: string; gauge: string; needles: string; yardage: number
  colors: { key: string; name: string; hex: string }[]
  sections: {
    name: string; notes: string; rows_total: number; repeats: number; stitches_first_row: number; stitches_last_row: number
    colors: string[]; steps: { rows: number; text: string; colors: string[] }[]; chart: string[][]
  }[]
  finishing: { name: string; minutes: number }[]
  warnings: string[]
}

const instructions = (size: string) => `This PDF is a knitting pattern I own. Lay it out so an app can track my place row by row.

${size ? `I am making size: ${size}. Use that size's numbers wherever the pattern gives several.` : 'The pattern may give several sizes. Use the first size listed for counts, say which in size_used, and add a warning that a size was assumed.'}

How to lay it out:
- One section per part of the project in the order it is knitted (for example ribbing, body, sleeve, yoke, bind-off). Keep the pattern's own names.
- Within a section, one step per instruction line, with the number of rows or rounds it covers. Copy the instruction in full, in the pattern's own abbreviations, with only the chosen size's numbers. Do not summarize stitch-by-stitch directions away.
- When a group of rows is repeated ("repeat rows 1-8 six times"), list the rows once as steps and put the count in repeats. If a section mixes a repeated group with rows worked once, split it into separate sections.
- When length is given by measurement instead of rows ("work until piece measures 12 in"), estimate the rows from the row gauge, say so in the step text, and add a warning.
- Charts: transcribe each chart square by square into chart, top line first, every line the same width. A square is a color key from colors for colorwork, or one of these stitch symbols: ${SYMBOLS.map((y) => `"${y.s}" (${y.name})`).join(', ')}, or "" for a plain knit or empty square. If a chart is too dense or unclear to read reliably, leave chart empty and say so in warnings rather than guess.
- Colors: list every named color with its key. Tag each step and section with the keys it uses.
- Finishing: blocking, seaming, weaving in ends, buttons and similar, with a rough time for each.
- Put anything you could not determine in warnings. Leave a value empty or 0 rather than inventing one.`

export interface ReadResult { pattern: PatternRead; costUsd: number }

export class PatternReadError extends Error {}

const toBase64 = (b: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve((r.result as string).split(',')[1] ?? '')
  r.onerror = () => reject(r.error)
  r.readAsDataURL(b)
})

type Source = { kind: 'pdf' | 'image'; blob: Blob }

/** One request to Claude with a file and instructions, answered as JSON matching `schema`. */
async function ask<T>(source: Source, text: string, schema: Record<string, unknown>, apiKey: string, onProgress: (chars: number) => void): Promise<{ value: T; costUsd: number }> {
  // Loaded on demand so the app itself stays small. After an app update the old file is gone until the app is reopened.
  const loaded = await Promise.all([import('@anthropic-ai/sdk'), import('@anthropic-ai/sdk/helpers/json-schema')]).catch(() => null)
  if (!loaded) throw new PatternReadError('The app was updated since you opened it, or you are offline. Close the app fully, reopen it, and try again.')
  const [{ default: Anthropic }, { jsonSchemaOutputFormat }] = loaded
  // Phones drop long requests when the screen sleeps, so keep it awake while reading.
  const wake = await (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').catch(() => undefined)
  const data = await toBase64(source.blob)
  // The key belongs to the person using the app and stays in their browser, so calling from the page is intended.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
  try {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'high', format: jsonSchemaOutputFormat(schema as Parameters<typeof jsonSchemaOutputFormat>[0]) },
      messages: [{
        role: 'user',
        content: [
          source.kind === 'pdf'
            ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
            : { type: 'image', source: { type: 'base64', media_type: source.blob.type === 'image/png' ? 'image/png' : 'image/jpeg', data } },
          { type: 'text', text },
        ],
      }],
    })
    let chars = 0
    stream.on('text', (delta) => { chars += delta.length; onProgress(chars) })
    const message = await stream.finalMessage()
    if (message.stop_reason === 'max_tokens') throw new PatternReadError('There was too much to lay out in one pass. Try a file with only the pages or chart you need.')
    if (message.stop_reason === 'refusal') throw new PatternReadError('Claude declined to read this file.')
    if (message.stop_reason !== 'end_turn') throw new PatternReadError('Claude could not produce a layout for this. Trying again sometimes works.')
    const block = [...message.content].reverse().find((b) => b.type === 'text')
    if (!block || block.type !== 'text') throw new PatternReadError('Claude returned nothing for this.')
    const costUsd = (message.usage.input_tokens * PRICE.input + message.usage.output_tokens * PRICE.output) / 1e6
    return { value: JSON.parse(block.text) as T, costUsd }
  } catch (e) {
    if (e instanceof PatternReadError) throw e
    if (e instanceof Anthropic.AuthenticationError) throw new PatternReadError('The Claude API key was not accepted. Check it on the More tab.')
    if (e instanceof Anthropic.PermissionDeniedError) throw new PatternReadError('This API key is not allowed to use the model. Check the key and that the account has credit.')
    if (e instanceof Anthropic.RateLimitError) throw new PatternReadError('The API account is being rate limited. Wait a minute and try again.')
    if (e instanceof Anthropic.BadRequestError) throw new PatternReadError(`Claude could not accept this request: ${e.message}`)
    if (e instanceof Anthropic.APIConnectionError) throw new PatternReadError('Could not reach Claude. Check your internet connection.')
    if (e instanceof Anthropic.APIError) throw new PatternReadError(`Claude returned an error (${e.status ?? 'unknown'}).`)
    if (e instanceof SyntaxError) throw new PatternReadError('The layout came back incomplete. Trying again usually works.')
    if (e instanceof Anthropic.AnthropicError) throw new PatternReadError(`The connection to Claude was cut off before it finished. Keep the app open and on screen while it reads, then try again. (${e.message})`)
    throw new PatternReadError(`Unexpected problem: ${e instanceof Error ? e.message : String(e)}`)
  } finally {
    wake?.release().catch(() => {})
  }
}

/** Send a pattern PDF to Claude and get back its layout. `onProgress` receives the characters written so far. */
export async function readPattern(pdf: Blob, size: string, apiKey: string, onProgress: (chars: number) => void = () => {}): Promise<ReadResult> {
  if (pdf.size > 30 * 1024 * 1024) throw new PatternReadError('That PDF is over 30 MB, which is more than can be sent in one go.')
  const { value, costUsd } = await ask<PatternRead>({ kind: 'pdf', blob: pdf }, instructions(size.trim()), SCHEMA, apiKey, onProgress)
  return { pattern: value, costUsd }
}

// ---- Reading one chart from a close-up picture ----

const CHART_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['columns', 'rows', 'lines', 'colors', 'warnings'],
  properties: {
    columns: { ...int, description: 'Stitches across the chart, counted from the grid and its column numbers.' },
    rows: { ...int, description: 'Rows in the chart, counted from the grid and its row numbers.' },
    lines: { type: 'array', description: 'Every line of the chart as drawn, top line first, each line left to right and exactly `columns` long.', items: { type: 'array', items: str } },
    colors: {
      type: 'array',
      description: 'Every color that appears in the chart, each with the key used in `lines`.',
      items: { type: 'object', additionalProperties: false, required: ['key', 'name', 'hex'], properties: { key: str, name: str, hex: { ...str, description: 'The #rrggbb of the squares as printed.' } } },
    },
    warnings: { type: 'array', items: str },
  },
} as const

export interface ChartRead { columns: number; rows: number; lines: string[][]; colors: { key: string; name: string; hex: string }[]; warnings: string[] }

const chartInstructions = (colors: ColorKey[], hint: string) => `This picture is a knitting chart from a pattern I own${hint ? ` (${hint})` : ''}. Transcribe it square by square so an app can show me the row I am on.

- First count the columns and rows from the grid lines and any numbers along the edges, and report them. Every line you return must have exactly that many squares.
- Work one row at a time, from the top line down, each line left to right. Count squares against the grid; do not estimate runs of the same color by eye.
- A square is a color key for colorwork, or one of these stitch symbols: ${SYMBOLS.map((y) => `"${y.s}" (${y.name})`).join(', ')}, or "" for a plain or empty square.
${colors.length
    ? `- These colors are already set up for the project: ${colors.map((c) => `${c.key} = ${c.name} (${c.hex})`).join('; ')}. Use those keys where the chart's colors match them, going by the chart's own key or legend if it has one. Add a new key only for a color that matches none of them.`
    : '- Name the colors with the keys the chart\'s legend uses (MC, CC1, A, B…), or MC, CC1, CC2 if it has none.'}
- List every color used in colors, with its key and the hex of the printed square.
- If part of the chart is cut off, blurred or too small to read, say exactly which rows or columns in warnings.`

/** Read one chart from a close-up picture of it. */
export async function readChart(image: Blob, colors: ColorKey[], hint: string, apiKey: string, onProgress: (chars: number) => void = () => {}): Promise<{ chart: ChartRead; costUsd: number }> {
  const { value, costUsd } = await ask<ChartRead>({ kind: 'image', blob: image }, chartInstructions(colors, hint.trim()), CHART_SCHEMA, apiKey, onProgress)
  return { chart: value, costUsd }
}

/** Turn a chart read into the section's chart, plus any colors the project does not have yet. */
export function toChart(r: ChartRead, existing: ColorKey[]): { chart: Chart | undefined; newColors: ColorKey[] } {
  const have = new Set(existing.map((c) => c.key))
  const newColors = r.colors.filter((c) => c.key.trim() && !have.has(c.key.trim())).map((c) => ({ key: c.key.trim(), name: c.name, hex: hexOk(c.hex) ? c.hex.toLowerCase() : '#bbbbbb' }))
  const allowed = new Set(['', ...have, ...newColors.map((c) => c.key), ...SYMBOLS.map((y) => y.s)])
  const width = Math.max(0, ...r.lines.map((l) => l.length))
  const used = new Set(r.lines.flat().map((x) => x.trim()))
  return {
    chart: width ? { cols: width, cells: r.lines.map((l) => Array.from({ length: width }, (_, i) => (allowed.has((l[i] ?? '').trim()) ? (l[i] ?? '').trim() : ''))) } : undefined,
    newColors: newColors.filter((c) => used.has(c.key)),
  }
}

const hexOk = (h: string) => /^#[0-9a-f]{6}$/i.test(h)

/** Turn what Claude read into the app's own sections, colors and finishing steps. */
export function toProjectParts(r: PatternRead): { sections: Section[]; colors: ColorKey[]; steps: Step[] } {
  const colors: ColorKey[] = r.colors.filter((c) => c.key.trim()).map((c) => ({ key: c.key.trim(), name: c.name, hex: hexOk(c.hex) ? c.hex.toLowerCase() : '#bbbbbb' }))
  const known = new Set(colors.map((c) => c.key))
  const keys = (list: string[]) => { const k = list.map((x) => x.trim()).filter((x) => known.has(x)); return k.length ? k : undefined }
  const allowed = new Set(['', ...known, ...SYMBOLS.map((y) => y.s)])
  const sections = r.sections.map((s): Section => {
    const steps = s.steps.filter((t) => t.rows > 0 || t.text.trim()).map((t) => ({ id: uid(), rows: Math.max(Math.round(t.rows), 1), text: t.text.trim(), colors: keys(t.colors) }))
    const width = Math.max(0, ...s.chart.map((line) => line.length))
    const section: Section = {
      id: uid(), name: s.name.trim() || 'Section', rows: Math.max(Math.round(s.rows_total), 0), rowsDone: 0,
      stStart: s.stitches_first_row > 0 ? s.stitches_first_row : undefined,
      stEnd: s.stitches_last_row > 0 ? s.stitches_last_row : undefined,
      notes: s.notes.trim() || undefined,
      steps: steps.length ? steps : undefined,
      repeats: steps.length && s.repeats > 1 ? Math.round(s.repeats) : undefined,
      colors: keys(s.colors),
      chart: width ? { cols: width, cells: s.chart.map((line) => Array.from({ length: width }, (_, i) => (allowed.has((line[i] ?? '').trim()) ? (line[i] ?? '').trim() : ''))) } : undefined,
    }
    normalizeSection(section)
    return section
  })
  const steps = r.finishing.filter((f) => f.name.trim()).map((f): Step => ({ id: uid(), name: f.name.trim(), done: false, minutes: f.minutes > 0 ? f.minutes : undefined }))
  return { sections, colors, steps }
}

/** Apply a read pattern to a project: the layout replaces sections and colors; details only fill blanks. */
export function applyPattern(p: Project, r: PatternRead): void {
  const parts = toProjectParts(r)
  p.sections = parts.sections
  p.colors = parts.colors
  if (!p.steps.length) p.steps = parts.steps
  if (!p.pattern) p.pattern = [r.name, r.designer && `by ${r.designer}`].filter(Boolean).join(' ')
  if (!p.size) p.size = r.size_used
  if (!p.gauge) p.gauge = r.gauge
  if (!p.needles) p.needles = r.needles
  if (!p.yardsNeeded && r.yardage > 0) p.yardsNeeded = r.yardage
}
