import { describe, expect, it } from 'vitest'
import { blankProject, type Project } from './db'
import { applyPattern, toChart, toProjectParts, type PatternRead } from './patternReader'

const read: PatternRead = {
  name: 'Harbor Hat', designer: 'A. Knitter', size_used: 'Adult M', gauge: '22 sts = 4 in', needles: 'US 6', yardage: 180,
  colors: [{ key: 'MC', name: 'Navy', hex: '#1F2A44' }, { key: 'CC', name: 'Cream', hex: 'cream' }, { key: ' ', name: '', hex: '' }],
  sections: [
    { name: 'Ribbing', notes: 'CO 96, join in the round.', rows_total: 0, repeats: 1, stitches_first_row: 96, stitches_last_row: 96, colors: ['MC'],
      steps: [{ rows: 10, text: '*K2, p2; rep from *', colors: ['MC'] }], chart: [] },
    { name: 'Colorwork', notes: '', rows_total: 0, repeats: 3, stitches_first_row: 96, stitches_last_row: 0, colors: ['MC', 'CC', 'ZZ'],
      steps: [{ rows: 4, text: 'Work chart', colors: ['MC', 'CC'] }], chart: [['MC', 'CC', 'weird'], ['CC', '•']] },
    { name: 'Crown', notes: '', rows_total: 12, repeats: 1, stitches_first_row: 96, stitches_last_row: 8, colors: [], steps: [], chart: [] },
  ],
  finishing: [{ name: 'Weave in ends', minutes: 15 }, { name: 'Block', minutes: 0 }],
  warnings: [],
}

describe('reading a pattern into a project', () => {
  const parts = toProjectParts(read)
  it('keeps valid colors and replaces an unusable swatch', () => {
    expect(parts.colors).toEqual([{ key: 'MC', name: 'Navy', hex: '#1f2a44' }, { key: 'CC', name: 'Cream', hex: '#bbbbbb' }])
  })
  it('builds sections with rows from steps and repeats', () => {
    expect(parts.sections.map((s) => [s.name, s.rows, s.repeats])).toEqual([['Ribbing', 10, undefined], ['Colorwork', 12, 3], ['Crown', 12, undefined]])
    expect(parts.sections[0]).toMatchObject({ stStart: 96, stEnd: 96, notes: 'CO 96, join in the round.', colors: ['MC'] })
    expect(parts.sections[2].steps).toBeUndefined()
    expect(parts.sections[1].stEnd).toBeUndefined()
  })
  it('squares off the chart and drops unknown color keys and symbols', () => {
    expect(parts.sections[1].colors).toEqual(['MC', 'CC'])
    expect(parts.sections[1].chart).toEqual({ cols: 3, cells: [['MC', 'CC', ''], ['CC', '•', '']] })
  })
  it('fills blank project details without overwriting what is there', () => {
    const p: Project = { ...blankProject(), size: 'Adult L' }
    applyPattern(p, read)
    expect(p).toMatchObject({ pattern: 'Harbor Hat by A. Knitter', size: 'Adult L', gauge: '22 sts = 4 in', needles: 'US 6', yardsNeeded: 180 })
    expect(p.steps.map((s) => [s.name, s.minutes])).toEqual([['Weave in ends', 15], ['Block', undefined]])
    expect(p.sections).toHaveLength(3)
  })
})

describe('reading a chart from a picture', () => {
  const existing = [{ key: 'MC', name: 'Navy', hex: '#1f2a44' }]
  it('uses existing color keys, adds new ones that are used, and squares off the grid', () => {
    const { chart, newColors } = toChart({
      columns: 3, rows: 2, warnings: [],
      lines: [['MC', 'CC1', 'MC'], ['CC1', ' MC ']],
      colors: [{ key: 'MC', name: 'Navy', hex: '#000000' }, { key: 'CC1', name: 'Cream', hex: '#F2EAD8' }, { key: 'CC2', name: 'Unused', hex: '#ff0000' }],
    }, existing)
    expect(chart).toEqual({ cols: 3, cells: [['MC', 'CC1', 'MC'], ['CC1', 'MC', '']] })
    expect(newColors).toEqual([{ key: 'CC1', name: 'Cream', hex: '#f2ead8' }])
  })
  it('returns no chart when nothing was read', () => {
    expect(toChart({ columns: 0, rows: 0, lines: [], colors: [], warnings: [] }, existing).chart).toBeUndefined()
  })
})
