import { describe, expect, it } from 'vitest'
import { mapFiles, mapProject, mapQueued, mapStatus, mapVolume, mapYarn } from './ravelry'

describe('Ravelry mapping', () => {
  it('maps statuses', () => {
    expect(mapStatus('Finished')).toBe('Done')
    expect(mapStatus('In progress')).toBe('In progress')
    expect(mapStatus('Hibernating')).toBe('Hibernating')
    expect(mapStatus('Frogged')).toBe('Frogged')
  })

  it('maps a stash entry using what is left, not what was bought', () => {
    const y = mapYarn({
      id: 7, name: 'Lace merino', colorway_name: 'Sage', dye_lot: '', location: null, permalink: 'lace-merino',
      stash_status: { name: 'In stash' }, first_photo: { small2_url: 'https://img/x.jpg' },
      primary_pack: { skeins: 3, total_yards: 900, total_grams: 300 },
      remaining_pack: { skeins: 1.5, total_yards: 450, total_grams: 150 },
    }, 'me')
    expect(y).toMatchObject({ id: 7, name: 'Lace merino', colorway: 'Sage', location: '', skeins: 1.5, yards: 450, grams: 150, imageUrl: 'https://img/x.jpg' })
    expect(y.url).toBe('https://www.ravelry.com/people/me/stash/lace-merino')
  })

  it('links a library pattern to its page, or to the library when it has none', () => {
    const links = { 10: { permalink: 'nice-hat', yardsMin: 241, yardsMax: 328 } }
    expect(mapVolume({ id: 1, pattern_id: 10, title: 'Nice Hat', author_name: 'A' }, 'me', links).url).toBe('https://www.ravelry.com/patterns/library/nice-hat')
    const book = mapVolume({ id: 2, pattern_id: null, title: 'A Book', cover_image_url: 'https://img/c.jpg' }, 'me', links)
    expect(book.url).toBe('https://www.ravelry.com/people/me/library')
    expect(book.imageUrl).toBe('https://img/c.jpg')
    expect(book.key).toBe('v2')
  })

  it('keeps the PDFs attached to a library entry', () => {
    const files = mapFiles({ volume_attachments: [
      { product_attachment_id: 11, filename: 'Hat_ENG.pdf', content_type: 'application/pdf' },
      { product_attachment_id: 12, filename: 'chart.png', content_type: 'image/png' },
    ] })
    expect(files).toEqual([{ id: 11, filename: 'Hat_ENG.pdf' }])
    expect(mapVolume({ id: 1, pattern_id: 10, title: 'Hat' }, 'me', {}, files).files).toEqual(files)
    expect(mapVolume({ id: 1, pattern_id: 10, title: 'Hat' }, 'me', {}, []).files).toBeUndefined()
  })

  it('maps a queue entry', () => {
    const q = mapQueued({ id: 5, pattern_id: 10, short_pattern_name: 'Nice Hat', pattern_author_name: 'A' }, 'me', { 10: { permalink: 'nice-hat', yardsMin: 241 } })
    expect(q).toMatchObject({ key: 'q5', source: 'queue', title: 'Nice Hat', author: 'A', yardsMin: 241 })
  })

  it('maps a project with its yarn and needles', () => {
    const p = mapProject({
      id: 99, name: 'Cardigan', pattern_name: 'Sunday', pattern_id: 10, status_name: 'Finished', made_for: '', finish_by: '2027/03/01',
      size: 'M', gauge: 18, row_gauge: 24, gauge_divisor: 4, gauge_pattern: 'stockinette', notes: 'hi', first_photo: { medium_url: 'https://img/p.jpg' },
      needle_sizes: [{ name: 'US 7  - 4.5 mm' }, { name: 'US 8  - 5.0 mm' }],
      packs: [{ stash_id: 7, yarn_name: 'Mohair', colorway: 'Teal' }, { stash_id: null, yarn_name: null, personal_name: null, colorway: null }],
    }, { 10: { permalink: 'sunday', yardsMin: 900, yardsMax: 1800 } })
    expect(p).toMatchObject({
      name: 'Cardigan', pattern: 'Sunday', status: 'Done', deadline: '2027-03-01', size: 'M', ravelryId: 99,
      gauge: '18 sts and 24 rows = 4in in stockinette', needles: 'US 7 - 4.5 mm, US 8 - 5.0 mm',
      coverUrl: 'https://img/p.jpg', patternUrl: 'https://www.ravelry.com/patterns/library/sunday',
      patternYardsMin: 900, patternYardsMax: 1800,
    })
    expect(p.yarns).toEqual([{ stashId: 7, name: 'Mohair', colorway: 'Teal' }, { stashId: undefined, name: 'Yarn', colorway: '' }])
    expect(p.sections).toEqual([])
  })
})
