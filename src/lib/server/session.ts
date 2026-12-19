import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AuthError, ensureAdmin, SESSION_COOKIE, userFromToken, type User } from "./auth";

/** 当前登录的老师；没登录返回 null */
export async function currentUser(): Promise<User | null> {
  ensureAdmin();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return userFromToken(token);
}

export const unauthorized = () => NextResponse.json({ error: "请先登录。" }, { status: 401 });

export function authErrorResponse(error: unknown, label: string) {
  if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(`[${label}]`, error);
  return NextResponse.json({ error: "操作失败，请稍后再试。" }, { status: 500 });
}

/** 接口统一包一层：没登录直接 401 */
export function withUser<A extends unknown[]>(
  handler: (user: User, request: Request, ...rest: A) => Promise<Response> | Response,
  options: { admin?: boolean } = {},
) {
  return async (request: Request, ...rest: A) => {
    const user = await currentUser();
    if (!user) return unauthorized();
    if (options.admin && user.role !== "admin") return NextResponse.json({ error: "只有管理员能做这个操作。" }, { status: 403 });
    return handler(user, request, ...rest);
  };
}

export const publicUser = (u: User) => ({ id: u.id, username: u.username, displayName: u.displayName, role: u.role });

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
