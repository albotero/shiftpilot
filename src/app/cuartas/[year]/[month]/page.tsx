import Link from "next/link"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { addMonths, format, isSameMonth, isToday, subMonths } from "date-fns"
import { es } from "date-fns/locale"
import { ChevronLeft, ChevronRight, LayoutDashboard } from "lucide-react"
import { getColombianHoliday } from "@/lib/calendar/colombian-holidays"
import {
  CUARTAS_ROTATION_KEY_PREFIX,
  CUARTAS_WORK_NAME,
  cuartasRotationSchema,
  cuartasShiftPeriods,
  getCuartasRotationDays,
  getCuartasRotationYear,
  type CuartasCoveredShift,
  type CuartasRotation,
  type CuartasSequenceBounds,
} from "@/lib/calendar/cuartas"
import { somaAnnualPlanSchema } from "@/lib/calendar/annual-plan"
import { getCurrentCuartasMonthPath, isPublicShareRequest } from "@/lib/calendar/shared-access"
import type { SomaStatus } from "@/lib/calendar/types"
import { formatLongDate, getEntryTone, getVisibleDays, toDateKey } from "@/lib/calendar/utils"
import { prisma } from "@/server/db"

export const dynamic = "force-dynamic"

const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
type PageProps = { params: Promise<{ year: string; month: string }> }

function getMonthPath(date: Date) {
  return `/cuartas/${format(date, "yyyy")}/${format(date, "MM")}`
}

function rotationTone(status: SomaStatus) {
  return getEntryTone({ id: "", date: "", kind: "SOMA", title: "", status })
}

export default async function SharedCuartasMonthPage({ params }: PageProps) {
  const { year: yearText, month: monthText } = await params
  // Un mes o año inválidos caen al mes actual en vez de 404.
  if (!/^\d{4}$/.test(yearText) || !/^\d{2}$/.test(monthText)) redirect(getCurrentCuartasMonthPath())

  const year = Number(yearText)
  const month = Number(monthText)
  if (year < 1900 || year > 9998 || month < 1 || month > 12) redirect(getCurrentCuartasMonthPath())

  const requestHeaders = await headers()
  // El túnel público solo expone páginas de mes; el enlace a la app sería un callejón sin salida allí.
  const isPublicShare = isPublicShareRequest({
    method: "GET",
    pathname: "",
    host: requestHeaders.get("host"),
    cloudflareRay: requestHeaders.get("cf-ray"),
    shareBaseUrl: process.env.SHIFTPILOT_SHARE_URL,
  })

  const monthDate = new Date(year, month - 1, 1, 12)
  const visibleDays = getVisibleDays(monthDate, "month")
  const gridStart = toDateKey(visibleDays[0])
  const gridEnd = toDateKey(visibleDays[visibleDays.length - 1])
  const rangeStart = new Date(`${gridStart}T00:00:00.000Z`)
  const rangeEnd = new Date(`${gridEnd}T00:00:00.000Z`)

  const [settings, planSettings, shifts] = await Promise.all([
    prisma.appSetting.findMany({ where: { key: { startsWith: CUARTAS_ROTATION_KEY_PREFIX } } }),
    prisma.appSetting.findMany({ where: { key: { startsWith: "soma.annualPlan." } } }),
    prisma.shift.findMany({
      where: { date: { gte: rangeStart, lte: rangeEnd }, work: { name: CUARTAS_WORK_NAME } },
      orderBy: [{ date: "asc" }, { period: "asc" }],
    }),
  ])

  const rotationsByYear = new Map<number, CuartasRotation>()
  for (const setting of settings) {
    const parsed = cuartasRotationSchema.safeParse(setting.value)
    if (parsed.success) rotationsByYear.set(getCuartasRotationYear(parsed.data), parsed.data)
  }
  const boundsByYear = new Map<number, CuartasSequenceBounds>()
  for (const setting of planSettings) {
    const parsed = somaAnnualPlanSchema.safeParse(setting.value)
    if (parsed.success) {
      boundsByYear.set(parsed.data.year, { startDate: parsed.data.mainStartDate, endDate: parsed.data.mainEndDate })
    }
  }
  const rotationByDate = getCuartasRotationDays(rotationsByYear, boundsByYear, gridStart, gridEnd)

  const coveredByDate = new Map<string, CuartasCoveredShift[]>()
  for (const shift of shifts) {
    if (shift.period !== "AM" && shift.period !== "PM") continue
    const date = shift.date.toISOString().slice(0, 10)
    const dayShifts = coveredByDate.get(date) ?? []
    dayShifts.push({
      id: shift.id,
      date,
      period: shift.period,
      anesthesiologist: shift.anesthesiologist ?? "Sin nombre registrado",
    })
    coveredByDate.set(date, dayShifts)
  }

  const previousMonth = subMonths(monthDate, 1)
  const nextMonth = addMonths(monthDate, 1)

  return (
    <main className="shared-calendar-page">
      <div className="shared-calendar-content">
        <header className="shared-calendar-header">
          {isPublicShare ? (
            <span className="shared-calendar-home">
              <span className="shared-calendar-mark">
                <LayoutDashboard size={17} />
              </span>
              <span>Turnos de Cuartas</span>
            </span>
          ) : (
            <Link className="shared-calendar-home" href="/cuartas" aria-label="Volver a Turnos de Cuartas">
              <span className="shared-calendar-mark">
                <LayoutDashboard size={17} />
              </span>
              <span>Turnos de Cuartas</span>
            </Link>
          )}
          <nav className="shared-month-navigation" aria-label="Navegación mensual">
            {year === 1900 && month === 1 ? (
              <span className="shared-month-arrow disabled" aria-hidden="true">
                <ChevronLeft size={18} />
              </span>
            ) : (
              <Link className="shared-month-arrow" href={getMonthPath(previousMonth)} aria-label="Mes anterior">
                <ChevronLeft size={18} />
              </Link>
            )}
            <h1>{format(monthDate, "MMMM yyyy", { locale: es })}</h1>
            {year === 9998 && month === 12 ? (
              <span className="shared-month-arrow disabled" aria-hidden="true">
                <ChevronRight size={18} />
              </span>
            ) : (
              <Link className="shared-month-arrow" href={getMonthPath(nextMonth)} aria-label="Mes siguiente">
                <ChevronRight size={18} />
              </Link>
            )}
          </nav>
        </header>

        <section
          className="shared-calendar-panel"
          aria-label={`Calendario de Cuartas de ${format(monthDate, "MMMM yyyy", { locale: es })}`}
        >
          <div className="shared-calendar-legend" aria-label="Leyenda">
            <span>
              <i className="legend-swatch shift" /> Turno de Cuartas
            </span>
            <span>
              <i className="legend-swatch reservation-range" /> Turnos R1–R4
            </span>
            <span>
              <i className="legend-swatch other-shift" /> Turno cubierto
            </span>
          </div>
          <div className="calendar-grid-wrap shared-calendar-grid-wrap">
            <div className="weekday-row">
              {weekdays.map((weekday) => (
                <span key={weekday}>{weekday}</span>
              ))}
            </div>
            <div className="calendar-grid">
              {visibleDays.map((day) => {
                const date = toDateKey(day)
                const status = rotationByDate.get(date)
                const holiday = getColombianHoliday(date)
                const dayCovered = coveredByDate.get(date) ?? []
                return (
                  <div
                    key={date}
                    className={`calendar-day ${isSameMonth(day, monthDate) ? "in-month" : "outside-month"} ${isToday(day) ? "is-today" : ""}`}
                    role="group"
                    aria-label={`${formatLongDate(day)}${holiday ? `. Festivo: ${holiday.name}` : ""}`}
                  >
                    <span className={`day-number ${holiday ? "holiday" : ""}`}>{format(day, "d")}</span>
                    {holiday && (
                      <span className="holiday-label" title={holiday.name}>
                        {holiday.name}
                      </span>
                    )}
                    <div className="day-entries">
                      {cuartasShiftPeriods.map((period) => {
                        const covered = dayCovered.find((shift) => shift.period === period)
                        if (covered) {
                          return (
                            <div className="day-entry other-shift" key={period}>
                              <span className="day-entry-label">
                                {covered.anesthesiologist} {period}
                              </span>
                            </div>
                          )
                        }
                        if (!status || status === "LIBRE") return null
                        return (
                          <div className={`day-entry ${rotationTone(status)}`} key={period}>
                            <span className="day-entry-label">
                              {status} {period}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}
