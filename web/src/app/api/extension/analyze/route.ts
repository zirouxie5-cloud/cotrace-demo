import { NextRequest, NextResponse } from "next/server";
import { analyzeMaterialText } from "@/lib/ai";
import { getAuthContext } from "@/lib/auth";
import { canWriteStage1, getDb } from "@/lib/store";

export const maxDuration = 60;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json(
      { error: "未授权，请先在插件中绑定平台登录令牌" },
      { status: 401, headers: CORS_HEADERS }
    );
  }
  const body = (await req.json().catch(() => ({}))) as {
    projectId?: string;
    selectedText?: string;
    sourceUrl?: string;
    sourceTitle?: string;
  };

  if (!body.projectId || !body.selectedText?.trim()) {
    return NextResponse.json(
      { error: "缺少目标项目或选中文本片段" },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const project = getDb().projects.find((p) => p.id === body.projectId);
  if (!project) {
    return NextResponse.json({ error: "目标项目不存在" }, { status: 404, headers: CORS_HEADERS });
  }
  if (project.status !== "in_progress" || !canWriteStage1(project, auth.effectiveUser)) {
    return NextResponse.json(
      { error: "当前账号无权向该项目写入调研资料，或项目已结束/归档" },
      { status: 403, headers: CORS_HEADERS }
    );
  }

  const activeBrief = project.briefVersions.find(
    (b) => b.id === project.activeBriefVersionId
  );

  try {
    const { highlights, isMockResult } = await analyzeMaterialText(
      body.selectedText.trim(),
      activeBrief
    );
    return NextResponse.json(
      {
        ok: true,
        projectId: project.id,
        projectName: project.name,
        briefVersionId: activeBrief?.id,
        briefLabel: activeBrief?.label || "Brief V1",
        highlights,
        isMockResult,
      },
      { headers: CORS_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI 识别失败，仍可手动摘录关键词" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
