import { NextResponse } from "next/server";
import { ArchiveInputError, recordSend, removeSend } from "@/lib/server/archive";
import { readJson, withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withUser(async (user, request) => {
  try {
    recordSend(user.id, await readJson(request));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ArchiveInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("[sends]", error);
    return NextResponse.json({ error: "存档失败。" }, { status: 500 });
  }
});

export const DELETE = withUser(async (user, request) => {
  const body = await readJson(request);
  removeSend(user.id, String(body.batchId ?? ""), String(body.studentKey ?? ""));
  return NextResponse.json({ ok: true });
});
