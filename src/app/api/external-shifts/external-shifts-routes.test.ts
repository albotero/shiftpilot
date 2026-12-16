import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    externalShift: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), delete: vi.fn() },
    shift: { findMany: vi.fn() },
    appSetting: { findUnique: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
  },
}))

vi.mock("@/server/db", () => ({ prisma: prismaMock }))

import { DELETE as deleteShift, GET as getShifts, POST as createShift } from "./route"
import { PUT as putPin } from "./pin/route"
import { hashExternalPin } from "@/server/external-pin"

const shareBaseUrl = "https://calendario.albotero.com"

function jsonRequest(method: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/external-shifts", {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  })
}

function publicRequest(method: string, body: unknown, pin?: string) {
  return jsonRequest(method, body, {
    host: "calendario.albotero.com",
    ...(pin ? { "x-externos-pin": pin } : {}),
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv("SHIFTPILOT_SHARE_URL", shareBaseUrl)
  prismaMock.externalShift.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    id: "ext-1",
    ...data,
  }))
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("External shifts route", () => {
  it("merges Cuartas shifts tagged by source with the external ones", async () => {
    prismaMock.externalShift.findMany.mockResolvedValue([
      { id: "ext-1", date: new Date("2026-02-10T00:00:00.000Z"), period: "AM", anesthesiologist: "Zoe" },
      { id: "ext-2", date: new Date("2026-02-10T00:00:00.000Z"), period: "AM", anesthesiologist: "Ana" },
    ])
    prismaMock.shift.findMany.mockResolvedValue([
      { id: "cuartas-1", date: new Date("2026-02-10T00:00:00.000Z"), period: "AM", anesthesiologist: "Luis" },
    ])

    const response = await getShifts()

    expect(await response.json()).toEqual([
      { id: "cuartas-1", date: "2026-02-10", period: "AM", anesthesiologist: "Luis", source: "CUARTAS" },
      { id: "ext-2", date: "2026-02-10", period: "AM", anesthesiologist: "Ana", source: "EXTERNO" },
      { id: "ext-1", date: "2026-02-10", period: "AM", anesthesiologist: "Zoe", source: "EXTERNO" },
    ])
  })

  it("creates several anesthesiologists for the same period from the LAN without a PIN", async () => {
    const first = await createShift(jsonRequest("POST", { date: "2026-02-10", period: "AM", anesthesiologist: "Ana" }))
    const second = await createShift(jsonRequest("POST", { date: "2026-02-10", period: "AM", anesthesiologist: "Zoe" }))

    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(prismaMock.externalShift.create).toHaveBeenCalledTimes(2)
    expect(prismaMock.appSetting.findUnique).not.toHaveBeenCalled()
    expect(await first.json()).toEqual({
      id: "ext-1",
      date: "2026-02-10",
      period: "AM",
      anesthesiologist: "Ana",
      source: "EXTERNO",
    })
  })

  it("refuses public writes while no PIN is configured", async () => {
    prismaMock.appSetting.findUnique.mockResolvedValue(null)
    const response = await createShift(
      publicRequest("POST", { date: "2026-02-10", period: "AM", anesthesiologist: "Ana" }, "1234"),
    )
    expect(response.status).toBe(403)
    expect(prismaMock.externalShift.create).not.toHaveBeenCalled()
  })

  it("checks the shared PIN on public writes", async () => {
    prismaMock.appSetting.findUnique.mockResolvedValue({ key: "externos.editPin", value: hashExternalPin("1234") })

    const rejected = await createShift(
      publicRequest("POST", { date: "2026-02-10", period: "AM", anesthesiologist: "Ana" }, "9999"),
    )
    expect(rejected.status).toBe(401)
    expect(prismaMock.externalShift.create).not.toHaveBeenCalled()

    const accepted = await createShift(
      publicRequest("POST", { date: "2026-02-10", period: "AM", anesthesiologist: "Ana" }, "1234"),
    )
    expect(accepted.status).toBe(201)

    prismaMock.externalShift.findUnique.mockResolvedValue({ id: "ext-1" })
    const deleted = await deleteShift(publicRequest("DELETE", { id: "ext-1" }, "1234"))
    expect(deleted.status).toBe(200)
    expect(prismaMock.externalShift.delete).toHaveBeenCalledWith({ where: { id: "ext-1" } })
  })

  it("rejects NOCHE because external shifts only have AM and PM", async () => {
    const response = await createShift(jsonRequest("POST", { date: "2026-02-10", period: "NOCHE", anesthesiologist: "Ana" }))
    expect(response.status).toBe(400)
  })

  it("does not delete Cuartas shifts through the external route", async () => {
    prismaMock.externalShift.findUnique.mockResolvedValue(null)
    const response = await deleteShift(jsonRequest("DELETE", { id: "cuartas-1" }))
    expect(response.status).toBe(404)
    expect(prismaMock.externalShift.delete).not.toHaveBeenCalled()
  })

  it("stores the PIN hashed instead of in clear text", async () => {
    prismaMock.appSetting.upsert.mockResolvedValue({})
    const response = await putPin(jsonRequest("PUT", { pin: "1234" }))
    expect(response.status).toBe(200)
    const call = prismaMock.appSetting.upsert.mock.calls[0][0] as { create: { value: { salt: string; hash: string } } }
    expect(call.create.value.hash).not.toContain("1234")
    expect(call.create.value.salt).toHaveLength(32)

    const tooShort = await putPin(jsonRequest("PUT", { pin: "12" }))
    expect(tooShort.status).toBe(400)
  })
})
