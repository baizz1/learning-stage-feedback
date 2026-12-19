import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "学情评语",
    template: "%s · 教学工具台",
  },
  description: "拖入学情表，按学生情况分组，由 AI 起草给家长的评语，老师挑选后逐个复制。",
};

export const viewport: Viewport = {
  themeColor: "#e3f2fd",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
