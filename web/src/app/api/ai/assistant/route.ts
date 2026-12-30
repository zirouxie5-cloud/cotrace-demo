import { NextRequest, NextResponse } from "next/server";
import { runContextualAssistant } from "@/lib/ai";
import { getAuthContext } from "@/lib/auth";
import { filterProjectForUser, getDb } from "@/lib/store";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    projectId?: string;
    stage?: "stage1" | "stage2";
    question?: string;
    selectedNodeIds?: string[];
    selectedLabels?: string[];
  };

  if (!body.projectId || !body.question?.trim()) {
    return NextResponse.json({ error: "请输入提问内容" }, { status: 400 });
  }

  const rawProject = getDb().projects.find((p) => p.id === body.projectId);
  if (!rawProject) {
    return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  }

  // PRD 3.2 & 4.4: AI MUST only read permission-filtered project data!
  const project = filterProjectForUser(rawProject, auth.effectiveUser);
  if (!project) {
    return NextResponse.json({ error: "无权访问该项目" }, { status: 403 });
  }

  const stage = auth.effectiveUser.role === "client" ? "stage2" : body.stage || "stage1";
  const activeBrief = project.briefVersions.find(
    (b) => b.id === project.activeBriefVersionId
  );
  const confirmedRules = project.designRules.filter((r) => r.status === "confirmed");

  const contextLines = [
    `项目：${project.name}（状态：${project.status}）`,
    `当前角色：${auth.effectiveUser.name}（${auth.effectiveUser.role}）`,
    `有效 Brief（${activeBrief?.label || "无"}）：${activeBrief?.items.map((i) => `${i.title}[${i.constraintType}/${i.confirmed ? "已确认" : "待确认"}]: ${i.content}`).join(" | ") || "暂无"}`,
    `已确认项目规则：${confirmedRules.map((r) => r.ruleContent).join(" | ") || "暂无"}`,
  ];

  if (stage === "stage2" && project.activeReviewSessionId) {
    const rev = project.reviewSessions.find((r) => r.id === project.activeReviewSessionId);
    if (rev) {
      contextLines.push(`当前评审轮次：${rev.name}（状态：${rev.status}）`);
    }
  }

  try {
    const reply = await runContextualAssistant({
      question: body.question.trim(),
      stage,
      contextSummary: contextLines.join("\n"),
      selectedLabels: body.selectedLabels || [],
    });
    return NextResponse.json({ ok: true, reply });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI 助手响应失败" },
      { status: 500 }
    );
  }
}
