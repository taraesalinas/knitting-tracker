// Reads a colorwork chart from a picture by measuring it: find the grid lines, then take the printed
// color of every square. No AI is involved, so a large chart is as easy as a small one.

export interface Pixels { width: number; height: number; data: Uint8ClampedArray }
export interface Grid { x0: number; x1: number; y0: number; y1: number; cols: number; rows: number }
export interface Traced { cols: number; rows: number; cells: number[][]; palette: { hex: string; count: number }[] }

const luma = (p: Pixels): Float32Array => {
  const out = new Float32Array(p.width * p.height)
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = 0.299 * p.data[j] + 0.587 * p.data[j + 1] + 0.114 * p.data[j + 2]
  return out
}

/** For each column (or row), how many pixels sit on a thin dark line: darker than the pixels two to either side. */
function lineScores(L: Float32Array, w: number, h: number, vertical: boolean, from: number, to: number): Float32Array {
  const n = vertical ? w : h
  const scores = new Float32Array(n)
  for (let a = 2; a < n - 2; a++) {
    let count = 0
    for (let b = from; b < to; b++) {
      const here = vertical ? L[b * w + a] : L[a * w + b]
      const before = vertical ? L[b * w + a - 2] : L[(a - 2) * w + b]
      const after = vertical ? L[b * w + a + 2] : L[(a + 2) * w + b]
      if (here + 18 < before && here + 18 < after) count++
    }
    scores[a] = count
  }
  return scores
}

/** Positions of lines that run most of the way across, as the centers of runs of high-scoring columns. */
function peaks(scores: Float32Array, share: number): number[] {
  const max = scores.reduce((m, v) => Math.max(m, v), 0)
  if (max <= 0) return []
  const out: number[] = []
  let start = -1
  for (let i = 0; i <= scores.length; i++) {
    const on = i < scores.length && scores[i] >= share * max
    if (on && start < 0) start = i
    if (!on && start >= 0) { out.push((start + i - 1) / 2); start = -1 }
  }
  // Lines closer than 3px are one line drawn thick, or a colored outline beside a grid line.
  return out.filter((p, i) => i === 0 || p - out[i - 1] > 3)
}

/** The regular run of lines: its first and last line and how many cells lie between. */
function span(lines: number[]): { first: number; last: number; cells: number } | null {
  if (lines.length < 3) return null
  const gaps = lines.slice(1).map((p, i) => p - lines[i]).sort((a, b) => a - b)
  const step = gaps[Math.floor(gaps.length / 4)] // the lower quartile ignores gaps where a line was missed
  if (step < 4) return null
  const regular = (gap: number) => { const k = Math.round(gap / step); return k >= 1 && k <= 4 && Math.abs(gap - k * step) < 0.3 * step }
  // Take the longest stretch of evenly spaced lines; stray lines from text or a legend fall outside it.
  let best = [0, 0], from = 0
  for (let i = 1; i <= lines.length; i++) {
    if (i === lines.length || !regular(lines[i] - lines[i - 1])) {
      if (lines[i - 1] - lines[from] > lines[best[1]] - lines[best[0]]) best = [from, i - 1]
      from = i
    }
  }
  const first = lines[best[0]], last = lines[best[1]]
  const inside = lines.slice(best[0], best[1] + 1)
  const fine = inside.slice(1).map((p, i) => p - inside[i]).filter((g) => g < 1.5 * step)
  const mean = fine.length ? fine.reduce((a, b) => a + b, 0) / fine.length : step
  const cells = Math.round((last - first) / mean)
  return cells >= 2 ? { first, last, cells } : null
}

/** Find the chart's grid in a picture. null when no regular grid stands out. */
export function detectGrid(p: Pixels): Grid | null {
  const L = luma(p)
  let xs = span(peaks(lineScores(L, p.width, p.height, true, 0, p.height), 0.5))
  let ys = span(peaks(lineScores(L, p.width, p.height, false, 0, p.width), 0.5))
  if (!xs || !ys) return null
  // Look again counting only inside the grid found so far, so text and other charts around it stop mattering.
  for (let pass = 0; pass < 2; pass++) {
    const nx = span(peaks(lineScores(L, p.width, p.height, true, Math.floor(ys.first), Math.ceil(ys.last)), 0.45))
    const ny = span(peaks(lineScores(L, p.width, p.height, false, Math.floor(xs.first), Math.ceil(xs.last)), 0.45))
    if (!nx || !ny) break
    xs = nx; ys = ny
  }
  return { x0: xs.first, x1: xs.last, y0: ys.first, y1: ys.last, cols: xs.cells, rows: ys.cells }
}

const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
export const rgbOf = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
/** sRGB to CIELAB, where distance tracks how different two colors look rather than how their numbers differ. */
function lab([r, g, b]: [number, number, number]): [number, number, number] {
  const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  const R = lin(r), G = lin(g), B = lin(b)
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
/** How different two colors look. About 2 is just noticeable; distinct yarn colors on a chart are 15 or more apart. */
export const colorDistance = (a: [number, number, number], b: [number, number, number]) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) }

/** Take the color at the middle of every square and sort the squares into the distinct colors found. */
export function traceGrid(p: Pixels, g: Grid): Traced {
  const cw = (g.x1 - g.x0) / g.cols, ch = (g.y1 - g.y0) / g.rows
  const colors: [number, number, number][][] = []
  for (let r = 0; r < g.rows; r++) {
    const line: [number, number, number][] = []
    for (let c = 0; c < g.cols; c++) {
      // The middle third of the square, clear of grid lines and of neighbors if the grid is slightly off.
      const xa = Math.round(g.x0 + (c + 0.34) * cw), xb = Math.max(xa + 1, Math.round(g.x0 + (c + 0.66) * cw))
      const ya = Math.round(g.y0 + (r + 0.34) * ch), yb = Math.max(ya + 1, Math.round(g.y0 + (r + 0.66) * ch))
      let R = 0, G = 0, B = 0, n = 0
      for (let y = ya; y < yb && y < p.height; y++) for (let x = xa; x < xb && x < p.width; x++) {
        const i = (y * p.width + x) * 4
        R += p.data[i]; G += p.data[i + 1]; B += p.data[i + 2]; n++
      }
      line.push(n ? [R / n, G / n, B / n] : [255, 255, 255])
    }
    colors.push(line)
  }
  // Group squares whose colors are close; print and photo noise is far smaller than the gap between yarn colors.
  const groups: { sum: [number, number, number]; count: number }[] = []
  const mean = (q: { sum: [number, number, number]; count: number }): [number, number, number] => [q.sum[0] / q.count, q.sum[1] / q.count, q.sum[2] / q.count]
  const nearest = (c: [number, number, number], among = groups) => among.reduce((best, q, i) => { const d = colorDistance(c, mean(q)); return d < best.d ? { i, d } : best }, { i: -1, d: Infinity })
  for (const line of colors) for (const c of line) {
    const hit = nearest(c)
    if (hit.d < 9) { const q = groups[hit.i]; q.sum[0] += c[0]; q.sum[1] += c[1]; q.sum[2] += c[2]; q.count++ } else groups.push({ sum: [...c], count: 1 })
  }
  // A color on only a square or two is a smudge, not a yarn. A slightly larger group that sits close to a
  // much bigger one is that same color caught at a blurry edge. Fold both into their nearest neighbor.
  const total = g.cols * g.rows
  let palette = [...groups].sort((a, b) => b.count - a.count)
  for (let i = palette.length - 1; i > 0; i--) {
    const q = palette[i]
    const others = palette.filter((_, j) => j !== i)
    const near = nearest(mean(q), others)
    if (q.count < Math.max(2, total * 0.002) || (q.count < total * 0.015 && near.d < 18 && others[near.i].count > 4 * q.count)) {
      const into = others[near.i]
      into.sum[0] += q.sum[0]; into.sum[1] += q.sum[1]; into.sum[2] += q.sum[2]; into.count += q.count
      palette = others
    }
  }
  const cells = colors.map((line) => line.map((c) => nearest(c, palette).i))
  const counts = palette.map(() => 0)
  cells.forEach((line) => line.forEach((i) => counts[i]++))
  return { cols: g.cols, rows: g.rows, cells, palette: palette.map((q, i) => ({ hex: hex(...mean(q)), count: counts[i] })) }
}

/** Suggest which existing color each found color is, closest pairs first and each existing color used once. */
export function matchColors(found: string[], existing: { key: string; hex: string }[]): string[] {
  const pairs = found.flatMap((f, i) => existing.map((e) => ({ i, key: e.key, d: colorDistance(rgbOf(f), rgbOf(e.hex)) }))).filter((x) => x.d < 25).sort((a, b) => a.d - b.d)
  const out = found.map(() => '')
  const used = new Set<string>()
  for (const x of pairs) if (!out[x.i] && !used.has(x.key)) { out[x.i] = x.key; used.add(x.key) }
  return out
}

/** Decode a picture into pixels, scaled down if it is very large. */
export async function pixelsOf(file: Blob, max = 3000): Promise<Pixels> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return { data, width, height }
}
