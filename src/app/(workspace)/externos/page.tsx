import { ExternosWorkspace } from "@/components/externos/ExternosWorkspace"
import { PageHeading } from "@/components/dashboard/PageHeading"
import { normalizeShareBaseUrl } from "@/lib/calendar/share-url"

export default function ExternosPage() {
  return (
    <>
      <PageHeading
        eyebrow="Calendario compartido"
        title="Turnos externos"
        description="Varios anestesiólogos por jornada, con los turnos de Cuartas incluidos y editable desde el enlace público con clave."
      />
      <ExternosWorkspace shareBaseUrl={normalizeShareBaseUrl(process.env.SHIFTPILOT_SHARE_URL)} />
    </>
  )
}
