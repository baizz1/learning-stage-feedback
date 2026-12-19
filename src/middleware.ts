import { NextResponse, type NextRequest } from "next/server";

/**
 * 登录检查（第一道门）：没有登录 cookie 的，页面跳到 /login，接口返回 401。
 * cookie 是否有效、账号是否停用，由各个页面和接口在服务器端再查数据库确认。
 */
const SESSION_COOKIE = "xq_session";
const PUBLIC = ["/login", "/api/auth/login"];

/**
 * 配了 HTTPS_REDIRECT_ORIGIN（如 https://your-server.example.com:3443）时，http 直连的页面访问自动跳到 https。
 * 复制图片（企业微信要用）只有 https 页面才允许。接口和本机访问不跳，免得影响测试和脚本。
 */
function httpsRedirect(request: NextRequest) {
  const origin = process.env.HTTPS_REDIRECT_ORIGIN;
  if (!origin || request.method !== "GET") return null;
  if (request.headers.get("x-forwarded-proto") === "https") return null;
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  if (!host || host === "localhost" || host === "127.0.0.1" || host === "[::1]") return null;
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) return null;
  return NextResponse.redirect(new URL(pathname + search, origin), 307);
}

export function middleware(request: NextRequest) {
  const toHttps = httpsRedirect(request);
  if (toHttps) return toHttps;
  const { pathname, search } = request.nextUrl;
  if (PUBLIC.includes(pathname)) return NextResponse.next();
  // 复制用的临时图片：聊天软件粘贴时来取，没有登录 cookie（文件名随机，24 小时失效）
  if (request.method === "GET" && /^\/api\/clip-images\/[0-9a-f-]{36}\.png$/.test(pathname)) return NextResponse.next();
  if (request.cookies.get(SESSION_COOKIE)?.value) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  }
  const login = pathname === "/" ? "/login" : `/login?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(new URL(login, browserOrigin(request)), 307);
}

/**
 * 浏览器打开的地址（协议 + 主机 + 端口）。服务在 Caddy 后面（127.0.0.1:3001），
 * request.nextUrl 拼出来的是 localhost:3001，所以按浏览器发来的 Host 头拼，跳转后还留在 3000 或 3443。
 */
function browserOrigin(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(/:$/, "");
  if (!host || !/^[\w.\-\[\]:]+$/.test(host) || !/^https?$/.test(proto)) return request.nextUrl.origin;
  return `${proto}://${host}`;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icon.svg).*)"],
};
