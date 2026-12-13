import { CuartasWorkspace } from "@/components/cuartas/CuartasWorkspace"
import { PageHeading } from "@/components/dashboard/PageHeading"
import { normalizeShareBaseUrl } from "@/lib/calendar/share-url"

export default function CuartasPage() {
  return (
    <>
      <PageHeading
        eyebrow="Calendario independiente"
        title="Turnos de Cuartas"
        description="Rotación de Cuartas con su propia fecha ancla y registro de turnos cubiertos."
      />
      <CuartasWorkspace shareBaseUrl={normalizeShareBaseUrl(process.env.SHIFTPILOT_SHARE_URL)} />
    </>
  )
}
