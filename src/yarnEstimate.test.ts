import { describe, expect, it } from 'vitest'
import { knitFraction, parseAmount, patternCheck, yarnOutlook } from './yarnEstimate'

describe('yarnOutlook', () => {
  it('projects use to the end: 300 yd used at 25% means 900 more', () => {
    expect(yarnOutlook(1500, 1200, 0.25)).toEqual({ status: 'ok', used: 300, needMore: 900, spare: 300 })
  })
  it('flags a shortfall', () => {
    const o = yarnOutlook(1000, 700, 0.25)
    expect(o).toMatchObject({ status: 'short', needMore: 900, spare: -200 })
  })
  it('calls it tight when the spare is under a tenth of the total', () => {
    expect(yarnOutlook(1250, 950, 0.25)).toMatchObject({ status: 'tight', spare: 50 })
  })
  it('will not project without rows, amounts, enough progress or any use', () => {
    expect(yarnOutlook(1000, 900, null)).toEqual({ status: 'unknown', reason: 'no-progress' })
    expect(yarnOutlook(1000, undefined, 0.5)).toEqual({ status: 'unknown', reason: 'no-amounts' })
    expect(yarnOutlook(1000, 990, 0.02)).toEqual({ status: 'unknown', reason: 'too-early' })
    expect(yarnOutlook(1000, 1000, 0.5)).toEqual({ status: 'unknown', reason: 'nothing-used' })
  })
  it('stops projecting once the knitting is finished', () => {
    expect(yarnOutlook(1000, 100, 1)).toEqual({ status: 'done' })
  })
})

it('knitFraction is null without rows and stitch-weighted with them', () => {
  expect(knitFraction([])).toBeNull()
  expect(knitFraction([{ id: 'a', name: '', rows: 10, rowsDone: 5 }])).toBe(0.5)
})

describe('patternCheck', () => {
  it('uses the figure for your size when given', () => {
    expect(patternCheck(500, 400)?.status).toBe('ok')
    expect(patternCheck(300, 400)).toMatchObject({ status: 'short' })
  })
  it('falls back to the pattern range', () => {
    expect(patternCheck(2100, undefined, 1126, 2001)?.status).toBe('ok')
    expect(patternCheck(1000, undefined, 1126, 2001)?.status).toBe('short')
    expect(patternCheck(1500, undefined, 1126, 2001)?.status).toBe('depends')
    expect(patternCheck(1500)).toBeNull()
  })
})

it('parseAmount reads yards or grams', () => {
  expect(parseAmount('450')).toBe(450)
  expect(parseAmount('450 yd')).toBe(450)
  expect(parseAmount('62g', 4)).toBe(248)
  expect(parseAmount('62 g')).toBeUndefined()
  expect(parseAmount('lots')).toBeUndefined()
})
