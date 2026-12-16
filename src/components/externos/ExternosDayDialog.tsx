"use client"

import { useState, type FormEvent } from "react"
import { Plus, Save, Trash2, X } from "lucide-react"
import { formatLongDate } from "@/lib/calendar/utils"
import {
  EXTERNAL_PIN_HEADER,
  EXTERNAL_PIN_STORAGE_KEY,
  externalShiftPeriods,
  type ExternalShiftEntry,
  type ExternalShiftPeriod,
} from "@/lib/calendar/external-shifts"

const periodLabels: Record<ExternalShiftPeriod, string> = { AM: "Mañana (AM)", PM: "Tarde (PM)" }
const periodNames: Record<ExternalShiftPeriod, string> = { AM: "mañana", PM: "tarde" }

type ExternalRow = { key: string; id?: string; anesthesiologist: string }
type RowsByPeriod = Record<ExternalShiftPeriod, ExternalRow[]>
type CuartasByPeriod = Record<ExternalShiftPeriod, string>

type Props = {
  date: string
  entries: ExternalShiftEntry[]
  people: string[]
  /** Los turnos de Cuartas solo se editan desde la app; en el enlace público se muestran como referencia. */
  allowCuartasEdit: boolean
  /** Desde el enlace público cada escritura viaja con la clave compartida. */
  requirePin: boolean
  onClose: () => void
  onSaved: () => Promise<void>
}

let rowCounter = 0
function nextRowKey() {
  rowCounter += 1
  return `row-${rowCounter}`
}

function readStoredPin() {
  if (typeof window === "undefined") return ""
  try {
    return window.localStorage.getItem(EXTERNAL_PIN_STORAGE_KEY) ?? ""
  } catch {
    return ""
  }
}

function storePin(pin: string) {
  try {
    if (pin) window.localStorage.setItem(EXTERNAL_PIN_STORAGE_KEY, pin)
    else window.localStorage.removeItem(EXTERNAL_PIN_STORAGE_KEY)
  } catch {
    // El almacenamiento local puede estar bloqueado; la clave se pide de nuevo la próxima vez.
  }
}

function buildInitialRows(entries: ExternalShiftEntry[]): RowsByPeriod {
  const rows: RowsByPeriod = { AM: [], PM: [] }
  for (const entry of entries) {
    if (entry.source !== "EXTERNO") continue
    rows[entry.period].push({ key: entry.id, id: entry.id, anesthesiologist: entry.anesthesiologist })
  }
  return rows
}

function buildInitialCuartas(entries: ExternalShiftEntry[]): CuartasByPeriod {
  return {
    AM: entries.find((entry) => entry.source === "CUARTAS" && entry.period === "AM")?.anesthesiologist ?? "",
    PM: entries.find((entry) => entry.source === "CUARTAS" && entry.period === "PM")?.anesthesiologist ?? "",
  }
}

export function ExternosDayDialog({ date, entries, people, allowCuartasEdit, requirePin, onClose, onSaved }: Props) {
  const [rows, setRows] = useState<RowsByPeriod>(() => buildInitialRows(entries))
  const [cuartas, setCuartas] = useState<CuartasByPeriod>(() => buildInitialCuartas(entries))
  const [pin, setPin] = useState(() => (requirePin ? readStoredPin() : ""))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const dayLabel = formatLongDate(new Date(`${date}T12:00:00`))
  const removableEntries = entries.filter((entry) => entry.source === "EXTERNO" || allowCuartasEdit)
  const hasInput =
    externalShiftPeriods.some((period) => rows[period].some((row) => row.anesthesiologist.trim())) ||
    (allowCuartasEdit && externalShiftPeriods.some((period) => cuartas[period].trim()))

  function addRow(period: ExternalShiftPeriod) {
    setRows((current) => ({ ...current, [period]: [...current[period], { key: nextRowKey(), anesthesiologist: "" }] }))
  }

  function updateRow(period: ExternalShiftPeriod, key: string, anesthesiologist: string) {
    setRows((current) => ({
      ...current,
      [period]: current[period].map((row) => (row.key === key ? { ...row, anesthesiologist } : row)),
    }))
  }

  function removeRow(period: ExternalShiftPeriod, key: string) {
    setRows((current) => ({ ...current, [period]: current[period].filter((row) => row.key !== key) }))
  }

  async function send(input: string, init: RequestInit) {
    const headers: Record<string, string> = { "Content-Type": "application/json" }
    if (requirePin) headers[EXTERNAL_PIN_HEADER] = pin.trim()
    const response = await fetch(input, { ...init, headers })
    if (response.ok) return
    let message = "No se pudo guardar el turno externo."
    try {
      const result = (await response.json()) as { error?: string }
      if (result.error) message = result.error
    } catch {
      // Sin cuerpo JSON: se usa el mensaje genérico.
    }
    if (response.status === 401) storePin("")
    throw new Error(message)
  }

  async function persist(nextRows: RowsByPeriod, nextCuartas: CuartasByPeriod) {
    if (requirePin && !pin.trim()) {
      setError("Escribe la clave de edición para guardar.")
      return
    }
    setSaving(true)
    setError("")
    try {
      const existingExternal = entries.filter((entry) => entry.source === "EXTERNO")
      for (const period of externalShiftPeriods) {
        const periodRows = nextRows[period]
        // Una fila existente cuyo nombre cambió se reemplaza (borrar + crear) en vez de editarse.
        const kept = new Set(
          periodRows
            .filter((row) =>
              existingExternal.some((e) => e.id === row.id && e.anesthesiologist === row.anesthesiologist.trim()),
            )
            .map((row) => row.id),
        )
        for (const entry of existingExternal) {
          if (entry.period !== period || kept.has(entry.id)) continue
          await send("/api/external-shifts", { method: "DELETE", body: JSON.stringify({ id: entry.id }) })
        }
        for (const row of periodRows) {
          const anesthesiologist = row.anesthesiologist.trim()
          if (!anesthesiologist || (row.id && kept.has(row.id))) continue
          await send("/api/external-shifts", {
            method: "POST",
            body: JSON.stringify({ date, period, anesthesiologist }),
          })
        }
      }

      if (allowCuartasEdit) {
        const assignments: { period: ExternalShiftPeriod; anesthesiologist: string }[] = []
        for (const period of externalShiftPeriods) {
          const current = entries.find((entry) => entry.source === "CUARTAS" && entry.period === period)
          const desired = nextCuartas[period].trim()
          if (!desired && current) {
            await send("/api/cuartas/shifts", { method: "DELETE", body: JSON.stringify({ id: current.id }) })
          } else if (desired && desired !== current?.anesthesiologist) {
            assignments.push({ period, anesthesiologist: desired })
          }
        }
        if (assignments.length > 0) {
          await send("/api/cuartas/shifts", { method: "POST", body: JSON.stringify({ date, assignments }) })
        }
      }

      if (requirePin) storePin(pin.trim())
      await onSaved()
      onClose()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el turno externo.")
    } finally {
      setSaving(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void persist(rows, cuartas)
  }

  function clearDay() {
    if (!window.confirm(`¿Quitar todos los turnos externos del ${dayLabel}?`)) return
    void persist({ AM: [], PM: [] }, allowCuartasEdit ? { AM: "", PM: "" } : cuartas)
  }

  function renderPersonOptions(value: string, emptyLabel: string) {
    return (
      <>
        <option value="">{emptyLabel}</option>
        {value && !people.includes(value) && <option value={value}>{value}</option>}
        {people.map((person) => (
          <option key={person} value={person}>
            {person}
          </option>
        ))}
      </>
    )
  }

  return (
    <div className="cuartas-dialog-overlay" role="presentation" onClick={onClose}>
      <form
        className="cuartas-dialog externos-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`Turnos externos del ${dayLabel}`}
        onClick={(event) => event.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="cuartas-dialog-heading">
          <div>
            <p className="eyebrow">Turnos externos</p>
            <h3>{dayLabel}</h3>
          </div>
          <button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose} disabled={saving}>
            <X size={14} />
          </button>
        </div>

        {externalShiftPeriods.map((period) => {
          const cuartasEntry = entries.find((entry) => entry.source === "CUARTAS" && entry.period === period)
          return (
            <fieldset className="externos-period" key={period}>
              <legend className="externos-period-title">{periodLabels[period]}</legend>
              {allowCuartasEdit ? (
                <div className="externos-row">
                  <span className="externos-chip cuartas-shift">Cuartas</span>
                  <select
                    value={cuartas[period]}
                    onChange={(event) => setCuartas((current) => ({ ...current, [period]: event.target.value }))}
                    aria-label={`Anestesiólogo de Cuartas en la ${periodNames[period]}`}
                  >
                    {renderPersonOptions(cuartas[period], "Sin turno de Cuartas")}
                  </select>
                </div>
              ) : (
                cuartasEntry && (
                  <p className="externos-row externos-cuartas-note">
                    <span className="externos-chip cuartas-shift">Cuartas</span>
                    <span>{cuartasEntry.anesthesiologist}</span>
                  </p>
                )
              )}
              {rows[period].map((row, index) => (
                <div className="externos-row" key={row.key}>
                  <select
                    value={row.anesthesiologist}
                    onChange={(event) => updateRow(period, row.key, event.target.value)}
                    aria-label={`Anestesiólogo externo ${index + 1} de la ${periodNames[period]}`}
                    required
                  >
                    {renderPersonOptions(row.anesthesiologist, "Selecciona anestesiólogo")}
                  </select>
                  <button
                    type="button"
                    className="icon-button danger"
                    aria-label="Quitar anestesiólogo"
                    title="Quitar"
                    onClick={() => removeRow(period, row.key)}
                    disabled={saving}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              <button type="button" className="externos-add" onClick={() => addRow(period)} disabled={saving}>
                <Plus size={12} /> Agregar anestesiólogo
              </button>
            </fieldset>
          )
        })}

        {requirePin && (
          <div className="form-field">
            <label htmlFor="externos-pin">Clave de edición</label>
            <input
              id="externos-pin"
              type="password"
              autoComplete="off"
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              placeholder="Clave compartida"
              required
            />
          </div>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="cuartas-dialog-actions">
          {removableEntries.length > 0 && (
            <button type="button" className="delete-button" onClick={clearDay} disabled={saving}>
              <Trash2 size={13} /> Quitar todos
            </button>
          )}
          <button type="button" className="cancel-button" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button
            type="submit"
            className="submit-button"
            disabled={saving || (!hasInput && removableEntries.length === 0)}
          >
            <Save size={14} /> {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </div>
  )
}
