import { z } from "zod"
import { CUARTAS_WORK_NAME, type CuartasCoveredShift } from "@/lib/calendar/cuartas"
import {
  externalShiftPeriods,
  mergeExternalShifts,
  type ExternalShiftPeriod,
  type ExternalShiftRecord,
} from "@/lib/calendar/external-shifts"
import { prisma } from "@/server/db"
import { authorizeExternalShiftEdit } from "@/server/external-pin"

export const dynamic = "force-dynamic"

const createShiftSchema = z.object({
  date: z.iso.date(),
  period: z.enum(externalShiftPeriods),
  anesthesiologist: z.string().trim().min(1).max(100),
})

const deleteShiftSchema = z.object({ id: z.string().min(1) })

function mapExternalShift(shift: { id: string; date: Date; period: string; anesthesiologist: string }) {
  return {
    id: shift.id,
    date: shift.date.toISOString().slice(0, 10),
    period: shift.period as ExternalShiftPeriod,
    anesthesiologist: shift.anesthesiologist,
  } satisfies ExternalShiftRecord
}

export async function GET() {
  try {
    const [external, cuartas] = await Promise.all([
      prisma.externalShift.findMany({ orderBy: [{ date: "asc" }, { period: "asc" }] }),
      prisma.shift.findMany({
        where: { work: { name: CUARTAS_WORK_NAME }, period: { in: [...externalShiftPeriods] } },
        orderBy: [{ date: "asc" }, { period: "asc" }],
      }),
    ])
    const cuartasShifts: CuartasCoveredShift[] = cuartas.map((shift) => ({
      id: shift.id,
      date: shift.date.toISOString().slice(0, 10),
      period: shift.period as ExternalShiftPeriod,
      anesthesiologist: shift.anesthesiologist ?? "Sin nombre registrado",
    }))
    return Response.json(mergeExternalShifts(cuartasShifts, external.map(mapExternalShift)))
  } catch {
    return Response.json({ error: "Base de datos local no disponible" }, { status: 503 })
  }
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: "El cuerpo debe ser JSON válido" }, { status: 400 })
  }

  const parsed = createShiftSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: "Turno externo inválido", details: parsed.error.flatten() }, { status: 400 })
  }

  try {
    const denied = await authorizeExternalShiftEdit(request)
    if (denied) return denied

    const { date, period, anesthesiologist } = parsed.data
    const shift = await prisma.externalShift.create({
      data: { date: new Date(`${date}T00:00:00.000Z`), period, anesthesiologist },
    })
    return Response.json({ ...mapExternalShift(shift), source: "EXTERNO" }, { status: 201 })
  } catch {
    return Response.json({ error: "No se pudo guardar el turno externo" }, { status: 503 })
  }
}

export async function DELETE(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: "El cuerpo debe ser JSON válido" }, { status: 400 })
  }

  const parsed = deleteShiftSchema.safeParse(body)
  if (!parsed.success) return Response.json({ error: "Identificador inválido" }, { status: 400 })

  try {
    const denied = await authorizeExternalShiftEdit(request)
    if (denied) return denied

    // Los turnos de Cuartas viven en Shift; aquí solo se borran los externos propios.
    const shift = await prisma.externalShift.findUnique({ where: { id: parsed.data.id } })
    if (!shift) return Response.json({ error: "No se encontró el turno externo" }, { status: 404 })
    await prisma.externalShift.delete({ where: { id: shift.id } })
    return Response.json({ removedId: shift.id })
  } catch {
    return Response.json({ error: "No se pudo eliminar el turno externo" }, { status: 503 })
  }
}
