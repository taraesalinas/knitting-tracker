import { describe, expect, it } from 'vitest'
import type { Yarn } from './db'
import { colorFamily, fibersOf, groupYarns } from './yarnFacets'

const yarn = (o: Partial<Yarn>): Yarn => ({ id: 1, name: 'Y', colorway: '', dyeLot: '', location: '', status: 'In stash', url: '', ...o })

describe('yarn facets', () => {
  it('prefers Ravelry color family, then guesses from the colorway', () => {
    expect(colorFamily('Blue', 'Mulberry')).toBe('Blue')
    expect(colorFamily(null, '598 Mulberry')).toBe('Purple')
    expect(colorFamily(null, 'Teal')).toBe('Blue-green')
    expect(colorFamily(null, '15003 Charcoal')).toBe('Gray')
    expect(colorFamily(null, 'Meridian Heather')).toBe('')
    expect(colorFamily(null, '24014 Merlot heather')).toBe('Red')
    expect(colorFamily(null, 'Under the sea')).toBe('Blue')
    expect(colorFamily(null, '6873 Pool')).toBe('Blue-green')
    expect(colorFamily(null, 'Xyzzy')).toBe('')
  })
  it('orders fibers by share, or reads them from the name', () => {
    expect(fibersOf([{ name: 'Silk', percentage: 30 }, { name: 'Mohair', percentage: 70 }], 'x')).toEqual(['Mohair', 'Silk'])
    expect(fibersOf([], '2/30NM lace weight cashmere 30% / merino 70%')).toEqual(['Cashmere', 'Merino'])
    expect(fibersOf([], 'Mystery yarn')).toEqual([])
  })
  it('groups by weight from finest to heaviest with unknowns last', () => {
    const g = groupYarns([yarn({ id: 1, name: 'B', weight: 'Worsted' }), yarn({ id: 2, name: 'A', weight: 'Lace' }), yarn({ id: 3, name: 'C' }), yarn({ id: 4, name: 'A', weight: 'Worsted' })], 'weight')
    expect(g.map((x) => [x.heading, x.yarns.map((y) => y.id)])).toEqual([['Lace', [2]], ['Worsted', [4, 1]], ['Weight not recorded', [3]]])
  })
  it('groups by color family and by main fiber', () => {
    const ys = [yarn({ id: 1, colorFamily: 'Blue', fibers: ['Wool', 'Silk'] }), yarn({ id: 2, colorFamily: 'Red', fibers: ['Alpaca'] }), yarn({ id: 3 })]
    expect(groupYarns(ys, 'color').map((x) => x.heading)).toEqual(['Red', 'Blue', 'Color not recognised'])
    expect(groupYarns(ys, 'fiber').map((x) => x.heading)).toEqual(['Alpaca', 'Wool', 'Fiber not recorded'])
    expect(groupYarns(ys, 'name')).toHaveLength(1)
  })
})
