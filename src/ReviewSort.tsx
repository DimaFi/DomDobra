import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"

const options = [
  { value: "newest", label: "Сначала новые" },
  { value: "oldest", label: "Сначала старые" },
  { value: "rating", label: "По оценке" },
]

export default function ReviewSort({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const selected = Math.max(0, options.findIndex(option => option.value === value))
  const [active, setActive] = useState(selected)

  useEffect(() => {
    if (!open) return
    list.current?.focus({ preventScroll: true })
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", closeOutside)
    return () => document.removeEventListener("pointerdown", closeOutside)
  }, [open])

  const close = () => { setOpen(false); trigger.current?.focus({ preventScroll: true }) }
  const choose = (index: number) => { onChange(options[index].value); close() }
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      setActive(index => (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length)
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault(); setActive(event.key === "Home" ? 0 : options.length - 1)
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault(); choose(active)
    } else if (event.key === "Escape") {
      event.preventDefault(); event.stopPropagation(); close()
    } else if (event.key === "Tab") {
      // Continue normal tab navigation from the trigger after closing the list.
      close()
    }
  }

  return <div className={"review-sort" + (open ? " is-open" : "")} ref={root}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false) }}>
    <span className="review-sort-label" id={id + "-label"}>Сортировка</span>
    <button type="button" className="review-sort-trigger" ref={trigger}
      aria-labelledby={id + "-label " + id + "-value"} aria-haspopup="listbox"
      aria-expanded={open} aria-controls={id + "-list"}
      onClick={() => { setActive(selected); setOpen(!open) }}
      onKeyDown={event => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault(); setActive(selected); setOpen(true)
        }
      }}>
      <span id={id + "-value"}>{options[selected].label}</span>
      <svg className="review-sort-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
    </button>
    <div className="review-sort-menu" aria-hidden={!open} inert={!open}>
      <div className="review-sort-options" id={id + "-list"} ref={list} role="listbox" tabIndex={-1}
        aria-labelledby={id + "-label"} aria-activedescendant={id + "-option-" + active} onKeyDown={keys}>
        {options.map((option, index) => <div key={option.value} id={id + "-option-" + index}
          role="option" aria-selected={value === option.value}
          className={"review-sort-option" + (active === index ? " is-active" : "")}
          onPointerMove={() => setActive(index)} onClick={() => choose(index)}>
          <span>{option.label}</span>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{visibility:value === option.value ? "visible" : "hidden"}}><path d="m3.5 8 3 3 6-6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </div>)}
      </div>
    </div>
  </div>
}
