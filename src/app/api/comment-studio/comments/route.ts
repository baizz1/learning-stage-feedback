import { NextResponse } from "next/server";
import { CommentInputError, createComment, listComments } from "@/lib/server/comments";
import { readJson, withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withUser((user) => NextResponse.json({ comments: listComments(user.id) }));

export const POST = withUser(async (user, request) => {
  try {
    const comment = createComment(user.id, await readJson(request));
    return NextResponse.json({ comment }, { status: 201 });
  } catch (error) {
    if (error instanceof CommentInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("[comments] create", error);
    return NextResponse.json({ error: "保存失败，请稍后再试。" }, { status: 500 });
  }
});
