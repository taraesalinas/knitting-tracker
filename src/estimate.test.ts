import { describe, expect, it } from 'vitest'
import { estimate, formatDuration, sectionDone, sectionTotal } from './estimate'
import type { Section } from './db'

const sec = (o: Partial<Section>): Section => ({ id: 'x', name: 's', rows: 100, rowsDone: 0, ...o })
const HOUR = 3600000

describe('section work', () => {
  it('counts rows when no stitch counts are given', () => {
    expect(sectionTotal(sec({ rows: 40 }))).toBe(40)
    expect(sectionDone(sec({ rows: 40, rowsDone: 10 }))).toBe(10)
  })
  it('weights growing rows: halfway by rows is a quarter by stitches on a triangle', () => {
    const s = sec({ rows: 100, rowsDone: 50, stStart: 0.0001, stEnd: 200 })
    expect(sectionDone(s) / sectionTotal(s)).toBeCloseTo(0.25, 3)
  })
  it('clamps rows done to the section length', () => {
    const s = sec({ rows: 10, rowsDone: 99, stStart: 20, stEnd: 40 })
    expect(sectionDone(s)).toBe(sectionTotal(s))
  })
})

describe('estimate', () => {
  it('projects remaining time from pace so far', () => {
    const e = estimate({ sections: [sec({ rows: 100, rowsDone: 25 })], steps: [] }, [{ projectId: 1, start: 0, end: HOUR }], HOUR)
    expect(e.fraction).toBe(0.25)
    expect(e.remainingMs).toBe(3 * HOUR)
  })
  it('adds unfinished finishing steps', () => {
    const e = estimate(
      { sections: [sec({ rows: 10, rowsDone: 10 })], steps: [{ id: 'a', name: 'Block', done: false, minutes: 30 }, { id: 'b', name: 'Seam', done: true, minutes: 60 }] },
      [], 0)
    expect(e.remainingMs).toBe(30 * 60000)
  })
  it('gives no estimate without logged time', () => {
    expect(estimate({ sections: [sec({ rowsDone: 5 })], steps: [] }, [], 0).remainingMs).toBeNull()
  })
  it('counts a running timer', () => {
    const e = estimate({ sections: [sec({ rowsDone: 50 })], steps: [] }, [{ projectId: 1, start: 0, end: null }], HOUR)
    expect(e.remainingMs).toBe(HOUR)
  })
})

it('formats durations', () => {
  expect(formatDuration(45 * 60000)).toBe('45m')
  expect(formatDuration(2 * HOUR)).toBe('2h')
  expect(formatDuration(2.5 * HOUR)).toBe('2h 30m')
})
