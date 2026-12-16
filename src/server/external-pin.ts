import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import { z } from "zod"
import { EXTERNAL_PIN_HEADER, EXTERNAL_PIN_SETTING_KEY } from "@/lib/calendar/external-shifts"
import { isPublicShareRequest } from "@/lib/calendar/shared-access"
import { prisma } from "@/server/db"

export const externalPinSchema = z.string().trim().min(4).max(64)

const storedPinSchema = z.object({ salt: z.string().min(1), hash: z.string().min(1) })

export type StoredExternalPin = z.infer<typeof storedPinSchema>

export function hashExternalPin(pin: string, salt = randomBytes(16).toString("hex")): StoredExternalPin {
  return { salt, hash: scryptSync(pin.normalize("NFKC"), salt, 32).toString("hex") }
}

export function verifyExternalPin(pin: string, stored: StoredExternalPin) {
  const candidate = Buffer.from(hashExternalPin(pin, stored.salt).hash, "hex")
  const expected = Buffer.from(stored.hash, "hex")
  return candidate.length === expected.length && timingSafeEqual(candidate, expected)
}

export async function getStoredExternalPin() {
  const setting = await prisma.appSetting.findUnique({ where: { key: EXTERNAL_PIN_SETTING_KEY } })
  if (!setting) return null
  const parsed = storedPinSchema.safeParse(setting.value)
  return parsed.success ? parsed.data : null
}

/**
 * Dentro de la red local la app no tiene login, así que las escrituras pasan
 * libres. Desde el enlace público solo se aceptan con la clave compartida
 * configurada en la app; sin clave configurada, la edición pública queda
 * cerrada.
 */
export async function authorizeExternalShiftEdit(request: Request): Promise<Response | null> {
  const isPublic = isPublicShareRequest({
    method: request.method,
    pathname: new URL(request.url).pathname,
    host: request.headers.get("host"),
    cloudflareRay: request.headers.get("cf-ray"),
    shareBaseUrl: process.env.SHIFTPILOT_SHARE_URL,
  })
  if (!isPublic) return null

  const stored = await getStoredExternalPin()
  if (!stored) {
    return Response.json({ error: "La edición pública está deshabilitada: configura una clave en la app" }, { status: 403 })
  }
  const pin = request.headers.get(EXTERNAL_PIN_HEADER)?.trim() ?? ""
  if (!pin || !verifyExternalPin(pin, stored)) {
    return Response.json({ error: "Clave de edición incorrecta" }, { status: 401 })
  }
  return null
}
