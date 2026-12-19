import type { Metadata } from "next";
import { redirect } from "next/navigation";
import CommentStudio from "@/components/comment-studio/CommentStudio";
import { currentUser, publicUser } from "@/lib/server/session";

export const metadata: Metadata = {
  title: "学情评语",
  description: "拖入学情表，按学生情况分组，由 AI 起草给家长的评语，老师挑选后逐个复制。",
};
export const dynamic = "force-dynamic";

export default async function LearningStageFeedbackPage() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/learning-stage-feedback" as never);
  return <CommentStudio user={publicUser(user)} />;
}
