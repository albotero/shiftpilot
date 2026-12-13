import { redirect } from "next/navigation"
import { getCurrentCuartasMonthPath } from "@/lib/calendar/shared-access"

export const dynamic = "force-dynamic"

// /cuartas/<año> sin mes cae al mes actual.
export default function SharedCuartasYearPage() {
  redirect(getCurrentCuartasMonthPath())
}
