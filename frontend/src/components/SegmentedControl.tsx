export type Segment = { value: string; label: string; count: number }

type Props = { label: string; segments: Segment[]; value: string; onChange: (value: string) => void }

/** A row of mutually exclusive choices, each showing how many it covers. */
export function SegmentedControl({ label, segments, value, onChange }: Props) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {segments.map((segment) => (
        <button key={segment.value} type="button" aria-pressed={segment.value === value} onClick={() => onChange(segment.value)}>
          {segment.label} <span className="segment-count">{segment.count}</span>
        </button>
      ))}
    </div>
  )
}
