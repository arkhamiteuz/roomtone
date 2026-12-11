import { useEffect, useRef } from 'react'

type Props = { label: string; value: number; min: number; max: number; onChange: (value: number) => void }

export function MetreInput({ label, value, min, max, onChange }: Props) {
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (field.current && document.activeElement !== field.current) field.current.value = String(value)
  }, [value])
  return <input ref={field} aria-label={label} inputMode="decimal" type="number" min={min} max={max} step="any" defaultValue={value}
    onChange={e => {
      const number = e.currentTarget.valueAsNumber
      if (number >= min && number <= max) onChange(number)
    }}
    onBlur={e => { e.currentTarget.value = String(value) }}
    onKeyDown={e => {
      if (e.key === 'Enter') e.currentTarget.blur()
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      e.preventDefault()
      const direction = e.key === 'ArrowUp' ? 1 : -1
      const next = Math.min(max, Math.max(min, Math.round((value + direction * .05) * 100) / 100))
      e.currentTarget.value = String(next)
      onChange(next)
    }} />
}
