import { readClipImage } from "@/lib/server/clip-images";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 不需要登录：粘贴时是聊天软件来取图片，它没有登录 cookie。文件名是随机的，24 小时后失效。 */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const data = readClipImage(file);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=86400",
      "X-Robots-Tag": "noindex",
    },
  });
}
