import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  if (auth.effectiveUser.role === "client") {
    return NextResponse.json({ error: "客户角色无权上传设计文件" }, { status: 403 });
  }

  const formData = await req.formData();
  const file = formData.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "未检测到上传文件" }, { status: 400 });
  }

  const bytes = await file.arrayBuffer();
  const buffer = Buffer.from(bytes);
  if (buffer.byteLength > 4 * 1024 * 1024) {
    return NextResponse.json(
      { error: "单张图片请控制在 4MB 以内" },
      { status: 400 }
    );
  }

  const ext = path.extname(file.name).toLowerCase() || ".png";
  const safeExt = [".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif"].includes(ext)
    ? ext
    : ".png";

  // On Vercel Serverless (read-only public/), return an inline Data URL directly!
  if (process.env.VERCEL) {
    const mimeMap: Record<string, string> = {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".svg": "image/svg+xml",
      ".gif": "image/gif",
    };
    const mime = mimeMap[safeExt] || file.type || "image/png";
    return NextResponse.json({
      ok: true,
      url: `data:${mime};base64,${buffer.toString("base64")}`,
      originalName: file.name,
    });
  }

  const filename = `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}${safeExt}`;
  const uploadDir = path.join(process.cwd(), "public", "uploads");
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  fs.writeFileSync(path.join(uploadDir, filename), buffer);

  return NextResponse.json({
    ok: true,
    url: `/uploads/${filename}`,
    originalName: file.name,
  });
}
