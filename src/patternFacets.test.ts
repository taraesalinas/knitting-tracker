import { describe, expect, it } from 'vitest'
import type { Pattern } from './db'
import { groupPatterns, typeOf } from './patternFacets'

const pat = (o: Partial<Pattern>): Pattern => ({ key: o.title ?? 'k', source: 'library', title: 'T', author: '', url: '', ...o })

describe('pattern facets', () => {
  it('reads the kind of item from the category chain', () => {
    expect(typeOf(['Cardigan', 'Sweater', 'Clothing', 'Categories'])).toEqual({ type: 'Sweater', subtype: 'Cardigan' })
    expect(typeOf(['Beanie, Toque', 'Hat', 'Accessories', 'Categories'])).toEqual({ type: 'Hat', subtype: 'Beanie, Toque' })
    expect(typeOf(['Scarf', 'Neck / Torso', 'Accessories', 'Categories'])).toEqual({ type: 'Scarf', subtype: undefined })
    expect(typeOf(['Mid-calf', 'Socks', 'Feet / Legs', 'Accessories', 'Categories'])).toEqual({ type: 'Socks', subtype: 'Mid-calf' })
    expect(typeOf([])).toEqual({})
  })
  const list = [
    pat({ title: 'B hat', type: 'Hat', weight: 'Worsted', yardsMin: 180 }),
    pat({ title: 'A hat', type: 'Hat', weight: 'Fingering', yardsMin: 250 }),
    pat({ title: 'Pullover', type: 'Sweater', weight: 'Fingering', yardsMin: 1100, yardsMax: 2000 }),
    pat({ title: 'Mystery' }),
  ]
  const shape = (facet: Parameters<typeof groupPatterns>[1]) => groupPatterns(list, facet).map((g) => [g.heading, g.patterns.map((p) => p.title)])
  it('groups by type with unknowns last', () => {
    expect(shape('type')).toEqual([['Hat', ['A hat', 'B hat']], ['Sweater', ['Pullover']], ['Type not given', ['Mystery']]])
  })
  it('groups by weight from finest to heaviest', () => {
    expect(shape('weight')).toEqual([['Fingering', ['A hat', 'Pullover']], ['Worsted', ['B hat']], ['Weight not given', ['Mystery']]])
  })
  it('groups by yardage in rising bands', () => {
    expect(shape('yardage')).toEqual([['Under 200 yd', ['B hat']], ['200–400 yd', ['A hat']], ['800–1,500 yd', ['Pullover']], ['Yardage not given', ['Mystery']]])
  })
})
