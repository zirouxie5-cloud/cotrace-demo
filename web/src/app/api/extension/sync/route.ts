import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { canWriteStage1, emitRealtimeEvent, mutateDb } from "@/lib/store";
import type { KeywordCard, KeywordCategory, MaterialCard } from "@/lib/types";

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
    return NextResponse.json({ error: "未授权" }, { status: 401, headers: CORS_HEADERS });
  }

  const body = (await req.json().catch(() => ({}))) as {
    projectId?: string;
    groupId?: string;
    sourceUrl?: string;
    sourceTitle?: string;
    selectedText?: string;
    idempotencyKey?: string;
    keywords?: {
      text: string;
      category: KeywordCategory;
      reason?: string;
      relatedBriefItemIds?: string[];
    }[];
  };

  if (!body.projectId || !body.selectedText?.trim()) {
    return NextResponse.json(
      { error: "缺少目标项目或原文片段" },
      { status: 400, headers: CORS_HEADERS }
    );
  }
  if (!Array.isArray(body.keywords) || body.keywords.length === 0) {
    return NextResponse.json(
      { error: "请至少勾选或手动添加 1 个关键词后再同步至画布" },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  try {
    const result = mutateDb((db) => {
      const project = db.projects.find((p) => p.id === body.projectId);
      if (!project) throw new Error("NOT_FOUND:目标项目不存在");
      if (project.status !== "in_progress" || !canWriteStage1(project, auth.effectiveUser)) {
        throw new Error("FORBIDDEN:无权向该项目同步资料，或项目非进行中状态");
      }

      const idempKey = body.idempotencyKey?.trim();
      if (idempKey) {
        const existingKw = project.keywords.filter((k) => k.idempotencyKey === idempKey);
        if (existingKw.length > 0) {
          return {
            duplicate: true,
            materialId: existingKw[0].materialId,
            keywordIds: existingKw.map((k) => k.id),
            createdCount: 0,
            skippedCount: existingKw.length,
            projectId: project.id,
            projectName: project.name,
          };
        }
      }

      const now = new Date().toISOString();
      const matId = `mat_ext_${Date.now().toString(36)}`;
      const sourceUrl = (body.sourceUrl || "").trim();
      const sourceTitle = (body.sourceTitle || "外部网页采集资料").trim();

      const material: MaterialCard = {
        id: matId,
        projectId: project.id,
        title: `${sourceTitle.slice(0, 32)}（插件采集）`,
        content: body.selectedText!.trim(),
        sourceUrl: sourceUrl || "未提供链接",
        sourceTitle,
        sourceVerified: Boolean(sourceUrl && /^https?:\/\//i.test(sourceUrl)),
        entry: "extension",
        briefVersionId: project.activeBriefVersionId,
        visibility: "internal",
        recognitionStatus: "ready",
        highlights: body.keywords!.map((k, idx) => ({
          id: `hl_ext_${Date.now().toString(36)}_${idx}`,
          text: k.text,
          category: k.category || "concept_keyword",
          reason: k.reason || "经插件采集并人工确认提取",
          relatedBriefItemIds: k.relatedBriefItemIds || [],
          selected: true,
        })),
        createdBy: auth.effectiveUser.id,
        createdAt: now,
      };
      project.materials.push(material);

      const createdKeywords: KeywordCard[] = [];
      let skippedCount = 0;

      for (const kw of body.keywords!) {
        const cleanText = (kw.text || "").trim();
        if (!cleanText) continue;
        // Duplicate check per PRD 6.2.4: same project + same source + same text
        const dup = project.keywords.find(
          (existing) =>
            existing.text.toLowerCase() === cleanText.toLowerCase() &&
            existing.sourceUrl === (sourceUrl || "未提供链接")
        );
        if (dup) {
          skippedCount += 1;
          continue;
        }
        const kwCard: KeywordCard = {
          id: `kw_ext_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          projectId: project.id,
          materialId: matId,
          text: cleanText,
          category: kw.category || "concept_keyword",
          reason: kw.reason || "外部插件选词同步",
          relatedBriefItemIds: kw.relatedBriefItemIds || [],
          sourceQuote: body.selectedText!.trim().slice(0, 140),
          sourceUrl: sourceUrl || "未提供链接",
          sourceTitle,
          briefVersionId: project.activeBriefVersionId,
          visibility: "internal",
          idempotencyKey: idempKey,
          createdBy: auth.effectiveUser.id,
          createdAt: now,
        };
        project.keywords.push(kwCard);
        createdKeywords.push(kwCard);
      }

      // Place material + keyword cards into active Stage 1 canvas
      const stage1Canvas = project.canvasVersions.find(
        (cv) => cv.id === project.activeStage1CanvasId
      );
      if (stage1Canvas && stage1Canvas.status === "draft") {
        const targetGroupId = body.groupId || stage1Canvas.groups[0]?.id;
        const baseY = 510 + (project.materials.length % 4) * 45;
        const matNodeId = `n_${matId}`;
        stage1Canvas.nodes.push({
          id: matNodeId,
          cardType: "material",
          entityId: matId,
          x: 60,
          y: baseY,
          w: 310,
          groupId: targetGroupId,
        });

        createdKeywords.forEach((kw, idx) => {
          const kwNodeId = `n_${kw.id}`;
          stage1Canvas.nodes.push({
            id: kwNodeId,
            cardType: "keyword",
            entityId: kw.id,
            x: 400 + (idx % 3) * 165,
            y: baseY + Math.floor(idx / 3) * 86,
            w: 152,
            groupId: targetGroupId,
          });
          stage1Canvas.edges.push({
            id: `e_${matId}_${kw.id}`,
            sourceNodeId: matNodeId,
            targetNodeId: kwNodeId,
            relationLabel: "插件同步",
          });
        });
        stage1Canvas.updatedAt = now;
      }

      project.version += 1;
      project.updatedAt = now;

      return {
        duplicate: false,
        materialId: matId,
        keywordIds: createdKeywords.map((k) => k.id),
        createdCount: createdKeywords.length,
        skippedCount,
        projectId: project.id,
        projectName: project.name,
        version: project.version,
      };
    });

    emitRealtimeEvent({
      type: "project_updated",
      projectId: result.projectId,
      version: result.version,
      actorName: auth.effectiveUser.name,
      summary: `浏览器插件同步了 ${result.createdCount} 张关键词卡`,
    });

    return NextResponse.json({ ok: true, ...result }, { headers: CORS_HEADERS });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "同步失败";
    if (msg.startsWith("NOT_FOUND:")) {
      return NextResponse.json({ error: msg.slice(10) }, { status: 404, headers: CORS_HEADERS });
    }
    if (msg.startsWith("FORBIDDEN:")) {
      return NextResponse.json({ error: msg.slice(10) }, { status: 403, headers: CORS_HEADERS });
    }
    return NextResponse.json({ error: msg }, { status: 500, headers: CORS_HEADERS });
  }
}
