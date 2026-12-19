import { NextResponse } from "next/server";
import { publicUser, withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withUser((user) => NextResponse.json({ user: publicUser(user) }));
