import type { ReactNode } from 'react'

const PATHS: Record<string, ReactNode> = {
  brand: <><path d="M5 6l6 6-6 6" /><path d="M13 6l6 6-6 6" /></>,
  financials: <><path d="M12 3v18" /><path d="M16.5 7.5C16 6 14.3 5 12 5c-2.5 0-4.5 1.2-4.5 3.2 0 4.3 9 2.3 9 7 0 2-2 3.3-4.5 3.3-2.5 0-4.3-1.2-4.8-2.8" /></>,
 analytics: <><path d="M4 20h16" /><path d="M7 17v-5" /><path d="M12 17V6" /><path d="M17 17v-8" /></>,
 shipments: <><path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z" /><path d="M3 7.5L12 12l9-4.5" /><path d="M12 12v9" /></>,
  configuration: <><path d="M4 7h8" /><path d="M18 7h2" /><path d="M4 17h2" /><path d="M12 17h8" /><circle cx="15" cy="7" r="2.5" /><circle cx="9" cy="17" r="2.5" /></>,
  account: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>,
  clients: <><path d="M5 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17" /><path d="M16 9h2a1 1 0 0 1 1 1v11" /><path d="M3 21h18" /><path d="M9 7h3M9 11h3M9 15h3" /></>,
  carriers: <><path d="M2 6h12v10H2z" /><path d="M14 10h4l3 3v3h-7" /><circle cx="7" cy="18.5" r="1.8" /><circle cx="17" cy="18.5" r="1.8" /></>,
  star: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9L3.5 9.7l5.9-.8z" />,
  documents: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /><path d="M9 12h6" /><path d="M9 16h6" /></>,
  orders: <><path d="M3 4h2.5l2.2 10.5a1 1 0 0 0 1 .8h8.6a1 1 0 0 0 1-.76L20 8H6.2" /><circle cx="9.5" cy="19.5" r="1.5" /><circle cx="17" cy="19.5" r="1.5" /></>,
  team: <><circle cx="9" cy="7.5" r="3.5" /><path d="M2.5 19.5a6.5 6.5 0 0 1 13 0" /><path d="M16.5 4.6a3.5 3.5 0 0 1 0 6.8" /><path d="M18.5 14a6.5 6.5 0 0 1 3 5.5" /></>,
  schedule: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L20 20" /></>,
  collapse: <><path d="M4 5h16v14H4z" /><path d="M9 5v14" /><path d="M16 10l-2 2 2 2" /></>,
  expand: <><path d="M4 5h16v14H4z" /><path d="M9 5v14" /><path d="M14 10l2 2-2 2" /></>,
  plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
  chevron: <path d="M6 9l6 6 6-6" />,
  close: <><path d="M6 6l12 12" /><path d="M18 6L6 18" /></>,
  xcircle: <><circle cx="12" cy="12" r="9.6" /><path d="M8.8 8.8l6.4 6.4" /><path d="M15.2 8.8l-6.4 6.4" /></>,
  checkcircle: <><circle cx="12" cy="12" r="9.6" /><path d="M8 12.5l2.7 2.7L16 9.5" /></>,
  alert: <><path d="M12 3.5L2.5 20h19z" /><path d="M12 10v5" /><path d="M12 17.5v.5" /></>,
  book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5z" /><path d="M4 20.5A2.5 2.5 0 0 0 6.5 21H19v-3" /></>,
  lunch: <><path d="M7 3v6a2 2 0 0 0 4 0V3" /><path d="M9 11v10" /><path d="M17 21V3c-2.2 1.2-3.5 4-3.5 8H17" /></>,
  cup: <><path d="M5 8h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z" /><path d="M16 9.5h1.5a2.5 2.5 0 0 1 0 5H16" /><path d="M8 3.5v2" /><path d="M11.5 3.5v2" /></>,
  minuscircle: <><circle cx="12" cy="12" r="9" /><path d="M8 12h8" /></>,
  pluscircle: <><circle cx="12" cy="12" r="9" /><path d="M12 8v8" /><path d="M8 12h8" /></>,
  calendar: <><path d="M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" /><path d="M4 10h16" /><path d="M8.5 3v4" /><path d="M15.5 3v4" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" /></>,
  info: <><circle cx="12" cy="12" r="9.6" /><path d="M12 11v5.5" /><path d="M12 7.8h.01" /></>,
}

export type IconName = keyof typeof PATHS

/** Decorative line icon; the control that holds it carries the accessible name. */
export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color ?? 'currentColor'}
      strokeWidth={name === 'brand' || name === 'plus' || name === 'chevron' || name === 'close' ? 2.2 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flex: 'none' }}
    >
      {PATHS[name]}
    </svg>
  )
}
