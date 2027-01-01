import { useEffect, type ReactNode } from 'react'

/** A full-screen panel over the current page, for choosing from a long list. */
export default function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose])
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <header className="top"><h1>{title}</h1><button className="primary" onClick={onClose}>Done</button></header>
      <div className="sheetbody">{children}</div>
    </div>
  )
}
