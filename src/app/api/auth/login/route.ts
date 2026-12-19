import { NextResponse } from "next/server";
import { login, SESSION_COOKIE } from "@/lib/server/auth";
import { authErrorResponse, publicUser, readJson } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await readJson(request);
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "local";
  try {
    const result = login(String(body.username ?? ""), String(body.password ?? ""), ip);
    const res = NextResponse.json({ user: publicUser(result.user) });
    res.cookies.set(SESSION_COOKIE, result.token, {
      httpOnly: true,
      sameSite: "lax",
      // 现在是 http 访问；以后上了 https 会自动加 secure
      secure: request.headers.get("x-forwarded-proto") === "https" || new URL(request.url).protocol === "https:",
      path: "/",
      maxAge: result.maxAge,
    });
    return res;
  } catch (error) {
    return authErrorResponse(error, "login");
  }
}
