import { NextResponse } from "next/server";
import { ClipImageError, saveClipImage } from "@/lib/server/clip-images";
import { withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 上传一张复制用的 PNG（请求体就是图片本身），返回文件名 */
export const POST = withUser(async (_user, request) => {
  try {
    const name = saveClipImage(Buffer.from(await request.arrayBuffer()));
    return NextResponse.json({ name });
  } catch (error) {
    if (error instanceof ClipImageError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("[clip-images]", error);
    return NextResponse.json({ error: "图片上传失败。" }, { status: 500 });
  }
});
