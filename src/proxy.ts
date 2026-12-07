import { NextRequest, NextResponse } from "next/server";
import { rejectUnauthorizedAdmin } from "@/lib/admin-auth";

export function proxy(request: NextRequest) {
  return rejectUnauthorizedAdmin(request) ?? NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*", "/api/scrape/:path*"],
};
