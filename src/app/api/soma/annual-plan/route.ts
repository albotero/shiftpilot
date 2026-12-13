import {
  getSomaAnnualPlanKey,
  getSomaYearEndWindow,
  somaAnnualPlanSchema,
  somaTurnoIncludesNight,
  type SomaAnnualPlan,
} from "@/lib/calendar/annual-plan"
import type { Prisma } from "@prisma/client"
import { generateSomaAlternate, generateSomaRotation, getScheduledSomaDays } from "@/lib/calendar/soma-rotation"
import type { SomaStatus } from "@/lib/calendar/types"
import { prisma } from "@/server/db"

export const dynamic = "force-dynamic"

type PlannedShift = {
  date: Date
  period: "AM" | "PM" | "NOCHE"
  status: SomaStatus
  durationHours: number
}

function toPlannedShifts(days: ReturnType<typeof generateSomaRotation>): PlannedShift[] {
  return getScheduledSomaDays(days).flatMap((day) => {
    const date = new Date(`${day.date}T00:00:00.000Z`)
    const shifts: PlannedShift[] = (["AM", "PM"] as const).map((period) => ({
      date,
      period,
      status: day.status,
      durationHours: 6,
    }))
    if (day.status === "TURNO" && somaTurnoIncludesNight(day.date)) {
      shifts.push({ date, period: "NOCHE", status: "NOCHE", durationHours: 12 })
    }
    return shifts
  })
}

function getShiftKey(shift: { date: Date; period: string }) {
  return `${shift.date.toISOString().slice(0, 10)}:${shift.period}`
}

async function createMissingShifts(tx: Prisma.TransactionClient, workId: string, planned: PlannedShift[]) {
  if (planned.length === 0) return 0
  const dates = planned.map((shift) => shift.date)
  const existing = await tx.shift.findMany({
    where: { workId, date: { gte: dates[0], lte: dates[dates.length - 1] } },
    select: {
      date: true,
      period: true,
      status: true,
      durationHours: true,
      manualOverride: true,
      _count: { select: { coverages: true } },
    },
  })
  const expectedByKey = new Map(planned.map((shift) => [getShiftKey(shift), shift]))
  const existingByKey = new Map(existing.map((shift) => [getShiftKey(shift), shift]))

  for (const [key, shift] of existingByKey) {
    const expected = expectedByKey.get(key)
    if (shift.manualOverride || shift._count.coverages > 0) continue
    if (!expected || shift.status !== expected.status || shift.durationHours !== expected.durationHours) {
      throw new Error(`SHIFT_CONFLICT:${key}`)
    }
  }

  const missing = planned.filter((shift) => !existingByKey.has(getShiftKey(shift)))
  if (missing.length === 0) return 0
  const result = await tx.shift.createMany({
    data: missing.map((shift) => ({ ...shift, workId })),
    skipDuplicates: true,
  })
  return result.count
}

function collectPlannedShifts(plan: SomaAnnualPlan, plans: ReadonlyMap<number, SomaAnnualPlan>): PlannedShift[] {
  const planned = toPlannedShifts(
    generateSomaRotation(plan.mainStartDate, plan.mainEndDate, plan.anchorDate, plan.anchorStatus),
  )
  const previous = plans.get(plan.year - 1)
  if (previous?.yearEndMode === "ALTERNATE") {
    const window = getSomaYearEndWindow(previous, plan)
    if (window.endDate) planned.push(...toPlannedShifts(generateSomaAlternate(window.startDate, window.endDate)))
  }
  const next = plans.get(plan.year + 1)
  if (plan.yearEndMode === "ALTERNATE" && next) {
    const window = getSomaYearEndWindow(plan, next)
    if (window.endDate) planned.push(...toPlannedShifts(generateSomaAlternate(window.startDate, window.endDate)))
  }
  return planned
}

async function deletePlannedShifts(tx: Prisma.TransactionClient, workId: string, planned: PlannedShift[]) {
  if (planned.length === 0) return { deleted: 0, kept: 0 }
  const dates = planned.map((shift) => shift.date.getTime()).sort((first, second) => first - second)
  const expectedByKey = new Map(planned.map((shift) => [getShiftKey(shift), shift]))
  const existing = await tx.shift.findMany({
    where: { workId, date: { gte: new Date(dates[0]), lte: new Date(dates[dates.length - 1]) } },
    select: {
      id: true,
      date: true,
      period: true,
      status: true,
      durationHours: true,
      manualOverride: true,
      notes: true,
      anesthesiologist: true,
      reminderEnabled: true,
      _count: { select: { coverages: true } },
    },
  })

  const removableIds: string[] = []
  let kept = 0
  for (const shift of existing) {
    const expected = expectedByKey.get(getShiftKey(shift))
    if (!expected) continue
    const untouched =
      !shift.manualOverride &&
      shift._count.coverages === 0 &&
      !shift.notes &&
      !shift.anesthesiologist &&
      !shift.reminderEnabled &&
      shift.status === expected.status &&
      shift.durationHours === expected.durationHours
    if (untouched) removableIds.push(shift.id)
    else kept += 1
  }

  if (removableIds.length > 0) await tx.shift.deleteMany({ where: { id: { in: removableIds } } })
  return { deleted: removableIds.length, kept }
}

async function getPlans() {
  const settings = await prisma.appSetting.findMany({ where: { key: { startsWith: "soma.annualPlan." } } })
  const plans = new Map<number, SomaAnnualPlan>()
  for (const setting of settings) {
    const parsed = somaAnnualPlanSchema.safeParse(setting.value)
    if (parsed.success) plans.set(parsed.data.year, parsed.data)
  }
  return plans
}

export async function GET(request: Request) {
  const yearParam = new URL(request.url).searchParams.get("year")
  if (yearParam === null) {
    try {
      const plans = await getPlans()
      return Response.json([...plans.values()].sort((first, second) => first.year - second.year))
    } catch {
      return Response.json({ error: "Base de datos local no disponible" }, { status: 503 })
    }
  }

  const year = Number(yearParam)
  if (!Number.isInteger(year) || year < 1900 || year > 9998) {
    return Response.json({ error: "Año inválido" }, { status: 400 })
  }

  try {
    const setting = await prisma.appSetting.findUnique({ where: { key: getSomaAnnualPlanKey(year) } })
    if (!setting) return Response.json(null)
    const parsed = somaAnnualPlanSchema.safeParse(setting.value)
    if (!parsed.success) return Response.json({ error: "El plan guardado no es válido" }, { status: 500 })
    return Response.json(parsed.data)
  } catch {
    return Response.json({ error: "Base de datos local no disponible" }, { status: 503 })
  }
}

export async function PUT(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: "El cuerpo debe ser JSON válido" }, { status: 400 })
  }

  const parsed = somaAnnualPlanSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: "Plan anual inválido", details: parsed.error.flatten() }, { status: 400 })
  }

  const plan = parsed.data
  try {
    const plans = await getPlans()
    const storedPlan = plans.get(plan.year)
    const planChanged =
      storedPlan !== undefined &&
      (storedPlan.mainStartDate !== plan.mainStartDate ||
        storedPlan.mainEndDate !== plan.mainEndDate ||
        storedPlan.anchorDate !== plan.anchorDate ||
        storedPlan.anchorStatus !== plan.anchorStatus ||
        storedPlan.yearEndMode !== plan.yearEndMode)

    for (const other of plans.values()) {
      if (
        other.year !== plan.year &&
        plan.mainStartDate <= other.mainEndDate &&
        other.mainStartDate <= plan.mainEndDate
      ) {
        return Response.json({ error: `La secuencia principal se cruza con el plan ${other.year}.` }, { status: 409 })
      }
    }

    const work = await prisma.work.findUnique({ where: { name: "Soma" } })
    if (!work) return Response.json({ error: "Falta la configuración inicial de Soma" }, { status: 409 })

    const planMap = new Map(plans)
    planMap.set(plan.year, plan)
    const effectivePrevious = planMap.get(plan.year - 1)
    const effectiveNext = planMap.get(plan.year + 1)
    const mainShifts = toPlannedShifts(
      generateSomaRotation(plan.mainStartDate, plan.mainEndDate, plan.anchorDate, plan.anchorStatus),
    )
    const specialShiftSets: PlannedShift[][] = []

    if (effectivePrevious?.yearEndMode === "ALTERNATE") {
      const window = getSomaYearEndWindow(effectivePrevious, plan)
      if (window.endDate) {
        specialShiftSets.push(toPlannedShifts(generateSomaAlternate(window.startDate, window.endDate)))
      }
    }

    if (plan.yearEndMode === "ALTERNATE" && effectiveNext) {
      const window = getSomaYearEndWindow(plan, effectiveNext)
      if (window.endDate) {
        specialShiftSets.push(toPlannedShifts(generateSomaAlternate(window.startDate, window.endDate)))
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const removed =
        storedPlan && planChanged
          ? await deletePlannedShifts(tx, work.id, collectPlannedShifts(storedPlan, plans))
          : { deleted: 0, kept: 0 }
      const insertedMain = await createMissingShifts(tx, work.id, mainShifts)
      let insertedSpecial = 0
      for (const set of specialShiftSets) insertedSpecial += await createMissingShifts(tx, work.id, set)

      await tx.appSetting.upsert({
        where: { key: getSomaAnnualPlanKey(plan.year) },
        create: { key: getSomaAnnualPlanKey(plan.year), value: plan },
        update: { value: plan },
      })

      return { insertedMain, insertedSpecial, removed }
    })

    const yearEndWindow = getSomaYearEndWindow(plan, effectiveNext)
    return Response.json({
      plan,
      yearEndWindow,
      insertedMainShifts: result.insertedMain,
      insertedSpecialShifts: result.insertedSpecial,
      removedShifts: result.removed.deleted,
      keptShifts: result.removed.kept,
    })
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("SHIFT_CONFLICT:")) {
      const [date, period] = error.message.slice("SHIFT_CONFLICT:".length).split(":")
      return Response.json(
        {
          error: `Ya existe un turno distinto el ${date} (${period}) que no se puede regenerar; no se modificó ningún dato.`,
        },
        { status: 409 },
      )
    }
    return Response.json({ error: "No se pudo guardar el plan anual" }, { status: 503 })
  }
}

export async function DELETE(request: Request) {
  const year = Number(new URL(request.url).searchParams.get("year"))
  if (!Number.isInteger(year) || year < 1900 || year > 9998) {
    return Response.json({ error: "Año inválido" }, { status: 400 })
  }

  try {
    const plans = await getPlans()
    const plan = plans.get(year)
    if (!plan) return Response.json({ error: `No hay un plan guardado para ${year}.` }, { status: 404 })

    const work = await prisma.work.findUnique({ where: { name: "Soma" } })
    if (!work) return Response.json({ error: "Falta la configuración inicial de Soma" }, { status: 409 })

    const removed = await prisma.$transaction(async (tx) => {
      const result = await deletePlannedShifts(tx, work.id, collectPlannedShifts(plan, plans))
      await tx.appSetting.delete({ where: { key: getSomaAnnualPlanKey(year) } })
      return result
    })

    return Response.json({ year, deletedShifts: removed.deleted, keptShifts: removed.kept })
  } catch {
    return Response.json({ error: "No se pudo eliminar el plan anual" }, { status: 503 })
  }
}
