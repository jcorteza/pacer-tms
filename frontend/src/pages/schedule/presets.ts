/** Shortcuts for common hours. Fixed for now; the Configuration page will own them. */
export const PRESETS = [
  { name: 'Early', from: '05:00', to: '13:00' },
  { name: 'Mid', from: '09:00', to: '17:00' },
  { name: 'Late', from: '13:00', to: '21:00' },
] as const

export const presetFor = (from: string, to: string) => PRESETS.find((p) => p.from === from && p.to === to)
