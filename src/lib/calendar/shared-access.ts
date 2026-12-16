import { normalizeShareBaseUrl } from "./share-url"

export const SHARED_NOT_FOUND_PATH = "/shared-not-found"

export const sharedCalendarSections = ["cuartas", "externos"] as const

export type SharedCalendarSection = (typeof sharedCalendarSections)[number]

const SHARED_MONTH_PATH = /^\/(?:cuartas\/|externos\/)?\d{4}\/\d{2}\/?$/
const SHARED_ASSET_PATH = /^\/(?:_next\/static\/.+|favicon\.ico)$/
// Los turnos externos se editan desde el enlace público (protegidos por clave en el servidor).
const SHARED_EXTERNAL_API_PATH = /^\/api\/external-shifts\/?$/
const SHARED_EXTERNAL_API_METHODS = new Set(["GET", "HEAD", "POST", "DELETE"])

type SharedRequest = {
  method: string
  pathname: string
  host: string | null
  cloudflareRay: string | null
  shareBaseUrl: string | undefined
}

export function getShareHost(shareBaseUrl: string | undefined) {
  const origin = normalizeShareBaseUrl(shareBaseUrl)
  return origin ? new URL(origin).host : null
}

export function isPublicShareRequest({ host, cloudflareRay, shareBaseUrl }: SharedRequest) {
  const shareHost = getShareHost(shareBaseUrl)
  return Boolean(cloudflareRay) || Boolean(shareHost && host?.toLowerCase() === shareHost)
}

export function isAllowedPublicShareRequest({ method, pathname }: SharedRequest) {
  if (SHARED_EXTERNAL_API_PATH.test(pathname)) return SHARED_EXTERNAL_API_METHODS.has(method)
  if (method !== "GET" && method !== "HEAD") return false
  return SHARED_MONTH_PATH.test(pathname) || SHARED_ASSET_PATH.test(pathname)
}

export function getCurrentSharedMonthPath(section: SharedCalendarSection, now = new Date()) {
  const year = String(now.getFullYear()).padStart(4, "0")
  const month = String(now.getMonth() + 1).padStart(2, "0")
  return `/${section}/${year}/${month}`
}

export function getCurrentCuartasMonthPath(now = new Date()) {
  return getCurrentSharedMonthPath("cuartas", now)
}

export function getCurrentExternosMonthPath(now = new Date()) {
  return getCurrentSharedMonthPath("externos", now)
}

/**
 * Rutas de Cuartas o Externos sin mes/año o con valores inválidos caen al mes
 * actual de su sección en vez de bloquearse.
 */
export function getSharedSectionFallbackPath(pathname: string, now = new Date()) {
  const match = /^\/(cuartas|externos)(\/|$)/.exec(pathname)
  if (!match) return null
  if (SHARED_MONTH_PATH.test(pathname)) return null
  return getCurrentSharedMonthPath(match[1] as SharedCalendarSection, now)
}

export function getSharedCuartasFallbackPath(pathname: string, now = new Date()) {
  if (!/^\/cuartas(\/|$)/.test(pathname)) return null
  return getSharedSectionFallbackPath(pathname, now)
}

export function shouldBlockPublicShareRequest(request: SharedRequest) {
  return isPublicShareRequest(request) && !isAllowedPublicShareRequest(request)
}
