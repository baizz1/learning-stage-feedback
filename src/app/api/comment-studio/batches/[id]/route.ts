import { NextResponse } from "next/server";
import { deleteBatch, listSends } from "@/lib/server/archive";
import { withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const GET = withUser(async (user, _request, context: Context) => {
  const { id } = await context.params;
  return NextResponse.json({ sends: listSends(user.id, id) });
});

export const DELETE = withUser(async (user, _request, context: Context) => {
  const { id } = await context.params;
  return deleteBatch(user.id, id)
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "这次存档已经不在了。" }, { status: 404 });
});
