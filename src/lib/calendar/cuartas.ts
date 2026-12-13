import { z } from "zod"
import { generateSomaRotation } from "./soma-rotation"
import type { SomaStatus } from "./types"

export const CUARTAS_WORK_NAME = "Cuartas"
export const CUARTAS_ROTATION_KEY_PREFIX = "cuartas.rotation."

export function getCuartasRotationKey(year: number) {
  return `${CUARTAS_ROTATION_KEY_PREFIX}${year}`
}

export const cuartasRotationSchema = z.object({
  anchorDate: z.iso.date(),
  anchorStatus: z.enum(["LIBRE", "R4", "R3", "R2", "R1", "TURNO"]),
})

export type CuartasRotation = z.infer<typeof cuartasRotationSchema>

export function getCuartasRotationYear(rotation: Pick<CuartasRotation, "anchorDate">) {
  return Number(rotation.anchorDate.slice(0, 4))
}

export type CuartasSequenceBounds = { startDate: string; endDate: string }

/**
 * La secuencia de Cuartas usa los mismos límites que la secuencia principal
 * del plan anual de su año (si existe); nunca sobrepasa el año calendario de
 * su ancla y los días fuera de los límites quedan sin rotación.
 */
export function getCuartasRotationDays(
  rotations: ReadonlyMap<number, CuartasRotation>,
  boundsByYear: ReadonlyMap<number, CuartasSequenceBounds>,
  startDate: string,
  endDate: string,
) {
  const statusByDate = new Map<string, SomaStatus>()
  const startYear = Number(startDate.slice(0, 4))
  const endYear = Number(endDate.slice(0, 4))

  for (let year = startYear; year <= endYear; year += 1) {
    const rotation = rotations.get(year)
    if (!rotation) continue
    const bounds = boundsByYear.get(year)
    const boundStart = bounds?.startDate ?? `${year}-01-01`
    const boundEnd = bounds?.endDate ?? `${year}-12-31`
    const yearStart = boundStart > `${year}-01-01` ? boundStart : `${year}-01-01`
    const yearEnd = boundEnd < `${year}-12-31` ? boundEnd : `${year}-12-31`
    const clampedStart = startDate > yearStart ? startDate : yearStart
    const clampedEnd = endDate < yearEnd ? endDate : yearEnd
    if (clampedStart > clampedEnd) continue
    for (const day of generateSomaRotation(clampedStart, clampedEnd, rotation.anchorDate, rotation.anchorStatus)) {
      statusByDate.set(day.date, day.status)
    }
  }

  return statusByDate
}

export const cuartasShiftPeriods = ["AM", "PM"] as const

export type CuartasShiftPeriod = (typeof cuartasShiftPeriods)[number]

export type CuartasCoveredShift = {
  id: string
  date: string
  period: CuartasShiftPeriod
  anesthesiologist: string
}
