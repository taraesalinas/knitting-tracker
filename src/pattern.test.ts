import { describe, expect, it } from 'vitest'
import type { Section } from './db'
import { blankChart, chartLine, normalizeSection, position, resizeChart } from './pattern'

const cable = (rowsDone: number): Section => {
  const s: Section = {
    id: 's', name: 'Cable panel', rows: 0, rowsDone, repeats: 3,
    steps: [{ id: 'a', rows: 1, text: 'C6F' }, { id: 'b', rows: 3, text: 'Work even' }, { id: 'c', rows: 4, text: 'Knit the knits' }],
  }
  normalizeSection(s)
  return s
}

describe('steps and repeats', () => {
  it('works out the row total from steps times repeats', () => {
    expect(cable(0).rows).toBe(24)
    expect(cable(99).rowsDone).toBe(24)
  })
  it('finds the step and repeat for the next row', () => {
    expect(position(cable(0))).toMatchObject({ row: 1, repeat: 1, repeats: 3, rowInRepeat: 1, rowsPerRepeat: 8, stepFrom: 1, stepTo: 1 })
    const p = position(cable(10))!
    expect(p).toMatchObject({ row: 11, repeat: 2, rowInRepeat: 3, stepFrom: 2, stepTo: 4 })
    expect(p.step?.text).toBe('Work even')
    expect(p.next?.text).toBe('Knit the knits')
  })
  it('wraps to the first step for the next repeat, and stops at the very end', () => {
    expect(position(cable(12))!.next?.text).toBe('C6F')
    expect(position(cable(20))!.next).toBeUndefined()
    expect(position(cable(24))).toBeNull()
  })
  it('handles a section with no steps', () => {
    expect(position({ id: 's', name: '', rows: 10, rowsDone: 4 })).toMatchObject({ row: 5, repeat: 1, rowInRepeat: 5 })
  })
})

describe('charts', () => {
  it('reads from the bottom line up and repeats', () => {
    const c = blankChart(4, 3)
    expect([1, 2, 3, 4].map((r) => chartLine(c, r))).toEqual([2, 1, 0, 2])
  })
  it('keeps row 1 in place when resized', () => {
    const c = blankChart(2, 2); c.cells[1][0] = 'A'
    const bigger = resizeChart(c, 3, 4)
    expect(bigger.cells).toHaveLength(4)
    expect(bigger.cells[3]).toEqual(['A', '', ''])
    expect(resizeChart(bigger, 1, 1).cells).toEqual([['A']])
  })
})
