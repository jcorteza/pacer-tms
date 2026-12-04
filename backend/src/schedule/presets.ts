/** The shortcuts shifts start from, as clock times at the warehouse. Fixed for now; Configuration will own them. */
export const PRESET_IDS = ['early', 'mid', 'late'] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export const PRESETS: Record<PresetId, { name: string; from: string; to: string }> = {
  early: { name: 'Early', from: '05:00', to: '13:00' },
  mid: { name: 'Mid', from: '09:00', to: '17:00' },
  late: { name: 'Late', from: '13:00', to: '21:00' },
};
