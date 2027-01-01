import { describe, expect, it } from 'vitest'
import { detectGrid, matchColors, traceGrid, type Pixels } from './chartImage'

/** Draw a chart the way a pattern prints one: colored squares, thin dark grid lines, a pale margin with a stray dark mark. */
function draw(design: string[], colors: Record<string, [number, number, number]>, cell = 13, margin = 40): Pixels {
  const cols = design[0].length, rows = design.length
  const width = cols * cell + 1 + margin * 2, height = rows * cell + 1 + margin * 2
  const data = new Uint8ClampedArray(width * height * 4)
  const put = (x: number, y: number, c: [number, number, number]) => { const i = (y * width + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255 }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const gx = x - margin, gy = y - margin
    const inside = gx >= 0 && gy >= 0 && gx <= cols * cell && gy <= rows * cell
    if (!inside) put(x, y, x > 5 && x < 9 && y < 60 ? [30, 30, 30] : [243, 238, 236])
    else if (gx % cell === 0 || gy % cell === 0) put(x, y, [40, 40, 40])
    else { const jitter = ((x * 7 + y * 13) % 9) - 4; const c = colors[design[Math.floor(gy / cell)][Math.floor(gx / cell)]]; put(x, y, [c[0] + jitter, c[1] + jitter, c[2] + jitter]) }
  }
  return { width, height, data }
}

const COLORS: Record<string, [number, number, number]> = { w: [255, 255, 255], p: [232, 180, 208], k: [220, 115, 150], t: [90, 165, 186], g: [110, 156, 147], y: [227, 200, 120], o: [224, 134, 60] }
const design = Array.from({ length: 20 }, (_, r) => Array.from({ length: 30 }, (_, c) => 'wpktgyo'[(r * 3 + c * 5 + ((r * c) % 4)) % 7]).join(''))

describe('reading a chart from a picture', () => {
  const picture = draw(design, COLORS)
  const grid = detectGrid(picture)
  it('finds the grid and counts its squares', () => {
    expect(grid).toMatchObject({ cols: 30, rows: 20 })
    expect(Math.abs(grid!.x0 - 40)).toBeLessThan(1.5)
    expect(Math.abs(grid!.y1 - (40 + 20 * 13))).toBeLessThan(1.5)
  })
  it('recovers every square and exactly the colors used', () => {
    const traced = traceGrid(picture, grid!)
    expect(traced.palette).toHaveLength(7)
    const letterOf = matchColors(traced.palette.map((c) => c.hex), Object.entries(COLORS).map(([key, c]) => ({ key, hex: '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('') })))
    expect(traced.cells.map((line) => line.map((i) => letterOf[i]).join(''))).toEqual(design)
  })
  it('reports no grid for a blank picture', () => {
    expect(detectGrid({ width: 50, height: 50, data: new Uint8ClampedArray(50 * 50 * 4).fill(240) })).toBeNull()
  })
})

it('matches found colors to existing ones, each used once', () => {
  expect(matchColors(['#fefefe', '#e0863c', '#123456'], [{ key: 'A', hex: '#ffffff' }, { key: 'C', hex: '#e58a3a' }])).toEqual(['A', 'C', ''])
  expect(matchColors(['#ffffff', '#fafafa'], [{ key: 'A', hex: '#ffffff' }])).toEqual(['A', ''])
})
