import { useEffect, useState } from 'react'

export function useHash(): string {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => { setHash(location.hash); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash
}

/** Current time, refreshed every second while `active`. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    setNow(Date.now())
    if (!active) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [active])
  return now
}

export function useObjectUrl(blob?: Blob): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) { setUrl(undefined); return }
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

/** Text input that keeps its own state while typing and saves when you leave it. */
export function Field(props: {
  value: string | number | undefined
  onSave: (v: string) => void
  label?: string
  type?: string
  placeholder?: string
  multiline?: boolean
  className?: string
}) {
  const initial = props.value === undefined ? '' : String(props.value)
  const [v, setV] = useState(initial)
  useEffect(() => setV(initial), [initial])
  const common = {
    value: v,
    placeholder: props.placeholder,
    'aria-label': props.label ?? props.placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV(e.target.value),
    onBlur: () => { if (v !== initial) props.onSave(v) },
  }
  const input = props.multiline
    ? <textarea rows={3} {...common} />
    : <input type={props.type ?? 'text'} inputMode={props.type === 'number' ? 'decimal' : undefined} {...common} />
  if (!props.label) return <span className={props.className}>{input}</span>
  return <label className={'field ' + (props.className ?? '')}><span>{props.label}</span>{input}</label>
}

export const num = (v: string): number | undefined => {
  const n = parseFloat(v)
  return Number.isFinite(n) && n >= 0 ? n : undefined
}
