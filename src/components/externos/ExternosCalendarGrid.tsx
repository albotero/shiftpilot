"use client"

import { format, isToday } from "date-fns"
import { getColombianHoliday } from "@/lib/calendar/colombian-holidays"
import { getExternalShiftTone, type ExternalShiftEntry } from "@/lib/calendar/external-shifts"
import { formatLongDate, toDateKey } from "@/lib/calendar/utils"

const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]

type Props = {
  visibleDays: Date[]
  activeMonth: string
  entriesByDate: ReadonlyMap<string, ExternalShiftEntry[]>
  /** Sin este callback la grilla es de solo lectura (enlace público sin clave). */
  onOpenDay?: (date: string) => void
  className?: string
}

export function ExternosCalendarGrid({ visibleDays, activeMonth, entriesByDate, onOpenDay, className = "" }: Props) {
  return (
    <div className={`calendar-grid-wrap ${className}`.trim()}>
      <div className="weekday-row">
        {weekdays.map((weekday) => (
          <span key={weekday}>{weekday}</span>
        ))}
      </div>
      <div className="calendar-grid">
        {visibleDays.map((day) => {
          const date = toDateKey(day)
          const holiday = getColombianHoliday(date)
          const dayEntries = entriesByDate.get(date) ?? []
          const inMonth = date.slice(0, 7) === activeMonth
          return (
            <div
              key={date}
              className={`calendar-day ${inMonth ? "in-month" : "outside-month"} ${isToday(day) ? "is-today" : ""} ${holiday ? "is-holiday" : ""}`}
              onClick={onOpenDay ? () => onOpenDay(date) : undefined}
              role="group"
              aria-label={`${formatLongDate(day)}.${holiday ? ` Festivo: ${holiday.name}.` : ""}`}
            >
              {onOpenDay ? (
                <button
                  type="button"
                  className={`day-number ${holiday ? "holiday" : ""}`}
                  aria-label={`Gestionar turnos externos del ${formatLongDate(day)}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    onOpenDay(date)
                  }}
                >
                  {format(day, "d")}
                </button>
              ) : (
                <span className={`day-number ${holiday ? "holiday" : ""}`}>{format(day, "d")}</span>
              )}
              {holiday && (
                <span className="holiday-label" title={holiday.name}>
                  {holiday.name}
                </span>
              )}
              <span className="day-entries">
                {dayEntries.map((entry) => (
                  <span
                    key={entry.id}
                    className={`day-entry ${getExternalShiftTone(entry.source)}`}
                    title={entry.source === "CUARTAS" ? "Turno de Cuartas" : "Turno externo"}
                  >
                    <span className="day-entry-label">
                      {entry.anesthesiologist} {entry.period}
                    </span>
                  </span>
                ))}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function ExternosLegend({ className }: { className: string }) {
  return (
    <div className={className} aria-label="Leyenda">
      <span>
        <i className="legend-swatch external" /> Turno externo
      </span>
      <span>
        <i className="legend-swatch cuartas-shift" /> Turno de Cuartas
      </span>
    </div>
  )
}
