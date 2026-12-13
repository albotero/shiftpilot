import { beforeEach, describe, expect, it, vi } from "vitest"

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    work: { findUnique: vi.fn() },
    shift: { findMany: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn() },
    appSetting: { findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn(), delete: vi.fn() },
    $transaction: vi.fn(),
  },
}))

vi.mock("@/server/db", () => ({ prisma: prismaMock }))

import { DELETE, GET, PUT } from "./route"

const somaWork = { id: "soma-work", name: "Soma" }
const plan2026 = {
  year: 2026,
  mainStartDate: "2026-10-01",
  mainEndDate: "2026-10-01",
  anchorDate: "2026-10-01",
  anchorStatus: "TURNO",
  yearEndMode: "UNPLANNED",
}
const plan2027 = { ...plan2026, year: 2027, mainStartDate: "2027-10-01", mainEndDate: "2027-10-01", anchorDate: "2027-10-01" }

const baseShift = {
  date: new Date("2026-10-01T00:00:00.000Z"),
  status: "TURNO",
  durationHours: 6,
  manualOverride: false,
  notes: null,
  anesthesiologist: null,
  reminderEnabled: false,
  _count: { coverages: 0 },
}
const storedShifts = [
  { ...baseShift, id: "shift-am", period: "AM", _count: { coverages: 1 } },
  { ...baseShift, id: "shift-pm", period: "PM" },
  { ...baseShift, id: "shift-night", period: "NOCHE", status: "NOCHE", durationHours: 12 },
]

function putRequest(body: unknown) {
  return new Request("http://localhost/api/soma/annual-plan", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  prismaMock.$transaction.mockImplementation(async (operation: unknown) =>
    (operation as (transaction: unknown) => Promise<unknown>)(prismaMock),
  )
  prismaMock.work.findUnique.mockResolvedValue(somaWork)
  prismaMock.shift.findMany.mockResolvedValue([])
  prismaMock.shift.deleteMany.mockResolvedValue({ count: 0 })
  prismaMock.appSetting.findMany.mockResolvedValue([])
  prismaMock.appSetting.upsert.mockResolvedValue({})
  prismaMock.appSetting.delete.mockResolvedValue({})
  prismaMock.shift.createMany.mockImplementation(async ({ data }: { data: unknown[] }) => ({ count: data.length }))
})

describe("Annual plan listing", () => {
  it("returns every saved plan sorted by year when no year is given", async () => {
    prismaMock.appSetting.findMany.mockResolvedValue([
      { key: "soma.annualPlan.2027", value: plan2027 },
      { key: "soma.annualPlan.2026", value: plan2026 },
      { key: "soma.annualPlan.1800", value: { bogus: true } },
    ])

    const response = await GET(new Request("http://localhost/api/soma/annual-plan"))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([plan2026, plan2027])
  })
})

describe("Annual plan modification", () => {
  it("regenerates untouched automatic shifts when the stored sequence changes", async () => {
    prismaMock.appSetting.findMany.mockResolvedValue([{ key: "soma.annualPlan.2026", value: plan2026 }])
    prismaMock.shift.findMany
      .mockResolvedValueOnce(storedShifts)
      .mockResolvedValue([storedShifts[0]])

    const response = await PUT(putRequest({ ...plan2026, anchorStatus: "R1" }))
    const result = await response.json()

    expect(response.status).toBe(200)
    expect(prismaMock.shift.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["shift-pm", "shift-night"] } } })
    expect(prismaMock.shift.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ period: "PM", status: "R1", durationHours: 6, workId: somaWork.id }),
      ],
      skipDuplicates: true,
    })
    expect(result).toMatchObject({ removedShifts: 2, keptShifts: 1, insertedMainShifts: 1 })
  })

  it("keeps inserting missing shifts without deletions when the plan is unchanged", async () => {
    prismaMock.appSetting.findMany.mockResolvedValue([{ key: "soma.annualPlan.2026", value: plan2026 }])

    const response = await PUT(putRequest(plan2026))
    const result = await response.json()

    expect(response.status).toBe(200)
    expect(prismaMock.shift.deleteMany).not.toHaveBeenCalled()
    expect(result).toMatchObject({ removedShifts: 0, keptShifts: 0, insertedMainShifts: 3 })
  })

  it("plans TURNO days without NOCHE shifts from 2027 onwards", async () => {
    const response = await PUT(putRequest(plan2027))
    const result = await response.json()

    expect(response.status).toBe(200)
    expect(result).toMatchObject({ insertedMainShifts: 2 })
    expect(prismaMock.shift.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ period: "AM", status: "TURNO", durationHours: 6 }),
        expect.objectContaining({ period: "PM", status: "TURNO", durationHours: 6 }),
      ],
      skipDuplicates: true,
    })
  })
})

describe("Annual plan deletion", () => {
  it("deletes the plan and its untouched automatic shifts, keeping covered ones", async () => {
    prismaMock.appSetting.findMany.mockResolvedValue([{ key: "soma.annualPlan.2026", value: plan2026 }])
    prismaMock.shift.findMany.mockResolvedValue(storedShifts)

    const response = await DELETE(
      new Request("http://localhost/api/soma/annual-plan?year=2026", { method: "DELETE" }),
    )
    const result = await response.json()

    expect(response.status).toBe(200)
    expect(prismaMock.shift.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["shift-pm", "shift-night"] } } })
    expect(prismaMock.appSetting.delete).toHaveBeenCalledWith({ where: { key: "soma.annualPlan.2026" } })
    expect(result).toEqual({ year: 2026, deletedShifts: 2, keptShifts: 1 })
  })

  it("returns 404 when there is no plan for the year", async () => {
    const response = await DELETE(
      new Request("http://localhost/api/soma/annual-plan?year=2031", { method: "DELETE" }),
    )

    expect(response.status).toBe(404)
    expect(prismaMock.appSetting.delete).not.toHaveBeenCalled()
    expect(prismaMock.shift.deleteMany).not.toHaveBeenCalled()
  })
})
