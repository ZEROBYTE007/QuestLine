import {
  Children,
  isValidElement,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Map as MapIcon } from 'lucide-react'

type Props = {
  children: ReactNode
  value?: string | number
  onChange: (event: { target: { value: string } }) => void
  'aria-label'?: string
  className?: string
  disabled?: boolean
  title?: string
}
type Option = {
  children?: ReactNode
  value?: string | number
  disabled?: boolean
  'data-detail'?: string
}
export function Choice({
  children,
  value,
  onChange,
  'aria-label': label,
  className = '',
  disabled,
  title,
}: Props) {
  const root = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null),
    id = useId()
  const options = Children.toArray(children)
    .filter(isValidElement<Option>)
    .map(({ props: p }) => {
      const text = Children.toArray(p.children).join('')
      return { text, value: String(p.value ?? text), disabled: p.disabled, detail: p['data-detail'] }
    })
  const chosen = Math.max(
    0,
    options.findIndex((o) => o.value === String(value)),
  )
  const [cursor, move] = useState(-1),
    open = cursor >= 0
  const maps = label === 'Switch questline'
  const buffer = useRef({ text: '', at: 0 })
  function close() {
    buffer.current = { text: '', at: 0 }
    move(-1)
  }
  function toggle() {
    if (open) close()
    else move(options[chosen]?.disabled ? options.findIndex((o) => !o.disabled) : chosen)
  }
  function choose(i: number) {
    const item = options[i]
    if (!item || item.disabled) return
    close()
    root.current?.focus({ preventScroll: true })
    onChange({ target: { value: item.value } })
  }
  useLayoutEffect(() => {
    const b = root.current,
      p = panel.current
    if (!open || !b || !p) return
    function place() {
      const { innerWidth, innerHeight } = window
      const r = b!.getBoundingClientRect(),
        w = Math.min(innerWidth - 24, Math.max(r.width, maps ? 336 : 215))
      const above =
        r.top > innerHeight - r.bottom && innerHeight - r.bottom < Math.min(330, p!.scrollHeight + 20)
      const room = (above ? r.top : innerHeight - r.bottom) - 19
      Object.assign(p!.style, {
        width: w + 'px',
        maxHeight: Math.max(64, Math.min(room, 360)) + 'px',
        left:
          Math.max(12, Math.min(innerWidth - w - 12, maps ? r.left + (r.width - w) / 2 : r.left)) + 'px',
        top: above ? 'auto' : r.bottom + 7 + 'px',
        bottom: above ? innerHeight - r.top + 7 + 'px' : 'auto',
      })
    }
    function outside(e: Event) {
      const n = e.target as Node
      if (!b!.contains(n) && !p!.contains(n)) close()
    }
    place()
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('resize', place)
    document.addEventListener('scroll', place, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', place, true)
    }
  }, [open, maps])
  useLayoutEffect(() => {
    if (open) document.getElementById(id + '-' + cursor)?.scrollIntoView?.({ block: 'nearest' })
  }, [cursor])
  function key(e: KeyboardEvent) {
    if (e.key === 'Tab') {
      close()
      return
    }
    if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      close()
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (open) e.stopPropagation()
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      open ? choose(cursor) : toggle()
      return
    }
    const direction = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (direction || e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      let i = e.key === 'Home' ? -1 : e.key === 'End' ? options.length : open ? cursor : chosen
      const step = direction || (e.key === 'Home' ? 1 : -1)
      for (let j = 0; j < options.length; j++) {
        i = (i + step + options.length) % options.length
        if (!options[i].disabled) {
          move(i)
          break
        }
      }
    } else if (e.key.length === 1) {
      e.preventDefault()
      const now = Date.now()
      buffer.current = {
        text: (now - buffer.current.at > 650 ? '' : buffer.current.text) + e.key.toLowerCase(),
        at: now,
      }
      const i = options.findIndex(
        (o) => !o.disabled && o.text.toLowerCase().startsWith(buffer.current.text),
      )
      if (i >= 0) move(i)
    }
  }
  const host = root.current?.closest('dialog') ?? root.current?.ownerDocument.body
  return (
    <>
      <button
        type="button"
        ref={root}
        role="combobox"
        className={'ql-choice ' + className + (maps ? ' switch-map' : '')}
        aria-label={label}
        title={title || options[chosen]?.text}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? id + '-' + cursor : undefined}
        disabled={disabled || !options.length}
        onKeyDown={key}
        onBlur={close}
        onClick={() => {
          root.current?.focus({ preventScroll: true })
          toggle()
        }}
      >
        <span>{options[chosen]?.text}</span>
        <ChevronDown size={16} />
      </button>
      {open &&
        host &&
        createPortal(
          <div
            className={'ql-menu' + (maps ? ' map-menu' : '')}
            ref={panel}
            role="listbox"
            id={id}
            aria-label={label || 'Choices'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation()
              e.preventDefault()
            }}
          >
            {maps && <small>Questlines</small>}
            {options.map((o, i) => (
              <div
                id={id + '-' + i}
                key={i}
                role="option"
                aria-selected={i === chosen}
                aria-disabled={!!o.disabled}
                data-cursor={cursor === i}
                data-action={o.value === 'manage'}
                onClick={() => choose(i)}
              >
                {maps && o.value !== 'manage' && <MapIcon size={17} />}
                <span>
                  {o.text}
                  {o.detail && <em>{o.detail}</em>}
                </span>
                {chosen === i && <Check size={16} />}
              </div>
            ))}
          </div>,
          host,
        )}
    </>
  )
}
