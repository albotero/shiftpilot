"use client"

import { useEffect, useState, type FormEvent, type MouseEvent } from "react"
import { addMonths, format, isToday, subMonths } from "date-fns"
import { es } from "date-fns/locale"
import { ArrowLeft, ArrowRight, CalendarRange, Save, Share2, Trash2, X } from "lucide-react"
import { CoveredShiftSummary } from "@/components/calendar/CoveredShiftSummary"
import { DateInput } from "@/components/forms/DateInput"
import { getColombianHoliday } from "@/lib/calendar/colombian-holidays"
import {
  getCuartasRotationDays,
  getCuartasRotationYear,
  type CuartasCoveredShift,
  type CuartasRotation,
  type CuartasSequenceBounds,
  type CuartasShiftPeriod,
} from "@/lib/calendar/cuartas"
import type { CalendarEntry, SomaStatus } from "@/lib/calendar/types"
import { getSharedCuartasMonthUrl } from "@/lib/calendar/share-url"
import { formatLongDate, getEntryTone, getVisibleDays, toDateKey } from "@/lib/calendar/utils"

const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
const anchorStatusOptions: CuartasRotation["anchorStatus"][] = ["TURNO", "R1", "R2", "R3", "R4"]

type ReplacementPerson = { id: string; name: string; active: boolean }

type AnnualPlanBounds = { year: number; mainStartDate: string; mainEndDate: string }

function rotationTone(status: SomaStatus) {
  return getEntryTone({ id: "", date: "", kind: "SOMA", title: "", status })
}

// Phones get the native share sheet; desktop keeps opening the shared month in a new tab.
function shareMonth(event: MouseEvent<HTMLAnchorElement>, title: string) {
  const url = event.currentTarget.href
  if (typeof navigator.share !== "function" || !window.matchMedia("(pointer: coarse)").matches) return
  event.preventDefault()
  navigator.share({ title, url }).catch((error: unknown) => {
    if (error instanceof DOMException && error.name === "AbortError") return
    window.open(url, "_blank", "noreferrer")
  })
}

export function CuartasWorkspace({ shareBaseUrl }: { shareBaseUrl: string | null }) {
  const [activeDate, setActiveDate] = useState(() => new Date())
  const [rotations, setRotations] = useState<CuartasRotation[]>([])
  const [rotationLoaded, setRotationLoaded] = useState(false)
  const [annualPlans, setAnnualPlans] = useState<AnnualPlanBounds[]>([])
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

  const rotationsByYear = new Map(rotations.map((rotation) => [getCuartasRotationYear(rotation), rotation]))
  const boundsByYear = new Map<number, CuartasSequenceBounds>(
    annualPlans.map((plan) => [plan.year, { startDate: plan.mainStartDate, endDate: plan.mainEndDate }]),
  )
  const rotationByDate = getCuartasRotationDays(rotationsByYear, boundsByYear, gridStart, gridEnd)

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
        const saved = (await response.json()) as CuartasRotation[]
        if (controller.signal.aborted) return
        setRotations(saved)
        setRotationLoaded(true)
        if (saved.length === 0) setConfigOpen(true)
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

    fetch("/api/soma/annual-plan", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return
        const plans = (await response.json()) as AnnualPlanBounds[]
        if (!controller.signal.aborted) setAnnualPlans(plans)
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
      const saved = result as CuartasRotation
      const savedYear = getCuartasRotationYear(saved)
      setRotations((current) => [
        ...current.filter((rotation) => getCuartasRotationYear(rotation) !== savedYear),
        saved,
      ])
      setAnchorDate("")
      setAnchorStatus("")
      setMessage(`Fecha ancla de ${savedYear} guardada; la secuencia solo llena ese año.`)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la rotación.")
    } finally {
      setSaving(false)
    }
  }

  async function deleteRotation(rotation: CuartasRotation) {
    const year = getCuartasRotationYear(rotation)
    if (!window.confirm(`¿Eliminar la fecha ancla de ${year}? El año quedará sin rotación de Cuartas.`)) return
    setSaving(true)
    setError("")
    setMessage("")
    try {
      const response = await fetch(`/api/cuartas/rotation?year=${year}`, { method: "DELETE" })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? "No se pudo eliminar la fecha ancla.")
      setRotations((current) => current.filter((item) => getCuartasRotationYear(item) !== year))
      setMessage(`Fecha ancla de ${year} eliminada.`)
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "No se pudo eliminar la fecha ancla.")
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
  const dialogPeriodOptions: CuartasShiftPeriod[] = ["AM", "PM"]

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
            <a
              className="calendar-share-button"
              href={getSharedCuartasMonthUrl(activeDate, shareBaseUrl)}
              target="_blank"
              rel="noreferrer"
              aria-label="Compartir calendario de Cuartas"
              title="Compartir calendario de Cuartas"
              onClick={(event) =>
                shareMonth(event, `Turnos de Cuartas ${format(activeDate, "MMMM yyyy", { locale: es })}`)
              }
            >
              <Share2 size={15} />
              <span>Compartir</span>
            </a>
            <button className="today-button" onClick={() => setConfigOpen((open) => !open)} aria-expanded={configOpen}>
              Fecha ancla
            </button>
          </div>
        </div>

        {configOpen && (
          <div className="cuartas-config-panel">
            {rotations.length > 0 && (
              <ul className="cuartas-anchor-list">
                {[...rotations]
                  .sort((left, right) => right.anchorDate.localeCompare(left.anchorDate))
                  .map((rotation) => {
                    const year = getCuartasRotationYear(rotation)
                    const bounds = boundsByYear.get(year)
                    return (
                      <li key={year}>
                        <span className="cuartas-anchor-year">{year}</span>
                        <span className="cuartas-anchor-detail">
                          Ancla {format(new Date(`${rotation.anchorDate}T12:00:00`), "d MMM", { locale: es })} ·{" "}
                          {rotation.anchorStatus}
                          {bounds
                            ? ` · Secuencia ${format(new Date(`${bounds.startDate}T12:00:00`), "d MMM", { locale: es })} – ${format(new Date(`${bounds.endDate}T12:00:00`), "d MMM", { locale: es })}`
                            : " · Sin plan anual: todo el año"}
                        </span>
                        <button
                          type="button"
                          className="icon-button danger"
                          aria-label={`Eliminar la fecha ancla de ${year}`}
                          title="Eliminar"
                          onClick={() => void deleteRotation(rotation)}
                          disabled={saving}
                        >
                          <Trash2 size={13} />
                        </button>
                      </li>
                    )
                  })}
              </ul>
            )}
            <form className="cuartas-config" onSubmit={saveRotation}>
              <div className="form-field">
                <label htmlFor="cuartas-anchor-date">Fecha ancla (una por año)</label>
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
            <p className="annual-plan-help">
              La secuencia de cada fecha ancla usa los límites de la secuencia principal del plan anual de ese año y
              nunca sobrepasa el año calendario. Los años sin ancla quedan sin rotación.
            </p>
          </div>
        )}

        {rotationLoaded && rotations.length === 0 && !configOpen && (
          <p className="coverage-summary-empty">Configura una fecha ancla por año para generar la rotación de Cuartas.</p>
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
                    {(["AM", "PM"] as const).map((period) => {
                      const covered = dayCovered.find((shift) => shift.period === period)
                      if (covered) {
                        return (
                          <span key={period} className="day-entry other-shift">
                            <span className="day-entry-label">
                              {covered.anesthesiologist} {period}
                            </span>
                          </span>
                        )
                      }
                      if (!status || status === "LIBRE") return null
                      return (
                        <span key={period} className={`day-entry ${rotationTone(status)}`}>
                          <span className="day-entry-label">
                            {status} {period}
                          </span>
                        </span>
                      )
                    })}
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
              <select
                id="cuartas-anesthesiologist"
                value={dialogAnesthesiologist}
                onChange={(event) => setDialogAnesthesiologist(event.target.value)}
                required={dialogPeriods.size > 0}
              >
                <option value="">Selecciona anestesiólogo</option>
                {dialogAnesthesiologist && !people.some((person) => person.name === dialogAnesthesiologist) && (
                  <option value={dialogAnesthesiologist}>{dialogAnesthesiologist}</option>
                )}
                {people.map((person) => (
                  <option key={person.id} value={person.name}>
                    {person.name}
                  </option>
                ))}
              </select>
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
