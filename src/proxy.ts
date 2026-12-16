import { NextResponse, type NextRequest } from "next/server"
import {
  SHARED_NOT_FOUND_PATH,
  getSharedSectionFallbackPath,
  isPublicShareRequest,
  shouldBlockPublicShareRequest,
} from "@/lib/calendar/shared-access"

export function proxy(request: NextRequest) {
  const sharedRequest = {
    method: request.method,
    pathname: request.nextUrl.pathname,
    host: request.headers.get("host"),
    cloudflareRay: request.headers.get("cf-ray"),
    shareBaseUrl: process.env.SHIFTPILOT_SHARE_URL,
  }

  if (isPublicShareRequest(sharedRequest) && (request.method === "GET" || request.method === "HEAD")) {
    const fallback = getSharedSectionFallbackPath(request.nextUrl.pathname)
    if (fallback) return NextResponse.redirect(new URL(fallback, request.url))
  }

  const blocked = shouldBlockPublicShareRequest(sharedRequest)
  if (!blocked) return NextResponse.next()

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new NextResponse(null, { status: 404 })
  }
  return NextResponse.rewrite(new URL(SHARED_NOT_FOUND_PATH, request.url))
}
