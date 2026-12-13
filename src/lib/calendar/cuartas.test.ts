import { describe, expect, it } from "vitest"
import { getCuartasRotationDays, getCuartasRotationYear, type CuartasRotation } from "./cuartas"

const anchor2027: CuartasRotation = { anchorDate: "2027-01-20", anchorStatus: "TURNO" }
const anchor2026: CuartasRotation = { anchorDate: "2026-12-01", anchorStatus: "R1" }

describe("Cuartas per-year rotation", () => {
  it("derives the year from the anchor date", () => {
    expect(getCuartasRotationYear(anchor2027)).toBe(2027)
  })

  it("does not fill dates outside the anchor's calendar year", () => {
    const days = getCuartasRotationDays(new Map([[2027, anchor2027]]), "2026-12-28", "2027-01-31")

    expect(days.has("2026-12-28")).toBe(false)
    expect(days.has("2026-12-31")).toBe(false)
    expect(days.get("2027-01-01")).toBeDefined()
    expect(days.get("2027-01-20")).toBe("TURNO")
  })

  it("uses each year's own anchor across a year boundary", () => {
    const days = getCuartasRotationDays(
      new Map([
        [2026, anchor2026],
        [2027, anchor2027],
      ]),
      "2026-12-28",
      "2027-01-03",
    )

    expect(days.get("2026-12-31")).toBeDefined()
    expect(days.get("2027-01-01")).toBeDefined()
    // 2026-12-31 (jueves): ancla 2026 con R1 el 1 dic, 30 días después → R1 de nuevo.
    expect(days.get("2026-12-31")).toBe("R1")
  })

  it("leaves every date empty when no anchor exists for the range", () => {
    expect(getCuartasRotationDays(new Map(), "2026-01-01", "2026-01-31").size).toBe(0)
  })
})
