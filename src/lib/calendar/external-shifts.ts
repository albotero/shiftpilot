import type { CuartasCoveredShift, CuartasShiftPeriod } from "./cuartas"

export const EXTERNAL_PIN_SETTING_KEY = "externos.editPin"
export const EXTERNAL_PIN_HEADER = "x-externos-pin"
export const EXTERNAL_PIN_STORAGE_KEY = "shiftpilot.externos.editPin"

export const externalShiftPeriods = ["AM", "PM"] as const

export type ExternalShiftPeriod = (typeof externalShiftPeriods)[number]

export type ExternalShiftSource = "EXTERNO" | "CUARTAS"

export type ExternalShiftEntry = {
  id: string
  date: string
  period: ExternalShiftPeriod
  anesthesiologist: string
  source: ExternalShiftSource
}

export type ExternalShiftRecord = {
  id: string
  date: string
  period: ExternalShiftPeriod
  anesthesiologist: string
}

/**
 * Los turnos de Cuartas también son externos: se mezclan con los propios
 * marcados con su origen para que el calendario los distinga por color.
 */
export function mergeExternalShifts(
  cuartas: readonly CuartasCoveredShift[],
  external: readonly ExternalShiftRecord[],
): ExternalShiftEntry[] {
  const entries: ExternalShiftEntry[] = [
    ...cuartas.map((shift) => ({ ...shift, source: "CUARTAS" as const })),
    ...external.map((shift) => ({ ...shift, source: "EXTERNO" as const })),
  ]
  return entries.sort(compareExternalShiftEntries)
}

const periodOrder: Record<CuartasShiftPeriod, number> = { AM: 0, PM: 1 }
const sourceOrder: Record<ExternalShiftSource, number> = { CUARTAS: 0, EXTERNO: 1 }

export function compareExternalShiftEntries(left: ExternalShiftEntry, right: ExternalShiftEntry) {
  return (
    left.date.localeCompare(right.date) ||
    periodOrder[left.period] - periodOrder[right.period] ||
    sourceOrder[left.source] - sourceOrder[right.source] ||
    left.anesthesiologist.localeCompare(right.anesthesiologist, "es")
  )
}

export function groupExternalShiftsByDate(entries: readonly ExternalShiftEntry[]) {
  const byDate = new Map<string, ExternalShiftEntry[]>()
  for (const entry of [...entries].sort(compareExternalShiftEntries)) {
    const dayEntries = byDate.get(entry.date) ?? []
    dayEntries.push(entry)
    byDate.set(entry.date, dayEntries)
  }
  return byDate
}

export function getExternalShiftTone(source: ExternalShiftSource) {
  return source === "CUARTAS" ? "cuartas-shift" : "external"
}
