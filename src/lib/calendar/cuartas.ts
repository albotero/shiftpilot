import { z } from "zod"

export const CUARTAS_WORK_NAME = "Cuartas"
export const CUARTAS_ROTATION_KEY = "cuartas.rotation"

export const cuartasRotationSchema = z.object({
  anchorDate: z.iso.date(),
  anchorStatus: z.enum(["LIBRE", "R4", "R3", "R2", "R1", "TURNO"]),
})

export type CuartasRotation = z.infer<typeof cuartasRotationSchema>

export const cuartasShiftPeriods = ["AM", "PM", "NOCHE"] as const

export type CuartasShiftPeriod = (typeof cuartasShiftPeriods)[number]

export type CuartasCoveredShift = {
  id: string
  date: string
  period: CuartasShiftPeriod
  anesthesiologist: string
}
