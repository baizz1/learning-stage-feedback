import { NextResponse } from "next/server";
import { CommentInputError, deleteComment, updateComment } from "@/lib/server/comments";
import { readJson, withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const gone = () => NextResponse.json({ error: "这条评语已经不在评语库里了。" }, { status: 404 });

export const PATCH = withUser(async (user, request, context: Context) => {
  const { id } = await context.params;
  try {
    const comment = updateComment(user.id, id, await readJson(request));
    return comment ? NextResponse.json({ comment }) : gone();
  } catch (error) {
    if (error instanceof CommentInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("[comments] update", error);
    return NextResponse.json({ error: "保存失败，请稍后再试。" }, { status: 500 });
  }
});

export const DELETE = withUser(async (user, _request, context: Context) => {
  const { id } = await context.params;
  return deleteComment(user.id, id) ? NextResponse.json({ ok: true }) : gone();
});
