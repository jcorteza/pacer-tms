import { useEffect, useId, useRef, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Icon } from './Icon.tsx'
import { Message } from './Message.tsx'

type Props = {
  title: string
  /** A line under the title. */
  caption?: string
  /** Room for a form in several sections. */
  wide?: boolean
  /** Left out, the dialog is only for reading: it has no buttons below. */
  submitLabel?: string
  /** A short line beside the buttons. */
  footnote?: string
  /** The button that closes without submitting. */
  cancelLabel?: string
  onSubmit?: () => void
  onClose: () => void
  /** What the cancel button and Escape do, if not close the dialog. */
  onCancel?: () => void
  busy?: boolean
  /** Disables the submit button, e.g. once a partial save means submitting again would duplicate work. */
  submitDisabled?: boolean
  /** A failure from the server, shown above the buttons. */
  error?: string | null
  children: ReactNode
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])'

/**
 * A dialog form. Focus moves to its first field on open, Tab stays inside it, Escape closes it,
 * and focus goes back to whatever opened it.
 */
export function Modal({ title, caption, wide, footnote, submitLabel, cancelLabel = 'Cancel', onSubmit, onClose, onCancel = onClose, busy, submitDisabled, error, children }: Props) {
  const titleId = useId()
  const dialog = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    // A field to type in, or else the close button, so Escape works either way.
    const fields = [...dialog.current!.querySelectorAll<HTMLElement>('input, select, textarea')]
    const first = fields.find((field) => !field.matches(':disabled')) ?? dialog.current!.querySelector<HTMLElement>('button')
    first?.focus()
    return () => opener?.focus()
  }, [])

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return onCancel()
    if (event.key !== 'Tab') return
    const items = [...(dialog.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]
    const [first, last] = [items[0], items[items.length - 1]]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit?.()
  }

  return (
    <div className="scrim">
      <div className={wide ? 'modal modal-wide' : 'modal'} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={dialog} onKeyDown={handleKeyDown}>
        <div className="modal-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {caption && <div className="caption">{caption}</div>}
          </div>
          <button className="icon-btn" type="button" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>
        <form noValidate onSubmit={handleSubmit}>
          <div className="modal-body">
            {children}
            {error && <Message tone="alert">{error}</Message>}
          </div>
          {submitLabel && (
            <div className="modal-foot">
              {footnote && <span className="caption modal-footnote">{footnote}</span>}
              <button className="btn-secondary" type="button" onClick={onCancel}>
                {cancelLabel}
              </button>
              <button className="btn" type="submit" disabled={busy || submitDisabled}>
                {submitLabel}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  )
}
