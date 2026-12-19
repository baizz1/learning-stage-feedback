import { NextResponse } from "next/server";
import { changeOwnPassword } from "@/lib/server/auth";
import { authErrorResponse, readJson, withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  try {
    changeOwnPassword(user, String(body.oldPassword ?? ""), String(body.newPassword ?? ""));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return authErrorResponse(error, "password");
  }
});
