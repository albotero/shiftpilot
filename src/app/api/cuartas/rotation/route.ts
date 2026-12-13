import { CUARTAS_ROTATION_KEY, cuartasRotationSchema } from "@/lib/calendar/cuartas"
import { prisma } from "@/server/db"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const setting = await prisma.appSetting.findUnique({ where: { key: CUARTAS_ROTATION_KEY } })
    if (!setting) return Response.json(null)
    const parsed = cuartasRotationSchema.safeParse(setting.value)
    if (!parsed.success) return Response.json({ error: "La rotación guardada no es válida" }, { status: 500 })
    return Response.json(parsed.data)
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

  const parsed = cuartasRotationSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: "Rotación inválida", details: parsed.error.flatten() }, { status: 400 })
  }

  try {
    await prisma.appSetting.upsert({
      where: { key: CUARTAS_ROTATION_KEY },
      create: { key: CUARTAS_ROTATION_KEY, value: parsed.data },
      update: { value: parsed.data },
    })
    return Response.json(parsed.data)
  } catch {
    return Response.json({ error: "No se pudo guardar la rotación" }, { status: 503 })
  }
}
