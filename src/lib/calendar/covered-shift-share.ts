import { format } from "date-fns"
import { es } from "date-fns/locale"
import { formatPesos } from "@/lib/debt/payment-share"
import { addMoney } from "@/lib/money/integer"
import type { CoveredShiftDetail, CoveredShiftPeriod } from "./coverage-compensation"

export function formatCoveredShiftPeriodLabel(period: CoveredShiftPeriod) {
  if (period instanceof Date) return format(period, "MMMM yyyy", { locale: es })

  const start = new Date(`${period.startDate}T12:00:00`)
  const end = new Date(`${period.endDate}T12:00:00`)
  if (period.startDate === period.endDate) return format(start, "d MMM yyyy", { locale: es })

  const sameYear = period.startDate.slice(0, 4) === period.endDate.slice(0, 4)
  return `${format(start, sameYear ? "d MMM" : "d MMM yyyy", { locale: es })} – ${format(end, "d MMM yyyy", { locale: es })}`
}

export type CoveredShiftShareOptions = {
  includeDateDetails?: boolean
  includeAmounts?: boolean
}

export function buildCoveredShiftShareText(
  shifts: CoveredShiftDetail[],
  selectedIds: ReadonlySet<string>,
  period: CoveredShiftPeriod,
  { includeDateDetails = false, includeAmounts = true }: CoveredShiftShareOptions = {},
) {
  const selectedShifts = shifts.filter((shift) => selectedIds.has(shift.id))
  if (selectedShifts.length === 0) return ""

  const spansMultipleYears =
    !(period instanceof Date) && period.startDate.slice(0, 4) !== period.endDate.slice(0, 4)
  const detailDateFormat = spansMultipleYears ? "d MMM yyyy" : "d MMM"

  const shiftsByAnesthesiologist = new Map<string, CoveredShiftDetail[]>()
  for (const shift of selectedShifts) {
    const personShifts = shiftsByAnesthesiologist.get(shift.anesthesiologist) ?? []
    personShifts.push(shift)
    shiftsByAnesthesiologist.set(shift.anesthesiologist, personShifts)
  }

  const lines = [`*Jornadas cubiertas · ${formatCoveredShiftPeriodLabel(period)}*`]
  let totalJornadas = 0
  let totalAmountThousands = 0

  for (const [anesthesiologist, personShifts] of [...shiftsByAnesthesiologist].sort(([left], [right]) =>
    left.localeCompare(right, "es"),
  )) {
    const jornadas = personShifts.reduce((total, shift) => total + shift.jornadas, 0)
    const amountThousands = addMoney(...personShifts.map((shift) => shift.amountThousands))
    totalJornadas += jornadas
    totalAmountThousands = addMoney(totalAmountThousands, amountThousands)
    lines.push("", `*${anesthesiologist}*`)
    if (includeDateDetails) {
      const periodsByDate = new Map<string, Set<string>>()
      for (const shift of personShifts) {
        const periods = periodsByDate.get(shift.date) ?? new Set<string>()
        shift.period.split(" + ").forEach((period) => periods.add(period))
        periodsByDate.set(shift.date, periods)
      }
      for (const [date, periods] of periodsByDate) {
        lines.push(
          `• ${format(new Date(`${date}T12:00:00`), detailDateFormat, { locale: es })} · ${[...periods].sort().join(" + ")}`,
        )
      }
    }
    const jornadasLabel = `${jornadas} ${jornadas === 1 ? "jornada" : "jornadas"}`
    const personTotal = includeAmounts ? `${jornadasLabel} · ${formatPesos(amountThousands)}` : jornadasLabel
    lines.push(includeDateDetails ? `*Total: ${personTotal}*` : `• ${personTotal}`)
  }

  if (shiftsByAnesthesiologist.size > 1) {
    const totalJornadasLabel = `${totalJornadas} ${totalJornadas === 1 ? "jornada" : "jornadas"}`
    lines.push(
      "",
      `*Total: ${includeAmounts ? `${totalJornadasLabel} · ${formatPesos(totalAmountThousands)}` : totalJornadasLabel}*`,
    )
  }
  return lines.join("\n")
}
