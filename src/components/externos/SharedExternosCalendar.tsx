"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ExternosCalendarGrid } from "@/components/externos/ExternosCalendarGrid"
import { ExternosDayDialog } from "@/components/externos/ExternosDayDialog"
import { groupExternalShiftsByDate, type ExternalShiftEntry } from "@/lib/calendar/external-shifts"
import { getVisibleDays } from "@/lib/calendar/utils"

type Props = {
  year: number
  month: number
  initialEntries: ExternalShiftEntry[]
  people: string[]
  /** Fuera de la red local la edición exige la clave compartida. */
  requirePin: boolean
  /** Sin clave configurada el enlace público queda en solo lectura. */
  editable: boolean
}

export function SharedExternosCalendar({ year, month, initialEntries, people, requirePin, editable }: Props) {
  const [entries, setEntries] = useState(initialEntries)
  const [dialogDate, setDialogDate] = useState<string | null>(null)

  const monthDate = new Date(year, month - 1, 1, 12)
  const visibleDays = getVisibleDays(monthDate, "month")
  const activeMonth = format(monthDate, "yyyy-MM")
  const entriesByDate = groupExternalShiftsByDate(entries)

  async function reload() {
    const response = await fetch("/api/external-shifts", { cache: "no-store" })
    if (!response.ok) throw new Error("Se guardó, pero no se pudo refrescar el calendario.")
    setEntries((await response.json()) as ExternalShiftEntry[])
  }

  return (
    <>
      <ExternosCalendarGrid
        visibleDays={visibleDays}
        activeMonth={activeMonth}
        entriesByDate={entriesByDate}
        onOpenDay={editable ? setDialogDate : undefined}
        className={editable ? "" : "shared-calendar-grid-wrap"}
      />
      {dialogDate && (
        <ExternosDayDialog
          key={dialogDate}
          date={dialogDate}
          entries={entriesByDate.get(dialogDate) ?? []}
          people={people}
          allowCuartasEdit={false}
          requirePin={requirePin}
          onClose={() => setDialogDate(null)}
          onSaved={reload}
        />
      )}
    </>
  )
}
