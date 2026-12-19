import { NextResponse } from "next/server";
import { createUser, listUsers } from "@/lib/server/auth";
import { authErrorResponse, readJson, withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withUser(() => NextResponse.json({ users: listUsers() }), { admin: true });

export const POST = withUser(
  async (_user, request) => {
    const body = await readJson(request);
    try {
      const user = createUser({
        username: String(body.username ?? ""),
        displayName: String(body.displayName ?? ""),
        password: String(body.password ?? ""),
        role: body.role === "admin" ? "admin" : "teacher",
      });
      return NextResponse.json({ user }, { status: 201 });
    } catch (error) {
      return authErrorResponse(error, "users:create");
    }
  },
  { admin: true },
);
