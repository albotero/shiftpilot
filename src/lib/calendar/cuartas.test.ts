import { describe, expect, it } from "vitest"
import {
  getCuartasRotationDays,
  getCuartasRotationYear,
  type CuartasRotation,
  type CuartasSequenceBounds,
} from "./cuartas"

const anchor2027: CuartasRotation = { anchorDate: "2027-01-10", anchorStatus: "TURNO" }
const anchor2026: CuartasRotation = { anchorDate: "2026-12-01", anchorStatus: "R1" }
const bounds2027: CuartasSequenceBounds = { startDate: "2027-01-10", endDate: "2027-12-23" }

describe("Cuartas per-year rotation", () => {
  it("derives the year from the anchor date", () => {
    expect(getCuartasRotationYear(anchor2027)).toBe(2027)
  })

  it("respects the main-sequence limits of the year", () => {
    const days = getCuartasRotationDays(
      new Map([[2027, anchor2027]]),
      new Map([[2027, bounds2027]]),
      "2027-01-01",
      "2027-12-31",
    )

    expect(days.has("2027-01-04")).toBe(false)
    expect(days.has("2027-01-09")).toBe(false)
    expect(days.get("2027-01-10")).toBe("TURNO")
    expect(days.has("2027-12-23")).toBe(true)
    expect(days.has("2027-12-24")).toBe(false)
  })

  it("does not fill dates outside the anchor's calendar year", () => {
    const days = getCuartasRotationDays(
      new Map([[2027, anchor2027]]),
      new Map([[2027, bounds2027]]),
      "2026-12-28",
      "2027-01-31",
    )

    expect(days.has("2026-12-28")).toBe(false)
    expect(days.has("2026-12-31")).toBe(false)
    expect(days.has("2027-01-09")).toBe(false)
    expect(days.get("2027-01-10")).toBe("TURNO")
  })

  it("falls back to the full calendar year when the year has no annual plan", () => {
    const days = getCuartasRotationDays(
      new Map([
        [2026, anchor2026],
        [2027, anchor2027],
      ]),
      new Map([[2027, bounds2027]]),
      "2026-12-28",
      "2027-01-03",
    )

    // 2026 sin plan anual: todo el año; 2026-12-31 (jueves) con ancla R1 el 1 dic → R1.
    expect(days.get("2026-12-31")).toBe("R1")
    // 2027 con límites desde el 10 ene: nada antes.
    expect(days.has("2027-01-02")).toBe(false)
  })

  it("leaves every date empty when no anchor exists for the range", () => {
    expect(getCuartasRotationDays(new Map(), new Map(), "2026-01-01", "2026-01-31").size).toBe(0)
  })
})
