"use client"

import { useEffect, useState, type FormEvent, type MouseEvent } from "react"
import { addMonths, format, subMonths } from "date-fns"
import { es } from "date-fns/locale"
import { ArrowLeft, ArrowRight, Building2, KeyRound, Save, Share2, Trash2 } from "lucide-react"
import { ExternosCalendarGrid, ExternosLegend } from "@/components/externos/ExternosCalendarGrid"
import { ExternosDayDialog } from "@/components/externos/ExternosDayDialog"
import { groupExternalShiftsByDate, type ExternalShiftEntry } from "@/lib/calendar/external-shifts"
import { getSharedExternosMonthUrl } from "@/lib/calendar/share-url"
import { getVisibleDays } from "@/lib/calendar/utils"

type ReplacementPerson = { id: string; name: string; active: boolean }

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

export function ExternosWorkspace({ shareBaseUrl }: { shareBaseUrl: string | null }) {
  const [activeDate, setActiveDate] = useState(() => new Date())
  const [entries, setEntries] = useState<ExternalShiftEntry[]>([])
  const [people, setPeople] = useState<string[]>([])
  const [pinConfigured, setPinConfigured] = useState<boolean | null>(null)
  const [pinOpen, setPinOpen] = useState(false)
  const [pinDraft, setPinDraft] = useState("")
  const [dialogDate, setDialogDate] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")

  const visibleDays = getVisibleDays(activeDate, "month")
  const activeMonth = format(activeDate, "yyyy-MM")
  const entriesByDate = groupExternalShiftsByDate(entries)

  async function loadEntries() {
    const response = await fetch("/api/external-shifts", { cache: "no-store" })
    if (!response.ok) throw new Error("No se pudieron consultar los turnos externos.")
    setEntries((await response.json()) as ExternalShiftEntry[])
  }

  useEffect(() => {
    const controller = new AbortController()

    fetch("/api/external-shifts", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("No se pudieron consultar los turnos externos.")
        const result = (await response.json()) as ExternalShiftEntry[]
        if (!controller.signal.aborted) setEntries(result)
      })
      .catch((loadError) => {
        if (controller.signal.aborted) return
        setError(loadError instanceof Error ? loadError.message : "No se pudieron consultar los turnos externos.")
      })

    fetch("/api/replacement-people", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return
        const result = (await response.json()) as ReplacementPerson[]
        if (!controller.signal.aborted) {
          setPeople(result.filter((person) => person.active).map((person) => person.name))
        }
      })
      .catch(() => {})

    fetch("/api/external-shifts/pin", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return
        const result = (await response.json()) as { configured: boolean }
        if (!controller.signal.aborted) setPinConfigured(result.configured)
      })
      .catch(() => {})

    return () => controller.abort()
  }, [])

  async function savePin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError("")
    setMessage("")
    try {
      const response = await fetch("/api/external-shifts/pin", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinDraft }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? "No se pudo guardar la clave.")
      setPinConfigured(true)
      setPinDraft("")
      setMessage("Clave de edición guardada. Compártela con quienes editarán desde el enlace público.")
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar la clave.")
    } finally {
      setSaving(false)
    }
  }

  async function removePin() {
    if (!window.confirm("¿Eliminar la clave? Nadie podrá editar turnos externos desde el enlace público.")) return
    setSaving(true)
    setError("")
    setMessage("")
    try {
      const response = await fetch("/api/external-shifts/pin", { method: "DELETE" })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? "No se pudo eliminar la clave.")
      setPinConfigured(false)
      setMessage("Clave eliminada: la edición pública queda deshabilitada.")
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "No se pudo eliminar la clave.")
    } finally {
      setSaving(false)
    }
  }

  function openDay(date: string) {
    setError("")
    setMessage("")
    setDialogDate(date)
  }

  return (
    <>
      <section className="calendar-panel cuartas-panel" aria-label="Calendario de turnos externos">
        <div className="calendar-toolbar">
          <div className="calendar-title-group">
            <div className="calendar-title-icon">
              <Building2 size={18} />
            </div>
            <div>
              <p className="eyebrow">Turnos externos</p>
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
              href={getSharedExternosMonthUrl(activeDate, shareBaseUrl)}
              target="_blank"
              rel="noreferrer"
              aria-label="Compartir calendario de turnos externos"
              title="Compartir calendario de turnos externos"
              onClick={(event) =>
                shareMonth(event, `Turnos externos ${format(activeDate, "MMMM yyyy", { locale: es })}`)
              }
            >
              <Share2 size={15} />
              <span>Compartir</span>
            </a>
            <button className="today-button" onClick={() => setPinOpen((open) => !open)} aria-expanded={pinOpen}>
              <KeyRound size={13} /> Clave de edición
            </button>
          </div>
        </div>

        {pinOpen && (
          <div className="cuartas-config-panel">
            <p className="annual-plan-help">
              Quien abra el enlace público puede agregar o quitar turnos externos escribiendo esta clave. Los turnos de
              Cuartas solo se editan desde la app.
              {pinConfigured === true
                ? " Hay una clave configurada; guardar una nueva la reemplaza."
                : pinConfigured === false
                  ? " Sin clave, el enlace público es de solo lectura."
                  : ""}
            </p>
            <form className="cuartas-config" onSubmit={savePin}>
              <div className="form-field">
                <label htmlFor="externos-new-pin">{pinConfigured ? "Nueva clave" : "Clave"}</label>
                <input
                  id="externos-new-pin"
                  type="password"
                  autoComplete="new-password"
                  minLength={4}
                  maxLength={64}
                  value={pinDraft}
                  onChange={(event) => setPinDraft(event.target.value)}
                  placeholder="Mínimo 4 caracteres"
                  required
                />
              </div>
              <button type="submit" className="submit-button" disabled={saving}>
                <Save size={14} /> Guardar clave
              </button>
              {pinConfigured && (
                <button type="button" className="delete-button" onClick={() => void removePin()} disabled={saving}>
                  <Trash2 size={13} /> Quitar clave
                </button>
              )}
            </form>
          </div>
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

        <ExternosCalendarGrid
          visibleDays={visibleDays}
          activeMonth={activeMonth}
          entriesByDate={entriesByDate}
          onOpenDay={openDay}
        />
        <ExternosLegend className="calendar-footnote" />
      </section>

      {dialogDate && (
        <ExternosDayDialog
          key={dialogDate}
          date={dialogDate}
          entries={entriesByDate.get(dialogDate) ?? []}
          people={people}
          allowCuartasEdit
          requirePin={false}
          onClose={() => setDialogDate(null)}
          onSaved={loadEntries}
        />
      )}
    </>
  )
}

