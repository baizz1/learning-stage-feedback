import { NextResponse } from "next/server";
import { searchStudentSends } from "@/lib/server/archive";
import { withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withUser((user, request) => {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  return NextResponse.json({ sends: searchStudentSends(user.id, q) });
});
