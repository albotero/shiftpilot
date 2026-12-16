import Link from "next/link"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { addMonths, format, subMonths } from "date-fns"
import { es } from "date-fns/locale"
import { Building2, ChevronLeft, ChevronRight } from "lucide-react"
import { ExternosLegend } from "@/components/externos/ExternosCalendarGrid"
import { SharedExternosCalendar } from "@/components/externos/SharedExternosCalendar"
import { CUARTAS_WORK_NAME, type CuartasCoveredShift } from "@/lib/calendar/cuartas"
import {
  externalShiftPeriods,
  mergeExternalShifts,
  type ExternalShiftPeriod,
  type ExternalShiftRecord,
} from "@/lib/calendar/external-shifts"
import { getCurrentExternosMonthPath, isPublicShareRequest } from "@/lib/calendar/shared-access"
import { getVisibleDays, toDateKey } from "@/lib/calendar/utils"
import { prisma } from "@/server/db"
import { getStoredExternalPin } from "@/server/external-pin"

export const dynamic = "force-dynamic"

type PageProps = { params: Promise<{ year: string; month: string }> }

function getMonthPath(date: Date) {
  return `/externos/${format(date, "yyyy")}/${format(date, "MM")}`
}

export default async function SharedExternosMonthPage({ params }: PageProps) {
  const { year: yearText, month: monthText } = await params
  // Un mes o año inválidos caen al mes actual en vez de 404.
  if (!/^\d{4}$/.test(yearText) || !/^\d{2}$/.test(monthText)) redirect(getCurrentExternosMonthPath())

  const year = Number(yearText)
  const month = Number(monthText)
  if (year < 1900 || year > 9998 || month < 1 || month > 12) redirect(getCurrentExternosMonthPath())

  const requestHeaders = await headers()
  const isPublicShare = isPublicShareRequest({
    method: "GET",
    pathname: "",
    host: requestHeaders.get("host"),
    cloudflareRay: requestHeaders.get("cf-ray"),
    shareBaseUrl: process.env.SHIFTPILOT_SHARE_URL,
  })

  const monthDate = new Date(year, month - 1, 1, 12)
  const visibleDays = getVisibleDays(monthDate, "month")
  const rangeStart = new Date(`${toDateKey(visibleDays[0])}T00:00:00.000Z`)
  const rangeEnd = new Date(`${toDateKey(visibleDays[visibleDays.length - 1])}T00:00:00.000Z`)

  const [external, cuartas, people, storedPin] = await Promise.all([
    prisma.externalShift.findMany({
      where: { date: { gte: rangeStart, lte: rangeEnd } },
      orderBy: [{ date: "asc" }, { period: "asc" }],
    }),
    prisma.shift.findMany({
      where: {
        date: { gte: rangeStart, lte: rangeEnd },
        work: { name: CUARTAS_WORK_NAME },
        period: { in: [...externalShiftPeriods] },
      },
      orderBy: [{ date: "asc" }, { period: "asc" }],
    }),
    prisma.replacementPerson.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    getStoredExternalPin(),
  ])

  const cuartasShifts: CuartasCoveredShift[] = cuartas.map((shift) => ({
    id: shift.id,
    date: shift.date.toISOString().slice(0, 10),
    period: shift.period as ExternalShiftPeriod,
    anesthesiologist: shift.anesthesiologist ?? "Sin nombre registrado",
  }))
  const externalShifts: ExternalShiftRecord[] = external.map((shift) => ({
    id: shift.id,
    date: shift.date.toISOString().slice(0, 10),
    period: shift.period as ExternalShiftPeriod,
    anesthesiologist: shift.anesthesiologist,
  }))
  const entries = mergeExternalShifts(cuartasShifts, externalShifts)
  const editable = !isPublicShare || Boolean(storedPin)

  const previousMonth = subMonths(monthDate, 1)
  const nextMonth = addMonths(monthDate, 1)
  const monthLabel = format(monthDate, "MMMM yyyy", { locale: es })

  return (
    <main className="shared-calendar-page">
      <div className="shared-calendar-content">
        <header className="shared-calendar-header">
          {isPublicShare ? (
            <span className="shared-calendar-home">
              <span className="shared-calendar-mark">
                <Building2 size={17} />
              </span>
              <span>Turnos externos</span>
            </span>
          ) : (
            <Link className="shared-calendar-home" href="/externos" aria-label="Volver a Turnos externos">
              <span className="shared-calendar-mark">
                <Building2 size={17} />
              </span>
              <span>Turnos externos</span>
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
            <h1>{monthLabel}</h1>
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

        <section className="shared-calendar-panel" aria-label={`Calendario de turnos externos de ${monthLabel}`}>
          <ExternosLegend className="shared-calendar-legend" />
          <p className="shared-calendar-note">
            {editable
              ? isPublicShare
                ? "Toca un día para agregar o quitar turnos externos; se pide la clave compartida."
                : "Toca un día para agregar o quitar turnos externos."
              : "Solo lectura: no hay clave de edición configurada en la app."}
          </p>
          <SharedExternosCalendar
            year={year}
            month={month}
            initialEntries={entries}
            people={people.map((person) => person.name)}
            requirePin={isPublicShare}
            editable={editable}
          />
        </section>
      </div>
    </main>
  )
}
