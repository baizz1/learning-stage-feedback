import { NextResponse } from "next/server";
import { llmConfigured } from "@/lib/comment-studio/llm";
import { withUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withUser(() =>
  NextResponse.json({
    aiReady: llmConfigured(),
    model: llmConfigured() ? process.env.LLM_MODEL || "gpt-6.2-sol" : null,
  }),
);
