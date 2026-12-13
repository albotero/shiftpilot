"use client"

import { useEffect, useState, type FormEvent } from "react"
import { addMonths, format, isToday, subMonths } from "date-fns"
import { ArrowLeft, ArrowRight, CalendarRange, Save, Trash2, X } from "lucide-react"
import { CoveredShiftSummary } from "@/components/calendar/CoveredShiftSummary"
import { DateInput } from "@/components/forms/DateInput"
import { somaTurnoIncludesNight } from "@/lib/calendar/annual-plan"
import { getColombianHoliday } from "@/lib/calendar/colombian-holidays"
import type { CuartasCoveredShift, CuartasRotation, CuartasShiftPeriod } from "@/lib/calendar/cuartas"
import { generateSomaRotation } from "@/lib/calendar/soma-rotation"
import type { CalendarEntry, SomaStatus } from "@/lib/calendar/types"
import { formatLongDate, getEntryTone, getVisibleDays, toDateKey } from "@/lib/calendar/utils"

const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
const anchorStatusOptions: CuartasRotation["anchorStatus"][] = ["TURNO", "R1", "R2", "R3", "R4"]

type ReplacementPerson = { id: string; name: string; active: boolean }

function rotationTone(status: SomaStatus) {
  return getEntryTone({ id: "", date: "", kind: "SOMA", title: "", status })
}

export function CuartasWorkspace() {
  const [activeDate, setActiveDate] = useState(() => new Date())
  const [rotation, setRotation] = useState<CuartasRotation | null>(null)
  const [rotationLoaded, setRotationLoaded] = useState(false)
  const [coveredShifts, setCoveredShifts] = useState<CuartasCoveredShift[]>([])
  const [people, setPeople] = useState<ReplacementPerson[]>([])
  const [configOpen, setConfigOpen] = useState(false)
  const [anchorDate, setAnchorDate] = useState("")
  const [anchorStatus, setAnchorStatus] = useState<CuartasRotation["anchorStatus"] | "">("")
  const [dialogDate, setDialogDate] = useState<string | null>(null)
  const [dialogPeriods, setDialogPeriods] = useState<Set<CuartasShiftPeriod>>(new Set())
  const [dialogAnesthesiologist, setDialogAnesthesiologist] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")

  const visibleDays = getVisibleDays(activeDate, "month")
  const gridStart = toDateKey(visibleDays[0])
  const gridEnd = toDateKey(visibleDays[visibleDays.length - 1])
  const activeMonth = format(activeDate, "yyyy-MM")

  const rotationByDate = !rotation
    ? new Map<string, SomaStatus>()
    : new Map(
        generateSomaRotation(gridStart, gridEnd, rotation.anchorDate, rotation.anchorStatus).map((day) => [
          day.date,
          day.status,
        ]),
      )

  const coveredByDate = new Map<string, CuartasCoveredShift[]>()
  for (const shift of coveredShifts) {
    const dayShifts = coveredByDate.get(shift.date) ?? []
    dayShifts.push(shift)
    coveredByDate.set(shift.date, dayShifts)
  }

  const coveredEntries: CalendarEntry[] = coveredShifts.map((shift) => ({
    id: shift.id,
    date: shift.date,
    kind: "SOMA",
    status: "TURNO_OTRA_PERSONA",
    period: shift.period,
    anesthesiologist: shift.anesthesiologist,
    title: "Turno cubierto",
  }))

  async function loadCoveredShifts() {
    const response = await fetch("/api/cuartas/shifts", { cache: "no-store" })
    if (!response.ok) throw new Error("No se pudieron consultar los turnos cubiertos de Cuartas.")
    setCoveredShifts((await response.json()) as CuartasCoveredShift[])
  }

  useEffect(() => {
    const controller = new AbortController()

    fetch("/api/cuartas/rotation", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("No se pudo consultar la rotación de Cuartas.")
        const saved = (await response.json()) as CuartasRotation | null
        if (controller.signal.aborted) return
        setRotation(saved)
        setRotationLoaded(true)
        if (saved) {
          setAnchorDate(saved.anchorDate)
          setAnchorStatus(saved.anchorStatus)
        } else {
          setConfigOpen(true)
        }
      })
      .catch((loadError) => {
        if (controller.signal.aborted) return
        setRotationLoaded(true)
        setError(loadError instanceof Error ? loadError.message : "No se pudo consultar la rotación de Cuartas.")
      })

    fetch("/api/cuartas/shifts", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("No se pudieron consultar los turnos cubiertos de Cuartas.")
        const shifts = (await response.json()) as CuartasCoveredShift[]
        if (!controller.signal.aborted) setCoveredShifts(shifts)
      })
      .catch(() => {})

    fetch("/api/replacement-people", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return
        const result = (await response.json()) as ReplacementPerson[]
        if (!controller.signal.aborted) setPeople(result.filter((person) => person.active))
      })
      .catch(() => {})

    return () => controller.abort()
  }, [])

  async function saveRotation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError("")
    setMessage("")
    try {
      const response = await fetch("/api/cuartas/rotation", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anchorDate, anchorStatus }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? "No se pudo guardar la rotación.")
      setRotation(result as CuartasRotation)
      setConfigOpen(false)
      setMessage("Rotación de Cuartas guardada.")
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la rotación.")
    } finally {
      setSaving(false)
    }
  }

  function openDay(date: string) {
    setError("")
    setMessage("")
    const existing = coveredByDate.get(date) ?? []
    setDialogDate(date)
    setDialogPeriods(new Set(existing.map((shift) => shift.period)))
    setDialogAnesthesiologist(existing[0]?.anesthesiologist ?? "")
  }

  function toggleDialogPeriod(period: CuartasShiftPeriod) {
    setDialogPeriods((current) => {
      const next = new Set(current)
      if (next.has(period)) next.delete(period)
      else next.add(period)
      return next
    })
  }

  async function saveCoverage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dialogDate) return
    setSaving(true)
    setError("")
    setMessage("")
    try {
      const existing = coveredByDate.get(dialogDate) ?? []
      const removed = existing.filter((shift) => !dialogPeriods.has(shift.period))
      for (const shift of removed) {
        const response = await fetch("/api/cuartas/shifts", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: shift.id }),
        })
        if (!response.ok) throw new Error("No se pudo actualizar la cobertura.")
      }
      if (dialogPeriods.size > 0) {
        const response = await fetch("/api/cuartas/shifts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            date: dialogDate,
            periods: [...dialogPeriods],
            anesthesiologist: dialogAnesthesiologist.trim(),
          }),
        })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error ?? "No se pudo guardar la cobertura.")
      }
      await loadCoveredShifts()
      setDialogDate(null)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la cobertura.")
    } finally {
      setSaving(false)
    }
  }

  async function clearCoverage() {
    if (!dialogDate) return
    setSaving(true)
    setError("")
    try {
      for (const shift of coveredByDate.get(dialogDate) ?? []) {
        const response = await fetch("/api/cuartas/shifts", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: shift.id }),
        })
        if (!response.ok) throw new Error("No se pudo quitar la cobertura.")
      }
      await loadCoveredShifts()
      setDialogDate(null)
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "No se pudo quitar la cobertura.")
    } finally {
      setSaving(false)
    }
  }

  const dialogStatus = dialogDate ? rotationByDate.get(dialogDate) : undefined
  const dialogHasExistingCoverage = dialogDate ? (coveredByDate.get(dialogDate)?.length ?? 0) > 0 : false
  const dialogPeriodOptions: CuartasShiftPeriod[] =
    dialogDate && somaTurnoIncludesNight(dialogDate) ? ["AM", "PM", "NOCHE"] : ["AM", "PM"]

  return (
    <>
      <section className="calendar-panel cuartas-panel" aria-label="Calendario de Cuartas">
        <div className="calendar-toolbar">
          <div className="calendar-title-group">
            <div className="calendar-title-icon">
              <CalendarRange size={18} />
            </div>
            <div>
              <p className="eyebrow">Rotación de Cuartas</p>
              <input
                className="calendar-month-picker"
                type="month"
                aria-label="Seleccionar mes y año"
                value={activeMonth}
                onChange={(event) => {
                  const [year, month] = event.target.value.split("-").map(Number)
                  if (year && month) setActiveDate(new Date(year, month - 1, 1, 12))
                }}
              />
            </div>
          </div>
          <div className="calendar-actions">
            <button className="today-button" onClick={() => setActiveDate(new Date())}>
              Hoy
            </button>
            <div className="month-arrows" aria-label="Navegar calendario">
              <button aria-label="Mes anterior" onClick={() => setActiveDate(subMonths(activeDate, 1))}>
                <ArrowLeft size={16} />
              </button>
              <button aria-label="Mes siguiente" onClick={() => setActiveDate(addMonths(activeDate, 1))}>
                <ArrowRight size={16} />
              </button>
            </div>
            <button className="today-button" onClick={() => setConfigOpen((open) => !open)} aria-expanded={configOpen}>
              Fecha ancla
            </button>
          </div>
        </div>

        {configOpen && (
          <form className="cuartas-config" onSubmit={saveRotation}>
            <div className="form-field">
              <label htmlFor="cuartas-anchor-date">Fecha ancla de la rotación</label>
              <DateInput
                id="cuartas-anchor-date"
                ariaLabel="Fecha ancla de la rotación de Cuartas"
                value={anchorDate}
                onChange={setAnchorDate}
                required
              />
            </div>
            <label className="form-field">
              <span>Estado en la fecha ancla</span>
              <select
                value={anchorStatus}
                onChange={(event) => setAnchorStatus(event.target.value as CuartasRotation["anchorStatus"] | "")}
                required
              >
                <option value="">Selecciona un estado</option>
                {anchorStatusOptions.map((status) => (
                  <option value={status} key={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="submit-button" disabled={saving}>
              <Save size={14} /> Guardar rotación
            </button>
          </form>
        )}

        {rotationLoaded && !rotation && !configOpen && (
          <p className="coverage-summary-empty">Configura la fecha ancla para generar la rotación de Cuartas.</p>
        )}
        {message && (
          <p className="annual-plan-message" role="status">
            {message}
          </p>
        )}
        {error && !dialogDate && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="calendar-grid-wrap">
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
              const showNight = status === "TURNO" && somaTurnoIncludesNight(date)
              const inMonth = date.slice(0, 7) === activeMonth
              return (
                <div
                  key={date}
                  className={`calendar-day ${inMonth ? "in-month" : "outside-month"} ${isToday(day) ? "is-today" : ""} ${holiday ? "is-holiday" : ""}`}
                  onClick={() => openDay(date)}
                  role="group"
                  aria-label={`${formatLongDate(day)}.${holiday ? ` Festivo: ${holiday.name}.` : ""}`}
                >
                  <button
                    type="button"
                    className={`day-number ${holiday ? "holiday" : ""}`}
                    aria-label={`Gestionar cobertura del ${formatLongDate(day)}`}
                    onClick={(event) => {
                      event.stopPropagation()
                      openDay(date)
                    }}
                  >
                    {format(day, "d")}
                  </button>
                  {holiday && (
                    <span className="holiday-label" title={holiday.name}>
                      {holiday.name}
                    </span>
                  )}
                  <span className="day-entries">
                    {status && status !== "LIBRE" && (
                      <span className={`day-entry ${rotationTone(status)}`}>
                        <span className="day-entry-label">{status}</span>
                      </span>
                    )}
                    {showNight && (
                      <span className={`day-entry ${rotationTone("NOCHE")}`}>
                        <span className="day-entry-label">NOCHE</span>
                      </span>
                    )}
                    {dayCovered.map((shift) => (
                      <span key={shift.id} className="day-entry other-shift">
                        <span className="day-entry-label">
                          {shift.anesthesiologist} {shift.period}
                        </span>
                      </span>
                    ))}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
        <div className="calendar-footnote">
          <span>
            <i className="legend-swatch shift" />
            Turno de Cuartas
          </span>
          <span>
            <i className="legend-swatch reservation-range" />
            Turnos R1–R4
          </span>
          <span>
            <i className="legend-swatch other-shift" />
            Turno cubierto
          </span>
        </div>
      </section>

      <CoveredShiftSummary entries={coveredEntries} month={activeDate} />

      {dialogDate && (
        <div className="cuartas-dialog-overlay" role="presentation" onClick={() => setDialogDate(null)}>
          <form
            className="cuartas-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`Cobertura del ${formatLongDate(new Date(`${dialogDate}T12:00:00`))}`}
            onClick={(event) => event.stopPropagation()}
            onSubmit={saveCoverage}
          >
            <div className="cuartas-dialog-heading">
              <div>
                <p className="eyebrow">Turno cubierto</p>
                <h3>{formatLongDate(new Date(`${dialogDate}T12:00:00`))}</h3>
                {dialogStatus && <span className="cuartas-dialog-status">Rotación de Cuartas: {dialogStatus}</span>}
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Cerrar"
                onClick={() => setDialogDate(null)}
                disabled={saving}
              >
                <X size={14} />
              </button>
            </div>
            <fieldset className="cuartas-dialog-periods">
              <legend>Jornadas cubiertas</legend>
              {dialogPeriodOptions.map((period) => (
                <label key={period} className="coverage-share-toggle">
                  <input
                    type="checkbox"
                    checked={dialogPeriods.has(period)}
                    onChange={() => toggleDialogPeriod(period)}
                  />
                  {period}
                </label>
              ))}
            </fieldset>
            <div className="form-field">
              <label htmlFor="cuartas-anesthesiologist">Quién cubre</label>
              <input
                id="cuartas-anesthesiologist"
                list="cuartas-people"
                value={dialogAnesthesiologist}
                onChange={(event) => setDialogAnesthesiologist(event.target.value)}
                placeholder="Nombre del anestesiólogo"
                required={dialogPeriods.size > 0}
              />
              <datalist id="cuartas-people">
                {people.map((person) => (
                  <option key={person.id} value={person.name} />
                ))}
              </datalist>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="cuartas-dialog-actions">
              {dialogHasExistingCoverage && (
                <button type="button" className="delete-button" onClick={() => void clearCoverage()} disabled={saving}>
                  <Trash2 size={13} /> Quitar cobertura
                </button>
              )}
              <button type="button" className="cancel-button" onClick={() => setDialogDate(null)} disabled={saving}>
                Cancelar
              </button>
              <button
                type="submit"
                className="submit-button"
                disabled={saving || (dialogPeriods.size === 0 && !dialogHasExistingCoverage)}
              >
                <Save size={14} /> {saving ? "Guardando…" : "Guardar cobertura"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  )
}
