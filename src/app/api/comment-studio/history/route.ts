import { NextResponse } from "next/server";
import { studentHistory } from "@/lib/server/archive";
import { readJson, withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 这张表里的学生以前收到过哪些评语（去掉姓名的模板），每人最多 5 次 */
export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  const keys = Array.isArray(body.studentKeys) ? body.studentKeys.filter((k): k is string => typeof k === "string") : [];
  const history = studentHistory(user.id, keys, {
    excludeBatchId: typeof body.excludeBatchId === "string" ? body.excludeBatchId : undefined,
    limit: 5,
  });
  return NextResponse.json({ history });
});
