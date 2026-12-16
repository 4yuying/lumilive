export interface Mark {
  title: string
  start: number
  end?: number
}
export function clockSeconds(value: string): number
export function parseTimeline(value: string, duration?: number): Mark[]
