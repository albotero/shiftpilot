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

export function getCuartasRotationYear(rotation: CuartasRotation) {
  return Number(rotation.anchorDate.slice(0, 4))
}

/**
 * La secuencia de cada ancla solo es válida dentro del año calendario de su
 * fecha ancla; los días de años sin ancla quedan sin rotación.
 */
export function getCuartasRotationDays(
  rotations: ReadonlyMap<number, CuartasRotation>,
  startDate: string,
  endDate: string,
) {
  const statusByDate = new Map<string, SomaStatus>()
  const startYear = Number(startDate.slice(0, 4))
  const endYear = Number(endDate.slice(0, 4))

  for (let year = startYear; year <= endYear; year += 1) {
    const rotation = rotations.get(year)
    if (!rotation) continue
    const clampedStart = startDate > `${year}-01-01` ? startDate : `${year}-01-01`
    const clampedEnd = endDate < `${year}-12-31` ? endDate : `${year}-12-31`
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
