import { z } from "zod"
import { EXTERNAL_PIN_SETTING_KEY } from "@/lib/calendar/external-shifts"
import { prisma } from "@/server/db"
import { externalPinSchema, getStoredExternalPin, hashExternalPin } from "@/server/external-pin"

export const dynamic = "force-dynamic"

// Esta ruta no está en la lista pública del proxy: la clave solo se gestiona desde la app.
export async function GET() {
  try {
    const stored = await getStoredExternalPin()
    return Response.json({ configured: Boolean(stored) })
  } catch {
    return Response.json({ error: "Base de datos local no disponible" }, { status: 503 })
  }
}

export async function PUT(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: "El cuerpo debe ser JSON válido" }, { status: 400 })
  }

  const parsed = z.object({ pin: externalPinSchema }).safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: "La clave debe tener entre 4 y 64 caracteres" }, { status: 400 })
  }

  try {
    const value = hashExternalPin(parsed.data.pin)
    await prisma.appSetting.upsert({
      where: { key: EXTERNAL_PIN_SETTING_KEY },
      create: { key: EXTERNAL_PIN_SETTING_KEY, value },
      update: { value },
    })
    return Response.json({ configured: true })
  } catch {
    return Response.json({ error: "No se pudo guardar la clave" }, { status: 503 })
  }
}

export async function DELETE() {
  try {
    await prisma.appSetting.deleteMany({ where: { key: EXTERNAL_PIN_SETTING_KEY } })
    return Response.json({ configured: false })
  } catch {
    return Response.json({ error: "No se pudo eliminar la clave" }, { status: 503 })
  }
}
