import {
  CUARTAS_ROTATION_KEY_PREFIX,
  cuartasRotationSchema,
  getCuartasRotationKey,
  getCuartasRotationYear,
} from "@/lib/calendar/cuartas"
import { prisma } from "@/server/db"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const settings = await prisma.appSetting.findMany({
      where: { key: { startsWith: CUARTAS_ROTATION_KEY_PREFIX } },
    })
    const rotations = settings
      .map((setting) => cuartasRotationSchema.safeParse(setting.value))
      .flatMap((parsed) => (parsed.success ? [parsed.data] : []))
      .sort((left, right) => left.anchorDate.localeCompare(right.anchorDate))
    return Response.json(rotations)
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
    const key = getCuartasRotationKey(getCuartasRotationYear(parsed.data))
    await prisma.appSetting.upsert({
      where: { key },
      create: { key, value: parsed.data },
      update: { value: parsed.data },
    })
    return Response.json(parsed.data)
  } catch {
    return Response.json({ error: "No se pudo guardar la rotación" }, { status: 503 })
  }
}

export async function DELETE(request: Request) {
  const year = Number(new URL(request.url).searchParams.get("year"))
  if (!Number.isInteger(year) || year < 1900 || year > 9998) {
    return Response.json({ error: "Año inválido" }, { status: 400 })
  }

  try {
    await prisma.appSetting.delete({ where: { key: getCuartasRotationKey(year) } })
    return Response.json({ year })
  } catch {
    return Response.json({ error: `No hay una fecha ancla guardada para ${year}.` }, { status: 404 })
  }
}
