import { NextResponse } from "next/server";
import { updateUser } from "@/lib/server/auth";
import { authErrorResponse, readJson, withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const PATCH = withUser(
  async (actor, request, context: Context) => {
    const { id } = await context.params;
    const body = await readJson(request);
    try {
      const user = updateUser(actor, id, {
        displayName: typeof body.displayName === "string" ? body.displayName : undefined,
        password: typeof body.password === "string" ? body.password : undefined,
        disabled: typeof body.disabled === "boolean" ? body.disabled : undefined,
      });
      return NextResponse.json({ user });
    } catch (error) {
      return authErrorResponse(error, "users:update");
    }
  },
  { admin: true },
);
