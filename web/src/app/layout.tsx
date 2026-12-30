import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CoTrace 合序 · AI 辅助设计评审与共创平台",
  description:
    "CoTrace 合序 — AI 辅助设计评审与共创平台，面向设计师、团队与客户的双阶段画布、调研选词、量化智能评分与多方协同评审工作台",
  icons: {
    icon: "/brand/cotrace-icon.svg",
    shortcut: "/brand/cotrace-icon.svg",
    apple: "/brand/cotrace-icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="h-screen w-screen overflow-hidden antialiased">{children}</body>
    </html>
  );
}
