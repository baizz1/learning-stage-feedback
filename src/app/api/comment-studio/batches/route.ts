import { NextResponse } from "next/server";
import { createBatch, listBatches } from "@/lib/server/archive";
import { readJson, withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withUser((user) => NextResponse.json({ batches: listBatches(user.id) }));

export const POST = withUser(async (user, request) => {
  const id = createBatch(user.id, await readJson(request));
  return NextResponse.json({ id }, { status: 201 });
});
