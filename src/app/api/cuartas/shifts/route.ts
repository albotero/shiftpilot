import { z } from "zod"
import { CUARTAS_WORK_NAME, cuartasShiftPeriods, type CuartasCoveredShift } from "@/lib/calendar/cuartas"
import { prisma } from "@/server/db"

export const dynamic = "force-dynamic"

const createShiftsSchema = z.object({
  date: z.iso.date(),
  periods: z.array(z.enum(cuartasShiftPeriods)).min(1),
  anesthesiologist: z.string().trim().min(1).max(100),
})

const deleteShiftSchema = z.object({ id: z.string().min(1) })

function mapShift(shift: { id: string; date: Date; period: string; anesthesiologist: string | null }) {
  return {
    id: shift.id,
    date: shift.date.toISOString().slice(0, 10),
    period: shift.period,
    anesthesiologist: shift.anesthesiologist ?? "Sin nombre registrado",
  } as CuartasCoveredShift
}

export async function GET() {
  try {
    const work = await prisma.work.findUnique({ where: { name: CUARTAS_WORK_NAME } })
    if (!work) return Response.json([])
    const shifts = await prisma.shift.findMany({
      where: { workId: work.id },
      orderBy: [{ date: "asc" }, { period: "asc" }],
    })
    return Response.json(shifts.map(mapShift))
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

  const parsed = createShiftsSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: "Turno cubierto inválido", details: parsed.error.flatten() }, { status: 400 })
  }

  const { date, periods, anesthesiologist } = parsed.data
  const shiftDate = new Date(`${date}T00:00:00.000Z`)

  try {
    const work = await prisma.work.upsert({
      where: { name: CUARTAS_WORK_NAME },
      create: { name: CUARTAS_WORK_NAME },
      update: {},
    })

    const shifts = await prisma.$transaction(
      [...new Set(periods)].map((period) =>
        prisma.shift.upsert({
          where: { workId_date_period: { workId: work.id, date: shiftDate, period } },
          create: {
            workId: work.id,
            date: shiftDate,
            period,
            status: "TURNO_OTRA_PERSONA",
            durationHours: period === "NOCHE" ? 12 : 6,
            manualOverride: true,
            anesthesiologist,
          },
          update: { status: "TURNO_OTRA_PERSONA", anesthesiologist },
        }),
      ),
    )

    return Response.json(shifts.map(mapShift), { status: 201 })
  } catch {
    return Response.json({ error: "No se pudo guardar el turno cubierto" }, { status: 503 })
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
    const shift = await prisma.shift.findUnique({ where: { id: parsed.data.id }, include: { work: true } })
    if (!shift || shift.work.name !== CUARTAS_WORK_NAME) {
      return Response.json({ error: "No se encontró el turno cubierto de Cuartas" }, { status: 404 })
    }
    await prisma.shift.delete({ where: { id: shift.id } })
    return Response.json({ removedId: shift.id })
  } catch {
    return Response.json({ error: "No se pudo eliminar el turno cubierto" }, { status: 503 })
  }
}
