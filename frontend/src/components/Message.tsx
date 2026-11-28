import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon.tsx'

export type Tone = 'info' | 'status' | 'warning' | 'alert'

/** Each tone has its own icon so meaning never rests on colour alone. */
const ICONS: Record<Tone, IconName> = { info: 'info', status: 'checkcircle', warning: 'alert', alert: 'xcircle' }

type Props = {
  tone?: Tone
  title?: string
  /** No background, for where a filled message would crowd a neighbouring control. */
  plain?: boolean
  className?: string
  children: ReactNode
}

/** A block message. Alerts are announced at once; the other tones are announced politely. */
export function Message({ tone = 'info', title, plain, className, children }: Props) {
  const classes = ['message', `message-${tone}`, plain && 'message-plain', className]
  return (
    <div className={classes.filter(Boolean).join(' ')} role={tone === 'alert' ? 'alert' : 'status'}>
      <Icon name={ICONS[tone]} size={20} />
      <div>
        {title && <div className="message-title">{title}</div>}
        <div>{children}</div>
      </div>
    </div>
  )
}
