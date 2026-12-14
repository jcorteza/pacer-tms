import type { RouteStop } from '../../api/types.ts'

/** A stop as typed: its coordinates stay text until they are checked. */
export type StopValues = { label: string; latitude: string; longitude: string }

export const stopsFrom = (stops: RouteStop[]): StopValues[] =>
  stops.map((stop) => ({ label: stop.label, latitude: String(stop.latitude), longitude: String(stop.longitude) }))

export const stopsToSend = (stops: StopValues[]): RouteStop[] =>
  stops.map((stop) => ({ label: stop.label.trim(), latitude: Number(stop.latitude), longitude: Number(stop.longitude) }))

export const stopsAreDifferent = (a: StopValues[], b: StopValues[]) =>
  JSON.stringify(stopsToSend(a)) !== JSON.stringify(stopsToSend(b))

/** Whether the text is a number within the range. */
const within = (text: string, limit: number) => text.trim() !== '' && Number.isFinite(Number(text)) && Math.abs(Number(text)) <= limit

/** What is wrong with each stop, as a message per field; undefined where it is fine. */
export type StopProblem = { label?: string; latitude?: string; longitude?: string } | undefined

export function stopProblems(stops: StopValues[]): StopProblem[] {
  return stops.map((stop, index) => {
    const n = index + 1
    const problem: NonNullable<StopProblem> = {}
    if (!stop.label.trim()) problem.label = `Stop ${n} needs a label.`
    if (!within(stop.latitude, 90)) problem.latitude = `Stop ${n} latitude must be between -90 and 90.`
    if (!within(stop.longitude, 180)) problem.longitude = `Stop ${n} longitude must be between -180 and 180.`
    return Object.keys(problem).length > 0 ? problem : undefined
  })
}
