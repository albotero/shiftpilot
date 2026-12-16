import { redirect } from "next/navigation"
import { getCurrentExternosMonthPath } from "@/lib/calendar/shared-access"

export const dynamic = "force-dynamic"

// /externos/<año> sin mes cae al mes actual.
export default function SharedExternosYearPage() {
  redirect(getCurrentExternosMonthPath())
}
