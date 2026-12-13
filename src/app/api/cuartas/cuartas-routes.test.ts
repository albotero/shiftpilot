import { beforeEach, describe, expect, it, vi } from "vitest"

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    work: { findUnique: vi.fn(), upsert: vi.fn() },
    shift: { findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn(), delete: vi.fn() },
    appSetting: { findUnique: vi.fn(), upsert: vi.fn() },
    $transaction: vi.fn(),
  },
}))

vi.mock("@/server/db", () => ({ prisma: prismaMock }))

import { GET as getRotation, PUT as putRotation } from "./rotation/route"
import { DELETE as deleteShift, GET as getShifts, POST as createShifts } from "./shifts/route"

const cuartasWork = { id: "cuartas-work", name: "Cuartas" }
const rotation = { anchorDate: "2026-01-20", anchorStatus: "TURNO" }

function jsonRequest(method: string, body: unknown) {
  return new Request("http://localhost/api/cuartas", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  prismaMock.$transaction.mockImplementation(async (operations: Promise<unknown>[]) => Promise.all(operations))
  prismaMock.work.upsert.mockResolvedValue(cuartasWork)
  prismaMock.appSetting.upsert.mockResolvedValue({})
})

describe("Cuartas rotation route", () => {
  it("returns null before the anchor is configured and saves it afterwards", async () => {
    prismaMock.appSetting.findUnique.mockResolvedValue(null)
    expect(await (await getRotation()).json()).toBeNull()

    const response = await putRotation(jsonRequest("PUT", rotation))
    expect(response.status).toBe(200)
    expect(prismaMock.appSetting.upsert).toHaveBeenCalledWith({
      where: { key: "cuartas.rotation" },
      create: { key: "cuartas.rotation", value: rotation },
      update: { value: rotation },
    })
  })

  it("rejects an invalid anchor status", async () => {
    const response = await putRotation(jsonRequest("PUT", { ...rotation, anchorStatus: "R5" }))
    expect(response.status).toBe(400)
    expect(prismaMock.appSetting.upsert).not.toHaveBeenCalled()
  })
})

describe("Cuartas covered shifts route", () => {
  it("returns an empty list while the Cuartas work does not exist", async () => {
    prismaMock.work.findUnique.mockResolvedValue(null)
    const response = await getShifts()
    expect(await response.json()).toEqual([])
    expect(prismaMock.shift.findMany).not.toHaveBeenCalled()
  })

  it("creates covered shifts per period under the Cuartas work", async () => {
    prismaMock.shift.upsert.mockImplementation(async ({ create }: { create: Record<string, unknown> }) => ({
      id: `shift-${create.period}`,
      ...create,
    }))

    const response = await createShifts(
      jsonRequest("POST", { date: "2026-02-10", periods: ["AM", "PM", "NOCHE"], anesthesiologist: "Yo" }),
    )
    const result = await response.json()

    expect(response.status).toBe(201)
    expect(prismaMock.work.upsert).toHaveBeenCalledWith({
      where: { name: "Cuartas" },
      create: { name: "Cuartas" },
      update: {},
    })
    expect(prismaMock.shift.upsert).toHaveBeenCalledTimes(3)
    expect(prismaMock.shift.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          workId: cuartasWork.id,
          period: "NOCHE",
          status: "TURNO_OTRA_PERSONA",
          durationHours: 12,
          manualOverride: true,
          anesthesiologist: "Yo",
        }),
      }),
    )
    expect(result).toEqual([
      { id: "shift-AM", date: "2026-02-10", period: "AM", anesthesiologist: "Yo" },
      { id: "shift-PM", date: "2026-02-10", period: "PM", anesthesiologist: "Yo" },
      { id: "shift-NOCHE", date: "2026-02-10", period: "NOCHE", anesthesiologist: "Yo" },
    ])
  })

  it("only deletes shifts that belong to the Cuartas work", async () => {
    prismaMock.shift.findUnique.mockResolvedValue({ id: "soma-shift", work: { name: "Soma" } })
    const rejected = await deleteShift(jsonRequest("DELETE", { id: "soma-shift" }))
    expect(rejected.status).toBe(404)
    expect(prismaMock.shift.delete).not.toHaveBeenCalled()

    prismaMock.shift.findUnique.mockResolvedValue({ id: "cuartas-shift", work: cuartasWork })
    const response = await deleteShift(jsonRequest("DELETE", { id: "cuartas-shift" }))
    expect(response.status).toBe(200)
    expect(prismaMock.shift.delete).toHaveBeenCalledWith({ where: { id: "cuartas-shift" } })
  })
})
