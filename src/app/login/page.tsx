import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/LoginForm";
import { currentUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "登录" };
export const dynamic = "force-dynamic";

const safeNext = (next: string | undefined) => (next && next.startsWith("/") && !next.startsWith("//") ? next : "/learning-stage-feedback");

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await currentUser()) redirect(safeNext(next) as never);
  return <LoginForm next={safeNext(next)} />;
}
