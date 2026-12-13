"use client"

import { useCallback, useEffect, useState, type FormEvent } from "react"
import { format } from "date-fns"
import { es } from "date-fns/locale"
import { CalendarRange, Pencil, Save, Trash2, X } from "lucide-react"
import { DateInput } from "@/components/forms/DateInput"
import { refreshCalendar } from "@/lib/calendar/storage"
import type { SomaStatus } from "@/lib/calendar/types"

type YearEndMode = "UNPLANNED" | "ALTERNATE"

type SavedPlan = {
  year: number
  mainStartDate: string
  mainEndDate: string
  anchorDate: string
  anchorStatus: SomaStatus
  yearEndMode: YearEndMode
}

const statusOptions: SomaStatus[] = ["TURNO", "R1", "R2", "R3", "R4"]

const yearEndLabels: Record<YearEndMode, string> = {
  UNPLANNED: "Sin secuencia especial",
  ALTERNATE: "Alterna R2 · R1 · TURNO",
}

function formatPlanDate(isoDate: string) {
  return format(new Date(`${isoDate}T12:00:00`), "d MMM yyyy", { locale: es })
}

export function SomaAnnualPlanForm() {
  const [plans, setPlans] = useState<SavedPlan[] | null>(null)
  const [year, setYear] = useState("2026")
  const [mainStartDate, setMainStartDate] = useState("2026-01-13")
  const [mainEndDate, setMainEndDate] = useState("2026-12-23")
  const [anchorDate, setAnchorDate] = useState("2026-10-01")
  const [anchorStatus, setAnchorStatus] = useState<SomaStatus | "">("TURNO")
  const [yearEndMode, setYearEndMode] = useState<YearEndMode | "">("UNPLANNED")
  const [editingYear, setEditingYear] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [deletingYear, setDeletingYear] = useState<number | null>(null)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  const loadPlans = useCallback(async () => {
    const response = await fetch("/api/soma/annual-plan", { cache: "no-store" })
    if (!response.ok) throw new Error("No se pudieron consultar los planes anuales.")
    const saved = (await response.json()) as SavedPlan[]
    setPlans(saved)
    return saved
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetch("/api/soma/annual-plan", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("No se pudieron consultar los planes anuales.")
        const saved = (await response.json()) as SavedPlan[]
        if (!controller.signal.aborted) setPlans(saved)
      })
      .catch((loadError) => {
        if (!controller.signal.aborted) {
          setPlans([])
          setError(loadError instanceof Error ? loadError.message : "No se pudieron consultar los planes anuales.")
        }
      })
    return () => controller.abort()
  }, [])

  function resetForm(nextYear: number) {
    setYear(String(nextYear))
    setMainStartDate(`${nextYear}-01-01`)
    setMainEndDate(`${nextYear}-12-31`)
    setAnchorDate("")
    setAnchorStatus("")
    setYearEndMode("")
    setEditingYear(null)
  }

  function fillForm(plan: SavedPlan) {
    setYear(String(plan.year))
    setMainStartDate(plan.mainStartDate)
    setMainEndDate(plan.mainEndDate)
    setAnchorDate(plan.anchorDate)
    setAnchorStatus(plan.anchorStatus)
    setYearEndMode(plan.yearEndMode)
    setEditingYear(plan.year)
  }

  function selectYear(value: string) {
    setYear(value)
    setMessage("")
    setError("")
    const selectedYear = Number(value)
    if (!Number.isInteger(selectedYear) || selectedYear < 1900 || selectedYear > 9998) return

    const plan = plans?.find((candidate) => candidate.year === selectedYear)
    if (plan) {
      fillForm(plan)
      return
    }

    setMainStartDate(`${selectedYear}-01-01`)
    setMainEndDate(`${selectedYear}-12-31`)
    setAnchorDate("")
    setAnchorStatus("")
    setYearEndMode("")
    setEditingYear(null)
  }

  function startEdit(plan: SavedPlan) {
    setMessage("")
    setError("")
    fillForm(plan)
  }

  function cancelEdit() {
    setMessage("")
    setError("")
    resetForm(Number(year) || new Date().getFullYear())
  }

  async function deletePlan(plan: SavedPlan) {
    const confirmation =
      `¿Eliminar el plan ${plan.year} y sus turnos generados automáticamente? ` +
      "Los turnos con cambios manuales o coberturas se conservan."
    if (!window.confirm(confirmation)) return

    setDeletingYear(plan.year)
    setMessage("")
    setError("")
    try {
      const response = await fetch(`/api/soma/annual-plan?year=${plan.year}`, { method: "DELETE" })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? "No se pudo eliminar el plan anual.")

      await refreshCalendar()
      await loadPlans()
      if (editingYear === plan.year) resetForm(plan.year)
      const keptNote =
        result.keptShifts > 0 ? ` Se conservaron ${result.keptShifts} jornadas con cambios manuales.` : ""
      setMessage(`Plan ${plan.year} eliminado junto con ${result.deletedShifts} jornadas automáticas.${keptNote}`)
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "No se pudo eliminar el plan anual.")
    } finally {
      setDeletingYear(null)
    }
  }

  async function savePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setMessage("")
    setError("")

    try {
      const response = await fetch("/api/soma/annual-plan", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year: Number(year),
          mainStartDate,
          mainEndDate,
          anchorDate,
          anchorStatus,
          yearEndMode,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? "No se pudo guardar el plan anual.")

      await refreshCalendar()
      const saved = await loadPlans()
      const savedPlan = saved.find((candidate) => candidate.year === Number(year))
      if (savedPlan) setEditingYear(savedPlan.year)

      const inserted = result.insertedMainShifts + result.insertedSpecialShifts
      const parts = [`${inserted} jornadas nuevas`]
      if (result.removedShifts > 0) parts.push(`${result.removedShifts} jornadas automáticas anteriores eliminadas`)
      if (result.keptShifts > 0) parts.push(`${result.keptShifts} jornadas con cambios manuales conservadas`)
      const yearEndMessage = result.yearEndWindow.endDate
        ? `bloque especial hasta ${result.yearEndWindow.endDate}`
        : yearEndMode === "ALTERNATE"
          ? "secuencia alterna pendiente de definir el plan del siguiente año"
          : "resto del periodo sin vacaciones programadas"
      parts.push(yearEndMessage)
      setMessage(`Plan ${year} ${editingYear === Number(year) ? "actualizado" : "guardado"}. ${parts.join("; ")}.`)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el plan anual.")
    } finally {
      setSaving(false)
    }
  }

  const sortedPlans = plans ? [...plans].sort((first, second) => second.year - first.year) : null

  return (
    <section className="annual-plan-panel" id="settings" aria-labelledby="annual-plan-title">
      <div className="annual-plan-heading">
        <span className="annual-plan-icon">
          <CalendarRange size={18} />
        </span>
        <div>
          <p className="eyebrow">Configuración por año</p>
          <h2 id="annual-plan-title">Plan anual de Soma</h2>
        </div>
      </div>

      <div className="annual-plan-years" aria-label="Secuencias guardadas año por año">
        {sortedPlans === null ? (
          <p className="annual-plan-empty">Cargando secuencias…</p>
        ) : sortedPlans.length === 0 ? (
          <p className="annual-plan-empty">Todavía no hay secuencias de turnos guardadas.</p>
        ) : (
          <ul className="annual-plan-list">
            {sortedPlans.map((plan) => (
              <li key={plan.year} className={editingYear === plan.year ? "editing" : ""}>
                <div className="annual-plan-item-main">
                  <span className="annual-plan-item-year">{plan.year}</span>
                  <div className="annual-plan-item-copy">
                    <span className="annual-plan-item-range">
                      {formatPlanDate(plan.mainStartDate)} – {formatPlanDate(plan.mainEndDate)}
                    </span>
                    <span className="annual-plan-item-detail">
                      Ancla {formatPlanDate(plan.anchorDate)} · {plan.anchorStatus}
                    </span>
                    <span className="annual-plan-item-detail">Cierre: {yearEndLabels[plan.yearEndMode]}</span>
                  </div>
                </div>
                <div className="annual-plan-item-actions">
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => startEdit(plan)}
                    aria-label={`Editar el plan ${plan.year}`}
                    title="Editar"
                    disabled={deletingYear !== null}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    className="icon-button danger"
                    onClick={() => void deletePlan(plan)}
                    aria-label={`Eliminar el plan ${plan.year}`}
                    title="Eliminar"
                    disabled={deletingYear !== null}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form className="annual-plan-form" onSubmit={savePlan}>
        <div className="annual-plan-form-heading">
          <h3>{editingYear !== null ? `Editando el plan ${editingYear}` : "Nuevo plan"}</h3>
          {editingYear !== null && (
            <button type="button" className="cancel-button" onClick={cancelEdit} disabled={saving}>
              <X size={13} /> Cancelar edición
            </button>
          )}
        </div>
        <div className="annual-plan-grid">
          <label className="form-field">
            <span>Año</span>
            <input
              type="number"
              min="1900"
              max="9998"
              value={year}
              onChange={(event) => selectYear(event.target.value)}
              required
            />
          </label>
          <div className="form-field">
            <label htmlFor="annual-plan-start-date">Inicio de secuencia principal</label>
            <DateInput
              id="annual-plan-start-date"
              ariaLabel="Inicio de secuencia principal"
              value={mainStartDate}
              onChange={setMainStartDate}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="annual-plan-end-date">Fin de secuencia principal</label>
            <DateInput
              id="annual-plan-end-date"
              ariaLabel="Fin de secuencia principal"
              value={mainEndDate}
              onChange={setMainEndDate}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="annual-plan-anchor-date">Fecha ancla de la rotación</label>
            <DateInput
              id="annual-plan-anchor-date"
              ariaLabel="Fecha ancla de la rotación"
              value={anchorDate}
              onChange={setAnchorDate}
              required
            />
          </div>
          <label className="form-field">
            <span>Estado en la fecha ancla</span>
            <select
              value={anchorStatus}
              onChange={(event) => setAnchorStatus(event.target.value as SomaStatus | "")}
              required
            >
              <option value="">Selecciona un estado</option>
              {statusOptions.map((status) => (
                <option value={status} key={status}>
                  {status}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Bloque especial al cierre</span>
            <select
              value={yearEndMode}
              onChange={(event) => setYearEndMode(event.target.value as YearEndMode | "")}
              required
            >
              <option value="">Selecciona una regla</option>
              <option value="UNPLANNED">Sin secuencia especial</option>
              <option value="ALTERNATE">Secuencia alterna R2 · R1 · TURNO</option>
            </select>
          </label>
        </div>
        <p className="annual-plan-help">
          El ciclo alterno R2 · R1 · TURNO ocupa el intervalo entre planes anuales. Si eliges “Sin secuencia especial”,
          ese intervalo queda sin programar; las vacaciones se agregan cuando se solicitan, en semanas completas.
          Festivos colombianos y reglas de fin de semana se aplican automáticamente. Desde 2027 los días TURNO ya no
          generan jornada NOCHE automática; las noches de 2026 y anteriores se conservan. Al actualizar o eliminar un
          plan, solo se regeneran o eliminan las jornadas automáticas; las jornadas con cambios manuales, notas,
          coberturas o recordatorios se conservan.
        </p>
        {message && (
          <p className="annual-plan-message" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="annual-plan-actions">
          <button type="submit" className="submit-button" disabled={saving}>
            <Save size={15} />
            {saving
              ? "Guardando plan…"
              : editingYear !== null
                ? "Actualizar plan y turnos"
                : "Guardar plan y turnos"}
          </button>
        </div>
      </form>
    </section>
  )
}
