import { describe, expect, it } from 'vitest'
import { emptyDoc, mergeDocs, sameDoc, type RProject, type SyncDoc } from './syncMerge'

const project = (sid: string, updatedAt: number, name = sid): RProject => ({
  sid, updatedAt, name, pattern: '', status: 'In progress', recipient: '', deadline: '', size: '', gauge: '',
  stoppedAt: '', notes: '', sections: [], steps: [], createdAt: 0,
})
const doc = (o: Partial<SyncDoc>): SyncDoc => ({ ...emptyDoc(), ...o })

describe('mergeDocs', () => {
  it('keeps records from both sides', () => {
    const m = mergeDocs(doc({ projects: [project('a', 1)] }), doc({ projects: [project('b', 1)] }))
    expect(m.projects.map((p) => p.sid)).toEqual(['a', 'b'])
  })
  it('takes the most recently saved copy of a record', () => {
    const phone = doc({ projects: [project('a', 5, 'phone edit')] })
    const laptop = doc({ projects: [project('a', 9, 'laptop edit')] })
    expect(mergeDocs(phone, laptop).projects[0].name).toBe('laptop edit')
    expect(mergeDocs(laptop, phone).projects[0].name).toBe('laptop edit')
  })
  it('lets a deletion beat an older save but not a newer one', () => {
    expect(mergeDocs(doc({ projects: [project('a', 5)] }), doc({ tombstones: { a: 7 } })).projects).toEqual([])
    expect(mergeDocs(doc({ projects: [project('a', 9)] }), doc({ tombstones: { a: 7 } })).projects).toHaveLength(1)
  })
  it('removes time and photos of a deleted project and frees its tools', () => {
    const phone = doc({ tombstones: { a: 10 } })
    const laptop = doc({
      projects: [project('a', 5)],
      sessions: [{ sid: 's', updatedAt: 20, projectSid: 'a', start: 0, end: 1 }],
      photos: [{ sid: 'ph', updatedAt: 20, projectSid: 'a', takenAt: 0 }],
      files: [{ sid: 'f', updatedAt: 20, projectSid: 'a', name: 'p.pdf', type: 'application/pdf', addedAt: 0 }],
      tools: [{ sid: 't', updatedAt: 3, projectSid: 'a', name: 'US 6', kind: '', size: '', place: '', loanedTo: '' }],
    })
    const m = mergeDocs(phone, laptop)
    expect(m.sessions).toEqual([])
    expect(m.photos).toEqual([])
    expect(m.files).toEqual([])
    expect(m.tools[0].projectSid).toBeNull()
    expect(m.tombstones).toMatchObject({ a: 10, s: 20, ph: 20, f: 20 })
  })
  it('carries kept documents, and reads a copy saved before they existed', () => {
    const file = { sid: 'f', updatedAt: 5, projectSid: 'a', name: 'p.pdf', type: 'application/pdf', addedAt: 1 }
    const old = { ...doc({ projects: [project('a', 1)] }), files: undefined } as unknown as SyncDoc
    expect(mergeDocs(doc({ projects: [project('a', 1)], files: [file] }), old).files).toEqual([file])
  })
  it('keeps the newer copy of the Ravelry data', () => {
    const older = doc({ ravelry: { syncedAt: 1, patterns: [], yarns: [] } })
    const newer = doc({ ravelry: { syncedAt: 2, patterns: [], yarns: [{ id: 1 } as any] } })
    expect(mergeDocs(older, newer).ravelry?.syncedAt).toBe(2)
    expect(mergeDocs(newer, doc({})).ravelry?.syncedAt).toBe(2)
  })
  it('gives the same result in either order and is stable when repeated', () => {
    const a = doc({ projects: [project('a', 5), project('c', 1)], tombstones: { z: 3 } })
    const b = doc({ projects: [project('a', 9), project('b', 2)], tombstones: { c: 4 } })
    const m = mergeDocs(a, b)
    expect(mergeDocs(b, a)).toEqual(m)
    expect(mergeDocs(m, a)).toEqual(m)
    expect(sameDoc(m, mergeDocs(m, b))).toBe(true)
    expect(sameDoc(a, b)).toBe(false)
  })
})
