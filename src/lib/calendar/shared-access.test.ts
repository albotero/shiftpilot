import { describe, expect, it } from "vitest"
import {
  getShareHost,
  getSharedCuartasFallbackPath,
  getSharedSectionFallbackPath,
  shouldBlockPublicShareRequest,
} from "./shared-access"

const shareBaseUrl = "https://calendario.albotero.com"

function request(pathname: string, overrides: Partial<Parameters<typeof shouldBlockPublicShareRequest>[0]> = {}) {
  return {
    method: "GET",
    pathname,
    host: "calendario.albotero.com",
    cloudflareRay: null,
    shareBaseUrl,
    ...overrides,
  }
}

describe("shared access", () => {
  it("reads the public host from the share URL", () => {
    expect(getShareHost(shareBaseUrl)).toBe("calendario.albotero.com")
    expect(getShareHost("not a url")).toBeNull()
  })

  it("allows shared months and static assets on the public host", () => {
    expect(shouldBlockPublicShareRequest(request("/2026/10"))).toBe(false)
    expect(shouldBlockPublicShareRequest(request("/2026/10/"))).toBe(false)
    expect(shouldBlockPublicShareRequest(request("/cuartas/2026/10"))).toBe(false)
    expect(shouldBlockPublicShareRequest(request("/externos/2026/10"))).toBe(false)
    expect(shouldBlockPublicShareRequest(request("/_next/static/chunks/app.js"))).toBe(false)
    expect(shouldBlockPublicShareRequest(request("/favicon.ico", { method: "HEAD" }))).toBe(false)
  })

  it("blocks the rest of the app on the public host", () => {
    for (const pathname of [
      "/",
      "/calendar",
      "/cuartas",
      "/externos",
      "/finance",
      "/api/calendar",
      "/api/external-shifts/pin",
      "/2026/10/extra",
      "/_next/image",
    ]) {
      expect(shouldBlockPublicShareRequest(request(pathname))).toBe(true)
    }
    expect(shouldBlockPublicShareRequest(request("/2026/10", { method: "POST" }))).toBe(true)
  })

  it("falls back to the current Cuartas month when the path misses or breaks year/month", () => {
    const now = new Date(2026, 11, 12, 12)
    expect(getSharedCuartasFallbackPath("/cuartas", now)).toBe("/cuartas/2026/12")
    expect(getSharedCuartasFallbackPath("/cuartas/2027", now)).toBe("/cuartas/2026/12")
    expect(getSharedCuartasFallbackPath("/cuartas/abc/de", now)).toBe("/cuartas/2026/12")
    expect(getSharedCuartasFallbackPath("/cuartas/2027/01", now)).toBeNull()
    expect(getSharedCuartasFallbackPath("/2026/10", now)).toBeNull()
    expect(getSharedCuartasFallbackPath("/calendar", now)).toBeNull()
  })

  it("lets the public host read and write external shifts but not touch their PIN", () => {
    expect(shouldBlockPublicShareRequest(request("/api/external-shifts"))).toBe(false)
    expect(shouldBlockPublicShareRequest(request("/api/external-shifts", { method: "POST" }))).toBe(false)
    expect(shouldBlockPublicShareRequest(request("/api/external-shifts", { method: "DELETE" }))).toBe(false)
    expect(shouldBlockPublicShareRequest(request("/api/external-shifts", { method: "PUT" }))).toBe(true)
    expect(shouldBlockPublicShareRequest(request("/api/external-shifts/pin", { method: "PUT" }))).toBe(true)
    expect(shouldBlockPublicShareRequest(request("/api/cuartas/shifts", { method: "POST" }))).toBe(true)
  })

  it("falls back to the current Externos month like Cuartas", () => {
    const now = new Date(2026, 11, 12, 12)
    expect(getSharedSectionFallbackPath("/externos", now)).toBe("/externos/2026/12")
    expect(getSharedSectionFallbackPath("/externos/2027", now)).toBe("/externos/2026/12")
    expect(getSharedSectionFallbackPath("/externos/2027/01", now)).toBeNull()
    expect(getSharedSectionFallbackPath("/cuartas/abc", now)).toBe("/cuartas/2026/12")
    expect(getSharedSectionFallbackPath("/2026/10", now)).toBeNull()
  })

  it("treats any request coming through Cloudflare as public", () => {
    expect(shouldBlockPublicShareRequest(request("/calendar", { host: "172.17.20.129:3000", cloudflareRay: "abc" }))).toBe(true)
    expect(shouldBlockPublicShareRequest(request("/calendar", { shareBaseUrl: undefined, cloudflareRay: "abc" }))).toBe(true)
  })

  it("leaves the LAN app untouched", () => {
    expect(shouldBlockPublicShareRequest(request("/calendar", { host: "shiftpilot.albotero.com:3000" }))).toBe(false)
    expect(shouldBlockPublicShareRequest(request("/api/calendar", { host: "shiftpilot.albotero.com:3000", method: "POST" }))).toBe(false)
  })
})
