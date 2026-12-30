import { NextRequest, NextResponse } from "next/server";
import {
  analyzeMaterialText,
  analyzeReferenceStyle,
  draftConceptFromKeywords,
  extractBriefDraft,
  generateOptionScores,
  summarizeDiscussion,
} from "@/lib/ai";
import { getAuthContext } from "@/lib/auth";
import { computeScoresAndRankings, validateRuleWeights } from "@/lib/scoring";
import { autoResolveCoveredGaps, getBlockingGapTitlesForBrief } from "@/lib/gapUtils";
import {
  SHUANGXI_BRIEF,
  SHUANGXI_MATERIALS,
  isShuangxiWalkthroughProject,
} from "@/lib/shuangxiCase";
import {
  canCommentStage2,
  canConfirmDecisions,
  canWriteStage1,
  emitRealtimeEvent,
  filterProjectForUser,
  getDb,
  mutateDb,
} from "@/lib/store";
import type {
  BriefGap,
  BriefItem,
  CanvasEdge,
  CanvasGroup,
  CanvasNode,
  CommentItem,
  ConceptCard,
  CreativeTaskCard,
  DesignOption,
  ElementCard,
  HardConstraintRule,
  InternalReview,
  KeywordCard,
  KeywordCategory,
  LocalStyleTag,
  MaterialCard,
  OptionVersion,
  Project,
  ProjectDesignRule,
  ReferenceCard,
  ReviewConclusion,
  ReviewSession,
  RevisionTask,
  Role,
  RuleCriterion,
  RuleVersion,
  Stage2Submission,
  StageId,
  StyleTag,
  VerifyIssue,
  Visibility,
  VisualDirectionCard,
} from "@/lib/types";

export const maxDuration = 60;

function uid(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function getActiveCanvas(project: Project, stage: StageId) {
  const activeId = stage === "stage1" ? project.activeStage1CanvasId : project.activeStage2CanvasId;
  return project.canvasVersions.find((cv) => cv.id === activeId);
}

function addNodeToActiveCanvas(
  project: Project,
  stage: StageId,
  node: CanvasNode,
  edge?: CanvasEdge
) {
  const cv = getActiveCanvas(project, stage);
  if (!cv || cv.status !== "draft") return;
  if (!cv.nodes.some((n) => n.entityId === node.entityId && n.cardType === node.cardType)) {
    cv.nodes.push(node);
  }
  if (edge) {
    cv.edges.push(edge);
  }
  cv.updatedAt = new Date().toISOString();
}

function syncBriefGapsAndOpenRules(project: Project, targetBriefId?: string) {
  const brief = project.briefVersions.find(
    (b) => b.id === (targetBriefId || project.activeBriefVersionId)
  );
  if (!brief) return { newlyResolvedCount: 0, remainingBlocking: 0 };
  const { gaps, newlyResolvedCount } = autoResolveCoveredGaps(brief, project.materials);
  brief.gaps = gaps;
  const blockingTitles = getBlockingGapTitlesForBrief(brief);
  for (const rev of project.reviewSessions) {
    if (rev.status === "closed") continue;
    const rule = project.ruleVersions.find((r) => r.id === rev.ruleVersionId);
    if (rule) {
      rule.briefVersionId = brief.id;
      rule.infoGaps = blockingTitles;
    }
  }
  return { newlyResolvedCount, remainingBlocking: blockingTitles.length };
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  const { id: projectId } = await context.params;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body = (await req.json().catch(() => ({}))) as { type?: string; payload?: any; expectedVersion?: number };
  const actionType = body.type;
  const payload = body.payload || {};

  if (!actionType) {
    return NextResponse.json({ error: "缺少操作类型" }, { status: 400 });
  }

  const db = getDb();
  const initialProject = db.projects.find((p) => p.id === projectId);
  if (!initialProject) {
    return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  }

  const user = auth.effectiveUser;
  const now = new Date().toISOString();

  // Pre-compute async AI calls outside synchronous mutateDb
  let aiExtra: Record<string, unknown> = {};
  try {
    if (actionType === "extract_brief") {
      if (!canWriteStage1(initialProject, user)) {
        return NextResponse.json({ error: "无权编辑 Brief" }, { status: 403 });
      }
      const rawText = String(payload.rawText || "").trim();
      if (!rawText) {
        return NextResponse.json({ error: "请输入客户需求原文" }, { status: 400 });
      }
      aiExtra = await extractBriefDraft(rawText);
    } else if (actionType === "analyze_material") {
      if (!canWriteStage1(initialProject, user)) {
        return NextResponse.json({ error: "无权执行资料识别" }, { status: 403 });
      }
      const mat = initialProject.materials.find((m) => m.id === payload.materialId);
      const text = String(payload.selectedText || mat?.content || "").trim();
      if (!text) {
        return NextResponse.json({ error: "缺少待识别文本" }, { status: 400 });
      }
      const activeBrief = initialProject.briefVersions.find(
        (b) => b.id === initialProject.activeBriefVersionId
      );
      aiExtra = await analyzeMaterialText(text, activeBrief);
    } else if (actionType === "draft_concept_from_keywords") {
      if (!canWriteStage1(initialProject, user)) {
        return NextResponse.json({ error: "无权生成概念草稿" }, { status: 403 });
      }
      const kwIds: string[] = Array.isArray(payload.keywordIds) ? payload.keywordIds : [];
      const selectedKws = initialProject.keywords.filter((k) => kwIds.includes(k.id));
      const activeBrief = initialProject.briefVersions.find(
        (b) => b.id === initialProject.activeBriefVersionId
      );
      const draft = await draftConceptFromKeywords({
        keywords: selectedKws,
        brief: activeBrief,
        projectName: initialProject.name,
      });
      return NextResponse.json({ ok: true, draft, isMockResult: draft.isMockResult });
    } else if (actionType === "add_reference" || actionType === "retry_reference_recognition") {
      if (!canWriteStage1(initialProject, user)) {
        return NextResponse.json({ error: "无权添加或识别参考图" }, { status: 403 });
      }
      const existingRef = initialProject.references.find((r) => r.id === payload.referenceId);
      const title =
        String(payload.title || "").trim() || existingRef?.title || "视觉参考图";
      const imageUrl = String(payload.imageUrl || "").trim() || existingRef?.imageUrl;
      if (payload.autoRecognize !== false) {
        try {
          aiExtra = { styleResult: await analyzeReferenceStyle(title, imageUrl) };
        } catch (e) {
          aiExtra = { styleError: e instanceof Error ? e.message : "自动识别失败" };
        }
      }
    } else if (actionType === "confirm_rule_and_score" || actionType === "rescore_session") {
      if (!canConfirmDecisions(initialProject, user) && !canWriteStage1(initialProject, user)) {
        return NextResponse.json({ error: "无权发起智能评分" }, { status: 403 });
      }
      const rev = initialProject.reviewSessions.find((r) => r.id === payload.reviewSessionId);
      if (!rev) {
        return NextResponse.json({ error: "评审轮次不存在" }, { status: 404 });
      }
      const criteria: RuleCriterion[] = payload.criteria;
      const hardConstraints: HardConstraintRule[] = payload.hardConstraints || [];
      if (actionType === "confirm_rule_and_score") {
        if (!canConfirmDecisions(initialProject, user)) {
          return NextResponse.json(
            { error: "仅项目负责人可确认锁定评分规则并开始正式评分" },
            { status: 403 }
          );
        }
        const validation = validateRuleWeights({ criteria });
        if (!validation.valid) {
          return NextResponse.json({ error: validation.error }, { status: 400 });
        }
      }
      const existingRule = initialProject.ruleVersions.find((r) => r.id === rev.ruleVersionId);
      const effectiveRule: RuleVersion =
        criteria && criteria.length > 0
          ? {
              id: existingRule?.id || uid("rule"),
              projectId,
              code: existingRule?.code || `S${initialProject.ruleVersions.length + 1}`,
              versionNumber: existingRule?.versionNumber || initialProject.ruleVersions.length + 1,
              briefVersionId: initialProject.activeBriefVersionId,
              criteria,
              hardConstraints,
              infoGaps: payload.infoGaps || existingRule?.infoGaps || [],
              createdBy: user.id,
              createdAt: now,
            }
          : existingRule!;
      const activeSnaps = rev.optionSnapshots.filter((o) => !o.withdrawn);
      const scoringOutput = await generateOptionScores(initialProject, effectiveRule, activeSnaps);
      aiExtra = { scoringOutput };
    } else if (actionType === "run_consensus_summary") {
      if (!canCommentStage2(initialProject, user)) {
        return NextResponse.json({ error: "无权操作" }, { status: 403 });
      }
      const revId = payload.reviewSessionId || initialProject.activeReviewSessionId;
      const comments = initialProject.comments.filter(
        (c) => c.reviewSessionId === revId && (user.role !== "client" || c.visibility === "shared")
      );
      const existing = initialProject.consensusItems.filter((c) => c.reviewSessionId === revId);
      aiExtra = await summarizeDiscussion(projectId, revId, comments, existing);
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI 处理异常，请重试或手动处理" },
      { status: 500 }
    );
  }

  // Synchronous transactional state mutation
  try {
    let eventSummary = "";
    const resultData: Record<string, unknown> = {};

    const updatedProject = mutateDb((state) => {
      const project = state.projects.find((p) => p.id === projectId);
      if (!project) throw new Error("NOT_FOUND:项目不存在");

      // Optimistic concurrency check for critical mutations (PRD 10.4)
      if (
        typeof body.expectedVersion === "number" &&
        ["save_brief_version", "confirm_rule_and_score", "confirm_conclusion_and_close"].includes(
          actionType
        ) &&
        body.expectedVersion !== project.version
      ) {
        throw new Error("CONFLICT:数据已被其他协作者更新，请刷新后确认再提交");
      }

      switch (actionType) {
        // ==================== CANVAS OPERATIONS ====================
        case "update_canvas": {
          const stage: StageId = payload.stage || "stage1";
          if (stage === "stage1" && !canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权编辑阶段一画布");
          }
          if (stage === "stage2" && user.role === "client") {
            throw new Error("FORBIDDEN:客户角色不可直接修改画布布局");
          }
          const cv = project.canvasVersions.find((c) => c.id === payload.canvasVersionId);
          if (!cv) throw new Error("NOT_FOUND:画布版本不存在");
          if (cv.status === "frozen") {
            throw new Error("BAD_REQUEST:历史画布版本已冻结只读，请基于历史创建新草稿");
          }
          if (Array.isArray(payload.nodes)) cv.nodes = payload.nodes as CanvasNode[];
          if (Array.isArray(payload.edges)) cv.edges = payload.edges as CanvasEdge[];
          if (Array.isArray(payload.groups)) cv.groups = payload.groups as CanvasGroup[];
          cv.updatedAt = now;
          eventSummary = `更新了${stage === "stage1" ? "阶段一" : "阶段二"}画布布局`;
          break;
        }

        case "create_canvas_version": {
          const stage: StageId = payload.stage || "stage1";
          if (user.role === "client") {
            throw new Error("FORBIDDEN:客户角色不可创建画布版本");
          }
          const sourceCv = project.canvasVersions.find(
            (c) =>
              c.id ===
              (payload.fromCanvasId ||
                (stage === "stage1" ? project.activeStage1CanvasId : project.activeStage2CanvasId))
          );
          if (!sourceCv) throw new Error("NOT_FOUND:源画布版本不存在");
          // Freeze previous active draft if requested
          if (payload.freezePrevious && sourceCv.status === "draft") {
            sourceCv.status = "frozen";
          }
          const sameStageCount = project.canvasVersions.filter((c) => c.stage === stage).length;
          const newCvId = uid(`cv_${stage}`);
          const newCv = {
            id: newCvId,
            projectId,
            stage,
            versionNumber: sameStageCount + 1,
            name:
              String(payload.name || "").trim() ||
              `${stage === "stage1" ? "阶段一" : "阶段二"}画布 V${sameStageCount + 1}`,
            status: "draft" as const,
            parentId: sourceCv.id,
            nodes: structuredClone(sourceCv.nodes),
            edges: structuredClone(sourceCv.edges),
            groups: structuredClone(sourceCv.groups),
            createdBy: user.id,
            createdAt: now,
            updatedAt: now,
          };
          project.canvasVersions.push(newCv);
          if (stage === "stage1") project.activeStage1CanvasId = newCvId;
          else project.activeStage2CanvasId = newCvId;
          eventSummary = `新建了画布版本「${newCv.name}」`;
          break;
        }

        case "switch_canvas_version": {
          const cv = project.canvasVersions.find((c) => c.id === payload.canvasVersionId);
          if (!cv) throw new Error("NOT_FOUND:画布版本不存在");
          if (cv.stage === "stage1" && user.role === "client") {
            throw new Error("FORBIDDEN:客户无权查看阶段一内部画布");
          }
          if (cv.stage === "stage1") project.activeStage1CanvasId = cv.id;
          else project.activeStage2CanvasId = cv.id;
          eventSummary = `切换查看画布「${cv.name}」`;
          break;
        }

        // ==================== BRIEF (PRD 6.1) ====================
        case "extract_brief": {
          const active = project.briefVersions.find((b) => b.id === project.activeBriefVersionId);
          const nextNum = project.briefVersions.length + 1;
          const draftId = uid("brief");
          const extractedItems = (aiExtra.items as BriefItem[]) || [];
          const extractedGaps = (aiExtra.gaps as BriefGap[]) || [];
          const sf = (aiExtra.suggestedFields as Record<string, string>) || {};
          const incomingAttachments = Array.isArray(payload.sourceAttachments)
            ? payload.sourceAttachments
            : active?.sourceAttachments || [];

          const baseSpec = active?.visualSpec
            ? structuredClone(active.visualSpec)
            : {
                whiteModelImageUrl: "/demo/brief-white-model.svg",
                whiteModelCaption: "盒型白模",
                noticeTitle: "注意事项",
                noticeSummary: "",
                noticeImageUrl: "/demo/brief-notice-guide.svg",
                designElementsTitle: "品牌设计元素 / Design elements",
                designElementsImageUrl: "/demo/brief-design-elements.svg",
                fields: {
                  category: "",
                  audience: "",
                  priceBand: "",
                  competitorBenchmark: "",
                  mandatoryElements: "",
                  dimensions: "",
                },
              };

          // Merge AI extracted standard fields onto visual Brief card (keep existing if AI left empty)
          baseSpec.fields = {
            category: sf.category || baseSpec.fields.category,
            audience: sf.audience || baseSpec.fields.audience,
            priceBand: sf.priceBand || baseSpec.fields.priceBand,
            competitorBenchmark: sf.competitorBenchmark || baseSpec.fields.competitorBenchmark,
            mandatoryElements: sf.mandatoryElements || baseSpec.fields.mandatoryElements,
            dimensions: sf.dimensions || baseSpec.fields.dimensions,
          };
          if (sf.noticeSummary) {
            baseSpec.noticeSummary = sf.noticeSummary;
          }
          // Apply any uploaded customer image roles directly onto visual Brief card
          for (const att of incomingAttachments) {
            if (att.role === "white_model" && att.url) baseSpec.whiteModelImageUrl = att.url;
            if (att.role === "design_elements" && att.url) baseSpec.designElementsImageUrl = att.url;
            if (att.role === "notice" && att.url) baseSpec.noticeImageUrl = att.url;
          }

          const newBrief = {
            id: draftId,
            projectId,
            versionNumber: nextNum,
            label: `Brief V${nextNum}（AI 整理草稿 · 待人工确认）`,
            status: "ai_draft" as const,
            rawSourceText: String(payload.rawText || ""),
            sourceAttachments: incomingAttachments,
            visualSpec: baseSpec,
            items: extractedItems,
            gaps: extractedGaps,
            createdBy: user.id,
            createdAt: now,
          };
          project.briefVersions.push(newBrief);
          project.activeBriefVersionId = draftId;
          syncBriefGapsAndOpenRules(project, draftId);
          const s1 = getActiveCanvas(project, "stage1");
          if (s1) {
            const bNode = s1.nodes.find((n) => n.cardType === "brief");
            if (bNode) bNode.entityId = draftId;
          }
          const s2BriefCanvas = getActiveCanvas(project, "stage2");
          if (s2BriefCanvas) {
            const bNode2 = s2BriefCanvas.nodes.find((n) => n.cardType === "brief");
            if (bNode2) bNode2.entityId = draftId;
          }
          if (active && active.status === "confirmed") {
            project.concepts.forEach((c) => {
              if (c.briefVersionId === active.id) c.isStale = true;
            });
          }
          resultData.briefId = draftId;
          resultData.isMockResult = aiExtra.isMockResult;
          eventSummary = `AI 已识别归纳客户需求并生成 ${newBrief.label}`;
          break;
        }

        case "save_brief_version": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权编辑或确认 Brief");
          }
          const current = project.briefVersions.find(
            (b) => b.id === (payload.briefVersionId || project.activeBriefVersionId)
          );
          if (!current) throw new Error("NOT_FOUND:Brief 不存在");

          const incomingItems: BriefItem[] = payload.items || current.items;
          const incomingGaps: BriefGap[] = payload.gaps || current.gaps;
          const createNewVersion =
            Boolean(payload.createNewVersion) || current.status === "confirmed";

          const confirmedCount = incomingItems.filter((i) => i.confirmed).length;
          const status =
            confirmedCount === 0
              ? "ai_draft"
              : confirmedCount === incomingItems.length
                ? "confirmed"
                : "partially_confirmed";

          if (createNewVersion) {
            // PRD 6.1 & T02: Modifying a confirmed Brief creates a new version, never overwrites old!
            const nextNum = project.briefVersions.length + 1;
            const newId = uid("brief");
            const newBv = {
              id: newId,
              projectId,
              versionNumber: nextNum,
              label: `Brief V${nextNum}（${status === "confirmed" ? "已确认" : "部分确认"}）`,
              status: status as "ai_draft" | "partially_confirmed" | "confirmed",
              rawSourceText: payload.rawSourceText ?? current.rawSourceText,
              sourceAttachments: payload.sourceAttachments ?? current.sourceAttachments,
              visualSpec: payload.visualSpec ?? current.visualSpec,
              items: incomingItems.map((it) => ({
                ...it,
                confirmedBy: it.confirmed ? it.confirmedBy || user.id : undefined,
                confirmedAt: it.confirmed ? it.confirmedAt || now : undefined,
              })),
              gaps: incomingGaps,
              createdBy: user.id,
              createdAt: now,
              confirmedBy: confirmedCount > 0 ? user.id : undefined,
              confirmedAt: confirmedCount > 0 ? now : undefined,
            };
            project.briefVersions.push(newBv);
            project.activeBriefVersionId = newId;

            // Mark downstream objects as needing re-check (PRD 5.1 & 6.1 & T02)
            project.materials.forEach((m) => (m.isStale = true));
            project.keywords.forEach((k) => (k.isStale = true));
            project.concepts.forEach((c) => (c.isStale = true));
            project.visualDirections.forEach((d) => (d.isStale = true));

            const s1 = getActiveCanvas(project, "stage1");
            if (s1) {
              const bNode = s1.nodes.find((n) => n.cardType === "brief");
              if (bNode) bNode.entityId = newId;
            }
            const s2SaveBriefCanvas = getActiveCanvas(project, "stage2");
            if (s2SaveBriefCanvas) {
              const bNode2 = s2SaveBriefCanvas.nodes.find((n) => n.cardType === "brief");
              if (bNode2) bNode2.entityId = newId;
            }
            const gapSync = syncBriefGapsAndOpenRules(project, newId);
            eventSummary = `发布新版 ${newBv.label}${
              gapSync.newlyResolvedCount > 0
                ? `（已自动消除 ${gapSync.newlyResolvedCount} 项待确认提示）`
                : "，下游对象已标记「依据更新/待检查」"
            }`;
          } else {
            if (payload.visualSpec) {
              current.visualSpec = payload.visualSpec;
            }
            if (payload.sourceAttachments) {
              current.sourceAttachments = payload.sourceAttachments;
            }
            if (typeof payload.rawSourceText === "string") {
              current.rawSourceText = payload.rawSourceText;
            }
            current.items = incomingItems.map((it) => ({
              ...it,
              confirmedBy: it.confirmed ? it.confirmedBy || user.id : undefined,
              confirmedAt: it.confirmed ? it.confirmedAt || now : undefined,
            }));
            current.gaps = incomingGaps;
            current.status = status;
            current.label = `Brief V${current.versionNumber}（${
              status === "confirmed"
                ? "已确认"
                : status === "partially_confirmed"
                  ? "部分确认"
                  : "草稿"
            }）`;
            if (confirmedCount > 0) {
              current.confirmedBy = user.id;
              current.confirmedAt = now;
            }
            const gapSync = syncBriefGapsAndOpenRules(project, current.id);
            eventSummary = `更新了 ${current.label}${
              gapSync.newlyResolvedCount > 0
                ? `（已自动消除 ${gapSync.newlyResolvedCount} 项待确认提示）`
                : ""
            }`;
          }
          break;
        }

        case "resolve_brief_gap": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权更新待补充资料状态");
          }
          const brief = project.briefVersions.find(
            (b) => b.id === (payload.briefVersionId || project.activeBriefVersionId)
          );
          if (!brief) throw new Error("NOT_FOUND:Brief 不存在");
          const gap = brief.gaps.find((g) => g.id === payload.gapId);
          if (!gap) throw new Error("NOT_FOUND:待补充项不存在");
          gap.resolved = payload.resolved !== false;
          if (typeof payload.resolutionNote === "string" && payload.resolutionNote.trim()) {
            gap.resolutionNote = payload.resolutionNote.trim();
          } else if (gap.resolved && !gap.resolutionNote) {
            gap.resolutionNote = "已补充资料并确认消除";
          }
          syncBriefGapsAndOpenRules(project, brief.id);
          eventSummary = gap.resolved
            ? `已补充并消除待确认项「${gap.title}」`
            : `重新打开待确认项「${gap.title}」`;
          break;
        }

        case "supplement_shuangxi_demo_data": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:仅设计师或负责人可补齐演示资料");
          }
          if (!isShuangxiWalkthroughProject(project)) {
            throw new Error("BAD_REQUEST:仅双喜·春天演示案例支持一键补齐模拟演示资料");
          }
          const brief = project.briefVersions.find((b) => b.id === project.activeBriefVersionId);
          if (!brief) throw new Error("NOT_FOUND:当前项目暂无 Brief");

          // 1. Non-destructively fill the 5 simulated Brief specs on visualSpec
          const prevSpec = brief.visualSpec || {
            whiteModelImageUrl: SHUANGXI_BRIEF.visualSpec.whiteModelImageUrl,
            whiteModelCaption: SHUANGXI_BRIEF.visualSpec.whiteModelCaption,
            noticeTitle: SHUANGXI_BRIEF.visualSpec.noticeTitle,
            noticeSummary: SHUANGXI_BRIEF.visualSpec.noticeSummary,
            noticeImageUrl: SHUANGXI_BRIEF.visualSpec.noticeImageUrl,
            designElementsTitle: SHUANGXI_BRIEF.visualSpec.designElementsTitle,
            designElementsImageUrl: SHUANGXI_BRIEF.visualSpec.designElementsImageUrl,
            fields: { ...SHUANGXI_BRIEF.suggestedFields },
          };
          brief.visualSpec = {
            ...prevSpec,
            noticeSummary: SHUANGXI_BRIEF.visualSpec.noticeSummary,
            designElementsTitle: SHUANGXI_BRIEF.visualSpec.designElementsTitle,
            fields: {
              category: prevSpec.fields.category || SHUANGXI_BRIEF.suggestedFields.category,
              audience: prevSpec.fields.audience || SHUANGXI_BRIEF.suggestedFields.audience,
              priceBand: SHUANGXI_BRIEF.suggestedFields.priceBand,
              competitorBenchmark:
                prevSpec.fields.competitorBenchmark ||
                SHUANGXI_BRIEF.suggestedFields.competitorBenchmark,
              mandatoryElements: SHUANGXI_BRIEF.suggestedFields.mandatoryElements,
              dimensions: prevSpec.fields.dimensions || SHUANGXI_BRIEF.suggestedFields.dimensions,
            },
          };

          // 2. Append missing simulated Brief items without deleting existing ones
          const existingItemText = brief.items.map((i) => `${i.title} ${i.content}`).join("\n");
          const demoBriefItems: Omit<BriefItem, "id">[] = [
            {
              category: "constraint",
              title: "价格带与材料预算（25元/包 · 单盒上限1.2元·模拟演示数据）",
              content:
                "【模拟演示数据】定位模拟零售价 25 元/包，单盒包装材料与工艺总成本上限 1.2 元，作为本轮市场与生产可行性评估依据。",
              constraintType: "hard",
              sourceText: "模拟零售价 25 元/包；模拟单盒包装成本上限 1.2 元（演示数据）。",
              sourceType: "manual",
              confirmed: true,
              confirmedBy: user.id,
              confirmedAt: now,
              visibility: "shared",
            },
            {
              category: "brand",
              title: "正式字标文件已提供（双喜/囍字/春天Spring·模拟演示数据）",
              content:
                "【模拟演示数据】客户已提供双喜、囍字、春天 Spring 标准字矢量文件，所有方案沿用同一字标与图形关系。",
              constraintType: "hard",
              sourceText: "模拟客户已提供双喜、囍字、春天 Spring 标准字文件。",
              sourceType: "manual",
              confirmed: true,
              confirmedBy: user.id,
              confirmedAt: now,
              visibility: "shared",
            },
            {
              category: "constraint",
              title: "背面及侧面内容清单与排版要求已确认（模拟演示数据）",
              content:
                "【模拟演示数据】客户已确认背面信息清单、条码位及侧面标注排版要求，本轮正面方案可正常进入五维评审。",
              constraintType: "hard",
              sourceText: "模拟客户已确认背面及侧面信息清单与排版要求。",
              sourceType: "manual",
              confirmed: true,
              confirmedBy: user.id,
              confirmedAt: now,
              visibility: "shared",
            },
            {
              category: "constraint",
              title: "印刷标准与工艺要求已提供（模拟演示数据）",
              content:
                "【模拟演示数据】客户已提供专色印刷标准、烫金细线（≥0.25 mm）与纸面压纹工艺要求（仅作演示评审依据，非真实印前或法规认证）。",
              constraintType: "hard",
              sourceText: "模拟客户已提供印刷标准与工艺要求（演示数据）。",
              sourceType: "manual",
              confirmed: true,
              confirmedBy: user.id,
              confirmedAt: now,
              visibility: "shared",
            },
          ];

          for (const item of demoBriefItems) {
            const alreadyCovered =
              (item.title.includes("25元/包") && /25\s*元.*1\.2\s*元/.test(existingItemText)) ||
              (item.title.includes("正式字标") && /标准字矢量文件|标准字文件已提供/.test(existingItemText)) ||
              (item.title.includes("背面及侧面") && /背面.*信息清单.*已确认/.test(existingItemText)) ||
              (item.title.includes("印刷标准") && /印刷标准与工艺要求/.test(existingItemText));
            if (!alreadyCovered) {
              brief.items.push({ ...item, id: uid("bi") });
            }
          }

          // Update rawSourceText note if it still ended with "仍待确认"
          if (!/25\s*元\/包/.test(brief.rawSourceText || "")) {
            brief.rawSourceText = SHUANGXI_BRIEF.rawDemandText;
          }

          const confirmedCountNow = brief.items.filter((i) => i.confirmed).length;
          if (confirmedCountNow > 0) {
            brief.status =
              confirmedCountNow === brief.items.length ? "confirmed" : "partially_confirmed";
            brief.confirmedBy = brief.confirmedBy || user.id;
            brief.confirmedAt = brief.confirmedAt || now;
          }

          // 3. Add clearly labeled simulated Market Research & Production Feasibility materials if absent
          const allMatText = project.materials.map((m) => `${m.title} ${m.content}`).join("\n");
          const grpBriefSupp = getActiveCanvas(project, "stage1")?.groups.find(
            (g) => g.id === "grp_brief"
          );
          const baseX = grpBriefSupp ? grpBriefSupp.x + 670 : 700;
          const baseY = grpBriefSupp ? grpBriefSupp.y + 44 : 108;

          const extraMaterials = [
            {
              needed: !/市场.*调研|客群偏好调研|模拟样本/.test(allMatText),
              preset: SHUANGXI_MATERIALS.part2,
            },
            {
              needed: !/供应商报价|打样反馈|模拟报价/.test(allMatText),
              preset: SHUANGXI_MATERIALS.part3,
            },
          ];

          let addedMaterialsCount = 0;
          for (const em of extraMaterials) {
            if (!em.needed) continue;
            const matId = uid("mat");
            const mat: MaterialCard = {
              id: matId,
              projectId,
              title: em.preset.title,
              content: em.preset.content,
              sourceUrl: em.preset.sourceUrl,
              sourceTitle: em.preset.sourceUrl,
              sourceVerified: false,
              entry: "manual",
              briefVersionId: brief.id,
              visibility: "shared",
              highlights: [],
              recognitionStatus: "idle",
              createdBy: user.id,
              createdAt: now,
            };
            project.materials.push(mat);
            addedMaterialsCount += 1;
            addNodeToActiveCanvas(project, "stage1", {
              id: `n_${matId}`,
              cardType: "material",
              entityId: matId,
              x: baseX,
              y: baseY + ((project.materials.length - 1) % 3) * 145,
              w: 300,
              groupId: "grp_brief",
            });
          }

          // Ensure a clear non-blocking supplementary note exists once all blocking gaps are cleared
          const gapSync = syncBriefGapsAndOpenRules(project, brief.id);
          if (
            !brief.gaps.some(
              (g) => !g.resolved && (g.impact === "supplementary" || /补充参考|不影响本轮/.test(g.title))
            )
          ) {
            brief.gaps.push({
              id: uid("gap"),
              title: "大货量产前实物色差复核与正式法规签样（补充参考，不影响本轮评审）",
              description:
                "当前 7 项前置与调研/打样资料已补齐为【模拟演示数据】，已满足本轮五维评审要求；正式量产前仍需完成真实印厂追色签样与法规复核（非阻塞补充项）。",
              severity: "unconfirmed",
              impact: "supplementary",
              resolved: false,
            });
          }
          syncBriefGapsAndOpenRules(project, brief.id);

          resultData.addedMaterialsCount = addedMaterialsCount;
          resultData.newlyResolvedCount = gapSync.newlyResolvedCount;
          eventSummary = `已补齐双喜·春天模拟演示资料（自动消除 ${gapSync.newlyResolvedCount} 项待确认提示，新增 ${addedMaterialsCount} 份模拟调研/生产资料，未重置现有项目进度）`;
          break;
        }

        // ==================== MATERIALS & KEYWORDS (PRD 6.2.3) ====================
        case "import_material": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权导入调研资料");
          }
          const content = String(payload.content || "").trim();
          if (!content) throw new Error("BAD_REQUEST:资料文本内容不能为空");
          const matId = uid("mat");
          const sourceUrl = String(payload.sourceUrl || "").trim();
          const mat: MaterialCard = {
            id: matId,
            projectId,
            title: String(payload.title || "").trim() || `调研资料 ${project.materials.length + 1}`,
            content,
            sourceUrl: sourceUrl || "手动录入 / 对话摘录",
            sourceTitle: String(payload.sourceTitle || payload.title || "平台资料助手导入").trim(),
            sourceVerified: Boolean(sourceUrl && /^https?:\/\//i.test(sourceUrl)),
            entry: "in_page",
            briefVersionId: project.activeBriefVersionId,
            imageUrl: payload.imageUrl || undefined,
            visibility: payload.visibility === "shared" ? "shared" : "internal",
            highlights: [],
            recognitionStatus: "idle",
            createdBy: user.id,
            createdAt: now,
          };
          project.materials.push(mat);
          const grpBrief = getActiveCanvas(project, "stage1")?.groups.find(
            (g) => g.id === "grp_brief"
          );
          const briefBaseX = grpBrief ? grpBrief.x + 670 : 700;
          const briefBaseY = grpBrief ? grpBrief.y + 44 : 108;
          addNodeToActiveCanvas(project, "stage1", {
            id: `n_${matId}`,
            cardType: "material",
            entityId: matId,
            x: briefBaseX,
            y: briefBaseY + ((project.materials.length - 1) % 3) * 145,
            w: 300,
            groupId: "grp_brief",
          });
          const matGapSync = syncBriefGapsAndOpenRules(project);
          resultData.materialId = matId;
          resultData.newlyResolvedCount = matGapSync.newlyResolvedCount;
          eventSummary = `导入了调研资料「${mat.title}」${
            matGapSync.newlyResolvedCount > 0
              ? `（自动消除 ${matGapSync.newlyResolvedCount} 项待确认提示）`
              : ""
          }`;
          break;
        }

        case "analyze_material": {
          const mat = project.materials.find((m) => m.id === payload.materialId);
          if (!mat) throw new Error("NOT_FOUND:资料卡不存在");
          mat.highlights = (aiExtra.highlights as MaterialCard["highlights"]) || [];
          mat.recognitionStatus = "ready";
          mat.isStale = false;
          resultData.isMockResult = aiExtra.isMockResult;
          eventSummary = `完成了「${mat.title}」关键词识别`;
          break;
        }

        case "sync_keywords_from_material": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权生成关键词卡");
          }
          const mat = project.materials.find((m) => m.id === payload.materialId);
          if (!mat) throw new Error("NOT_FOUND:资料卡不存在");
          const items: {
            text: string;
            category: KeywordCategory;
            reason?: string;
            relatedBriefItemIds?: string[];
          }[] = payload.keywords || [];
          if (items.length === 0) throw new Error("BAD_REQUEST:请至少选择 1 个关键词");

          const s1 = getActiveCanvas(project, "stage1");
          const matNode = s1?.nodes.find((n) => n.cardType === "material" && n.entityId === mat.id);
          const createdIds: string[] = [];

          items.forEach((item, idx) => {
            const clean = (item.text || "").trim();
            if (!clean) return;
            const kwId = uid("kw");
            const kw: KeywordCard = {
              id: kwId,
              projectId,
              materialId: mat.id,
              text: clean,
              category: item.category || "concept_keyword",
              reason: item.reason || "页面资料识别助手选词生成",
              relatedBriefItemIds: item.relatedBriefItemIds || [],
              sourceQuote: mat.content.slice(0, 120),
              sourceUrl: mat.sourceUrl,
              sourceTitle: mat.sourceTitle,
              briefVersionId: project.activeBriefVersionId,
              visibility: mat.visibility,
              createdBy: user.id,
              createdAt: now,
            };
            project.keywords.push(kw);
            createdIds.push(kwId);
            addNodeToActiveCanvas(
              project,
              "stage1",
              {
                id: `n_${kwId}`,
                cardType: "keyword",
                entityId: kwId,
                x: (matNode?.x ?? 60) + (idx % 2) * 162,
                y: (matNode?.y ?? 420) + 170 + Math.floor(idx / 2) * 82,
                w: 152,
                groupId: matNode?.groupId || "grp_brief",
              },
              matNode
                ? {
                    id: uid("e"),
                    sourceNodeId: matNode.id,
                    targetNodeId: `n_${kwId}`,
                    relationLabel: "选词提取",
                  }
                : undefined
            );
          });
          resultData.keywordIds = createdIds;
          eventSummary = `从资料提取生成了 ${createdIds.length} 张关键词卡`;
          break;
        }

        case "create_keyword_manual": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权创建关键词卡");
          }
          const text = String(payload.text || "").trim();
          if (!text) throw new Error("BAD_REQUEST:关键词内容不能为空");
          const kwId = uid("kw");
          const kw: KeywordCard = {
            id: kwId,
            projectId,
            materialId: payload.materialId,
            text,
            category: payload.category || "concept_keyword",
            reason: String(payload.reason || "设计师人工摘录"),
            relatedBriefItemIds: payload.relatedBriefItemIds || [],
            sourceQuote: String(payload.sourceQuote || text),
            sourceUrl: String(payload.sourceUrl || "手动录入 / AI助手提取"),
            sourceTitle: String(payload.sourceTitle || "手动创建"),
            briefVersionId: project.activeBriefVersionId,
            visibility: "internal",
            createdBy: user.id,
            createdAt: now,
          };
          project.keywords.push(kw);
          addNodeToActiveCanvas(project, "stage1", {
            id: `n_${kwId}`,
            cardType: "keyword",
            entityId: kwId,
            x: 80 + (project.keywords.length % 4) * 162,
            y: 440 + Math.floor(project.keywords.length / 4) * 76,
            w: 152,
            groupId: "grp_brief",
          });
          resultData.keywordId = kwId;
          eventSummary = `新增关键词卡「${text}」`;
          break;
        }

        // ==================== CONCEPTS & INTERNAL REVIEW (PRD 6.3) ====================
        case "create_concept": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权创建概念卡");
          }
          const title = String(payload.title || "").trim();
          if (!title) throw new Error("BAD_REQUEST:请输入概念主题");
          const conId = uid("con");
          const sourceKeywordIds: string[] = payload.sourceKeywordIds || [];
          const concept: ConceptCard = {
            id: conId,
            projectId,
            title,
            interpretation: String(payload.interpretation || "").trim(),
            designGoals: Array.isArray(payload.designGoals)
              ? payload.designGoals
              : String(payload.designGoals || "")
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean),
            sourceKeywordIds,
            sourceMaterialIds: payload.sourceMaterialIds || [],
            briefVersionId: project.activeBriefVersionId,
            status: "draft",
            visibility: "internal",
            createdBy: user.id,
            createdAt: now,
            updatedAt: now,
          };
          project.concepts.push(concept);
          const s1 = getActiveCanvas(project, "stage1");
          const firstKwNode = s1?.nodes.find(
            (n) => n.cardType === "keyword" && sourceKeywordIds.includes(n.entityId)
          );
          const grpConcept = s1?.groups.find((g) => g.id === "grp_concept");
          const conBaseX = grpConcept ? grpConcept.x + 24 : 1078;
          const conBaseY = grpConcept ? grpConcept.y + 48 : 112;
          addNodeToActiveCanvas(
            project,
            "stage1",
            {
              id: `n_${conId}`,
              cardType: "concept",
              entityId: conId,
              x: conBaseX,
              y: conBaseY + (project.concepts.length - 1) * 180,
              w: 312,
              groupId: "grp_concept",
            },
            firstKwNode
              ? {
                  id: uid("e"),
                  sourceNodeId: firstKwNode.id,
                  targetNodeId: `n_${conId}`,
                  relationLabel: "组合概念",
                }
              : undefined
          );
          resultData.conceptId = conId;
          eventSummary = `组合创建了概念卡「${title}」`;
          break;
        }

        case "start_internal_review": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权发起内部概念评审");
          }
          const conceptIds: string[] = payload.conceptIds || [];
          if (conceptIds.length === 0) throw new Error("BAD_REQUEST:请至少选择一个概念卡");
          const targetConcepts = project.concepts.filter((c) => conceptIds.includes(c.id));
          targetConcepts.forEach((c) => {
            c.status = "pending_review";
            c.updatedAt = now;
          });
          const irId = uid("ir");
          const ir: InternalReview = {
            id: irId,
            projectId,
            code: `IR${project.internalReviews.length + 1}`,
            purpose: String(payload.purpose || "内部概念方向评审"),
            conceptIds,
            reviewerIds: ["u_lead", "u_designer", "u_marketer"],
            status: "open",
            snapshotConcepts: targetConcepts.map((c) => ({
              conceptId: c.id,
              title: c.title,
              interpretation: c.interpretation,
              briefVersionId: c.briefVersionId,
            })),
            createdBy: user.id,
            createdAt: now,
          };
          project.internalReviews.push(ir);
          resultData.internalReviewId = irId;
          eventSummary = `发起了内部概念评审 ${ir.code}`;
          break;
        }

        case "decide_internal_review": {
          if (!canConfirmDecisions(project, user)) {
            throw new Error("FORBIDDEN:仅项目负责人可确认内部概念评审结论");
          }
          const ir = project.internalReviews.find((r) => r.id === payload.internalReviewId);
          if (!ir) throw new Error("NOT_FOUND:内部评审不存在");
          const outcome = payload.outcome as "approved" | "needs_revision" | "deferred";
          const selectedConceptIds: string[] = payload.selectedConceptIds || ir.conceptIds;
          ir.decision = {
            outcome,
            selectedConceptIds,
            reason: String(payload.reason || "").trim() || "负责人已确认概念方向",
            mustKeep: payload.mustKeep || [],
            toVerify: payload.toVerify || [],
            decidedBy: user.id,
            decidedAt: now,
          };
          ir.status = "closed";
          project.concepts.forEach((c) => {
            if (ir.conceptIds.includes(c.id)) {
              if (outcome === "approved" && selectedConceptIds.includes(c.id)) {
                c.status = "approved";
              } else if (outcome === "needs_revision") {
                c.status = "needs_revision";
              } else {
                c.status = "deferred";
              }
              c.reviewNote = ir.decision?.reason;
              c.isStale = false;
              c.updatedAt = now;
            }
          });
          eventSummary = `确认了内部评审 ${ir.code} 结论（${outcome}），仍停留在阶段一继续视觉探索`;
          break;
        }

        // ==================== REFERENCE & STYLE RECOGNITION (PRD 6.4) ====================
        case "add_reference": {
          const refId = uid("ref");
          const styleResult = aiExtra.styleResult as
            | {
                overallStyles: StyleTag[];
                palette: string[];
                localTags: LocalStyleTag[];
                uncertainties: string[];
                isMockResult: boolean;
              }
            | undefined;
          const styleError = aiExtra.styleError as string | undefined;

          const refCard: ReferenceCard = {
            id: refId,
            projectId,
            title: String(payload.title || "").trim() || `参考图 ${project.references.length + 1}`,
            imageUrl: String(payload.imageUrl || "/demo/ref-celadon.svg"),
            sourceNote: String(payload.sourceNote || "画布上传导入"),
            recognitionStatus:
              payload.autoRecognize === false
                ? "idle"
                : styleError
                  ? "failed"
                  : "ready",
            overallStyles: styleResult?.overallStyles || [],
            palette: styleResult?.palette || ["#8EA89A", "#F4F1E8", "#2B3C34"],
            localTags: styleResult?.localTags || [],
            uncertainties: styleResult?.uncertainties || (styleError ? [styleError] : []),
            isMockResult: styleResult?.isMockResult,
            createdBy: user.id,
            createdAt: now,
          };
          project.references.push(refCard);
          const grpVisual = getActiveCanvas(project, "stage1")?.groups.find(
            (g) => g.id === "grp_visual"
          );
          const visBaseX = grpVisual ? grpVisual.x + 24 : 1472;
          const visBaseY = grpVisual ? grpVisual.y + 48 : 112;
          addNodeToActiveCanvas(project, "stage1", {
            id: `n_${refId}`,
            cardType: "reference",
            entityId: refId,
            x: visBaseX + ((project.references.length - 1) % 2) * 344,
            y: visBaseY + Math.floor((project.references.length - 1) / 2) * 310,
            w: 324,
            groupId: "grp_visual",
          });
          resultData.referenceId = refId;
          eventSummary = `导入参考图「${refCard.title}」并完成轻量风格识别`;
          break;
        }

        case "retry_reference_recognition": {
          const ref = project.references.find((r) => r.id === payload.referenceId);
          if (!ref) throw new Error("NOT_FOUND:参考图不存在");
          const styleResult = aiExtra.styleResult as
            | {
                overallStyles: StyleTag[];
                palette: string[];
                localTags: LocalStyleTag[];
                uncertainties: string[];
                isMockResult: boolean;
              }
            | undefined;
          if (styleResult) {
            ref.overallStyles = styleResult.overallStyles;
            ref.palette = styleResult.palette;
            ref.localTags = styleResult.localTags;
            ref.uncertainties = styleResult.uncertainties;
            ref.recognitionStatus = "ready";
            ref.isMockResult = styleResult.isMockResult;
          } else {
            ref.recognitionStatus = "failed";
          }
          eventSummary = `重新识别了参考图「${ref.title}」`;
          break;
        }

        case "update_reference_tags": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权编辑参考图标签");
          }
          const ref = project.references.find((r) => r.id === payload.referenceId);
          if (!ref) throw new Error("NOT_FOUND:参考图不存在");
          if (Array.isArray(payload.overallStyles)) ref.overallStyles = payload.overallStyles;
          if (Array.isArray(payload.localTags)) ref.localTags = payload.localTags;
          eventSummary = `更新了参考图「${ref.title}」的视觉标签`;
          break;
        }

        case "collect_element": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权收藏元素卡");
          }
          const ref = project.references.find((r) => r.id === payload.referenceId);
          const elId = uid("el");
          const el: ElementCard = {
            id: elId,
            projectId,
            referenceId: ref?.id || "",
            label: String(payload.label || "视觉元素").trim(),
            category: payload.category || "graphic",
            explanation: String(payload.explanation || "").trim(),
            imageUrl: ref?.imageUrl || payload.imageUrl || "/demo/ref-celadon.svg",
            region: payload.region,
            createdBy: user.id,
            createdAt: now,
          };
          project.elements.push(el);
          const s1 = getActiveCanvas(project, "stage1");
          const refNode = s1?.nodes.find((n) => n.cardType === "reference" && n.entityId === ref?.id);
          const grpVisualEl = s1?.groups.find((g) => g.id === "grp_visual");
          const elBaseX = grpVisualEl ? grpVisualEl.x + 24 : 1472;
          const elBaseY = grpVisualEl ? grpVisualEl.y + 340 : 404;
          addNodeToActiveCanvas(
            project,
            "stage1",
            {
              id: `n_${elId}`,
              cardType: "element",
              entityId: elId,
              x: elBaseX + ((project.elements.length - 1) % 3) * 224,
              y: elBaseY + Math.floor((project.elements.length - 1) / 3) * 118,
              w: 208,
              groupId: "grp_visual",
            },
            refNode
              ? {
                  id: uid("e"),
                  sourceNodeId: refNode.id,
                  targetNodeId: `n_${elId}`,
                  relationLabel: "元素转译",
                }
              : undefined
          );
          resultData.elementId = elId;
          eventSummary = `收藏了元素卡「${el.label}」`;
          break;
        }

        case "create_visual_direction": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权创建设计方向卡");
          }
          const dirId = uid("dir");
          const dir: VisualDirectionCard = {
            id: dirId,
            projectId,
            title: String(payload.title || "新视觉设计方向").trim(),
            conceptId: payload.conceptId,
            briefVersionId: project.activeBriefVersionId,
            elementIds: payload.elementIds || [],
            visualNotes: String(payload.visualNotes || ""),
            formStructure: String(payload.formStructure || ""),
            materialCraft: String(payload.materialCraft || ""),
            infoExpression: String(payload.infoExpression || ""),
            unconfirmedItems: payload.unconfirmedItems || [],
            visibility: "shared",
            createdBy: user.id,
            createdAt: now,
          };
          project.visualDirections.push(dir);
          const grpOptDir = getActiveCanvas(project, "stage1")?.groups.find(
            (g) => g.id === "grp_options"
          );
          addNodeToActiveCanvas(project, "stage1", {
            id: `n_${dirId}`,
            cardType: "direction",
            entityId: dirId,
            x: grpOptDir ? grpOptDir.x + 24 : 54,
            y: (grpOptDir ? grpOptDir.y + 48 : 638) + (project.visualDirections.length - 1) * 180,
            w: 310,
            groupId: "grp_options",
          });
          resultData.directionId = dirId;
          eventSummary = `组合创建了设计方向卡「${dir.title}」`;
          break;
        }

        // ==================== CREATIVE TASK & OPTIONS (PRD 6.5) ====================
        case "create_creative_task": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权创建创作任务");
          }
          const taskId = uid("task");
          const concept = project.concepts.find((c) => c.id === payload.conceptId);
          const dir = project.visualDirections.find((d) => d.id === payload.visualDirectionId);
          const activeRules = project.designRules.filter((r) => r.status === "confirmed");
          const defaultPrompt =
            payload.promptText ||
            `Packaging design for ${project.name}. Concept: ${concept?.title || "core concept"}. Visual direction: ${dir?.visualNotes || "minimalist tactile packaging"}. Material & craft: ${dir?.materialCraft || "eco paper"}. Studio product shot, clean lighting --ar 4:3`;

          const task: CreativeTaskCard = {
            id: taskId,
            projectId,
            title: String(payload.title || `外部创作任务 #${project.creativeTasks.length + 1}`).trim(),
            conceptId: concept?.id,
            visualDirectionId: dir?.id,
            briefVersionId: project.activeBriefVersionId,
            inheritedRuleIds: activeRules.map((r) => r.id),
            requirements: String(payload.requirements || dir?.infoExpression || ""),
            constraints: String(payload.constraints || dir?.materialCraft || ""),
            promptText: defaultPrompt,
            promptVersion: 1,
            status: "ready",
            createdBy: user.id,
            createdAt: now,
            updatedAt: now,
          };
          project.creativeTasks.push(task);
          const grpOptTask = getActiveCanvas(project, "stage1")?.groups.find(
            (g) => g.id === "grp_options"
          );
          addNodeToActiveCanvas(project, "stage1", {
            id: `n_${taskId}`,
            cardType: "task",
            entityId: taskId,
            x: grpOptTask ? grpOptTask.x + 362 : 392,
            y: (grpOptTask ? grpOptTask.y + 48 : 638) + (project.creativeTasks.length - 1) * 190,
            w: 310,
            groupId: "grp_options",
          });
          resultData.taskId = taskId;
          eventSummary = `创建了创作任务卡「${task.title}」`;
          break;
        }

        case "update_creative_task": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权编辑创作任务");
          }
          const task = project.creativeTasks.find((t) => t.id === payload.taskId);
          if (!task) throw new Error("NOT_FOUND:创作任务不存在");
          if (typeof payload.promptText === "string" && payload.promptText !== task.promptText) {
            task.promptText = payload.promptText;
            task.promptVersion += 1;
          }
          if (typeof payload.requirements === "string") task.requirements = payload.requirements;
          if (typeof payload.constraints === "string") task.constraints = payload.constraints;
          if (payload.status) task.status = payload.status;
          task.updatedAt = now;
          eventSummary = `更新了创作任务提示词（V${task.promptVersion}）`;
          break;
        }

        case "import_option": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权导入候选方案");
          }
          const optId = uid("opt");
          const verId = `${optId}_v1`;
          const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
          const code = letters[project.options.length % letters.length];
          const option: DesignOption = {
            id: optId,
            projectId,
            code,
            name: String(payload.name || `方案 ${code}`).trim(),
            creativeTaskId: payload.creativeTaskId || project.creativeTasks[0]?.id,
            conceptId: payload.conceptId || project.concepts.find((c) => c.status === "approved")?.id,
            visualDirectionId: payload.visualDirectionId || project.visualDirections[0]?.id,
            status: "shortlisted",
            shortlistNote: String(payload.shortlistNote || "外部创作导入候选"),
            currentVersionId: verId,
            versions: [
              {
                id: verId,
                optionId: optId,
                versionNumber: 1,
                label: "V1",
                imageUrl: String(payload.imageUrl || "/demo/option-a-v2.svg"),
                sourceNote: String(payload.sourceNote || "外部设计工具导入"),
                promptVersion: payload.promptVersion,
                linkedTaskIds: [],
                createdBy: user.id,
                createdAt: now,
              },
            ],
            createdBy: user.id,
            createdAt: now,
          };
          project.options.push(option);
          const grpOptCard = getActiveCanvas(project, "stage1")?.groups.find(
            (g) => g.id === "grp_options"
          );
          const optBaseX = grpOptCard ? grpOptCard.x + 700 : 730;
          const optBaseY = grpOptCard ? grpOptCard.y + 48 : 638;
          addNodeToActiveCanvas(project, "stage1", {
            id: `n_${optId}`,
            cardType: "option",
            entityId: optId,
            x: optBaseX + ((project.options.length - 1) % 4) * 292,
            y: optBaseY + Math.floor((project.options.length - 1) / 4) * 320,
            w: 272,
            groupId: "grp_options",
          });
          resultData.optionId = optId;
          eventSummary = `导入了外部候选方案「${option.name}」`;
          break;
        }

        case "import_option_version": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权导入新版本方案");
          }
          const opt = project.options.find((o) => o.id === payload.optionId);
          if (!opt) throw new Error("NOT_FOUND:方案不存在");
          const nextNum = opt.versions.length + 1;
          const verId = `${opt.id}_v${nextNum}`;
          const linkedTaskIds: string[] = payload.linkedTaskIds || [];
          const newVer: OptionVersion = {
            id: verId,
            optionId: opt.id,
            versionNumber: nextNum,
            label: `V${nextNum}`,
            imageUrl: String(payload.imageUrl || "/demo/option-a-v2.svg"),
            sourceNote: String(payload.sourceNote || "依据修改任务外部深化导入"),
            changeSummary: String(payload.changeSummary || "针对评审意见优化了视觉层级与环保结构说明"),
            linkedTaskIds,
            createdBy: user.id,
            createdAt: now,
          };
          opt.versions.push(newVer);
          opt.currentVersionId = verId;

          // PRD 9.2: Importing new image moves linked tasks to `pending_verify`, NEVER auto-resolves!
          project.revisionTasks.forEach((rt) => {
            if (linkedTaskIds.includes(rt.id)) {
              rt.linkedNewOptionVersionId = verId;
              if (rt.status === "todo" || rt.status === "in_progress" || rt.status === "returned") {
                rt.status = "pending_verify";
              }
            }
          });
          resultData.optionVersionId = verId;
          eventSummary = `为「${opt.name}」导入新版本 ${newVer.label}（原版完整保留，任务待人工核验）`;
          break;
        }

        // ==================== STAGE 1 -> STAGE 2 HANDOFF (PRD 6.6) ====================
        case "submit_to_stage2": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:仅设计师或负责人可提交候选至阶段二");
          }
          const optionIds: string[] = payload.optionIds || [];
          if (optionIds.length === 0) throw new Error("BAD_REQUEST:请先选择要提交的候选方案");
          const allowedRoles: Role[] = payload.allowedRoles || [
            "designer",
            "lead",
            "marketer",
            "client",
          ];
          const sharedConceptIds: string[] =
            payload.sharedConceptIds ||
            project.concepts.filter((c) => c.status === "approved").map((c) => c.id);
          const sharedEvidenceIds: string[] = payload.sharedEvidenceIds || [];

          const createdSubs: Stage2Submission[] = [];
          const skippedDuplicates: string[] = [];

          for (const optId of optionIds) {
            const opt = project.options.find((o) => o.id === optId);
            if (!opt) continue;
            const versionId = payload.versionMap?.[optId] || opt.currentVersionId;
            const dup = project.submissions.find(
              (s) => s.optionId === optId && s.optionVersionId === versionId && s.status === "active"
            );
            if (dup) {
              skippedDuplicates.push(opt.name);
              continue;
            }
            const sub: Stage2Submission = {
              id: uid("sub"),
              projectId,
              optionId: opt.id,
              optionVersionId: versionId,
              sharedBriefVersionId: project.activeBriefVersionId,
              sharedConceptIds,
              sharedEvidenceIds,
              allowedRoles,
              status: "active",
              submittedBy: user.id,
              submittedAt: now,
            };
            project.submissions.push(sub);
            createdSubs.push(sub);
            opt.status = "submitted";

            // Sync Stage 2 Brief card to the latest active Brief & place option card cleanly in grp_s2_cand
            const s2 = getActiveCanvas(project, "stage2");
            if (s2) {
              const s2BriefNode = s2.nodes.find((n) => n.cardType === "brief");
              if (s2BriefNode) s2BriefNode.entityId = project.activeBriefVersionId;
              if (!s2.nodes.some((n) => n.cardType === "option" && n.entityId === opt.id)) {
                const count = s2.nodes.filter((n) => n.cardType === "option").length;
                const grpCand = s2.groups.find((g) => g.id === "grp_s2_cand");
                const baseX = grpCand ? grpCand.x + 24 : 54;
                const baseY = grpCand ? grpCand.y + 48 : 308;
                s2.nodes.push({
                  id: `n2_${opt.id}_${Date.now().toString(36)}`,
                  cardType: "option",
                  entityId: opt.id,
                  x: baseX + (count % 3) * 354,
                  y: baseY + Math.floor(count / 3) * 390,
                  w: 330,
                  groupId: "grp_s2_cand",
                });
              }
            }
          }

          resultData.createdCount = createdSubs.length;
          resultData.skippedDuplicates = skippedDuplicates;
          eventSummary = `提交了 ${createdSubs.length} 个候选快照至阶段二多方评审`;
          break;
        }

        case "withdraw_submission": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权撤回候选方案");
          }
          const optionId = payload.optionId;
          const reason = String(payload.reason || "设计师主动撤回本轮候选").trim();
          const rev = project.reviewSessions.find(
            (r) => r.id === (payload.reviewSessionId || project.activeReviewSessionId)
          );
          if (rev && rev.status !== "closed") {
            const snap = rev.optionSnapshots.find((s) => s.optionId === optionId);
            if (snap) {
              snap.withdrawn = true;
              snap.withdrawnReason = reason;
            }
            // Recompute ranking snapshot preserving history (PRD 6.6)
            const activeSnap = rev.scoreResultSnapshots.find(
              (s) => s.id === rev.activeScoreResultSnapshotId
            );
            const rule = project.ruleVersions.find((r) => r.id === rev.ruleVersionId);
            if (activeSnap && rule) {
              const recomputed = computeScoresAndRankings(
                rule,
                activeSnap.results.map((r) => {
                  const os = rev.optionSnapshots.find((s) => s.optionId === r.optionId);
                  return {
                    optionId: r.optionId,
                    optionVersionId: r.optionVersionId,
                    withdrawn: os?.withdrawn,
                    withdrawnReason: os?.withdrawnReason,
                    criterionScores: r.criterionScores,
                    hardChecks: r.hardChecks,
                    status: r.status,
                    isMockResult: r.isMockResult,
                  };
                })
              );
              const newSrId = uid("sr");
              rev.scoreResultSnapshots.push({
                id: newSrId,
                versionNumber: rev.scoreResultSnapshots.length + 1,
                ruleVersionId: rule.id,
                createdAt: now,
                createdBy: user.id,
                reason: `撤回方案后重算排名（保留旧记录）：${reason}`,
                isMockResult: activeSnap.isMockResult,
                results: recomputed.results,
                comparableCount: recomputed.comparableCount,
              });
              rev.activeScoreResultSnapshotId = newSrId;
            }
          }
          project.submissions.forEach((s) => {
            if (s.optionId === optionId && s.status === "active") {
              s.status = "withdrawn";
              s.withdrawnReason = reason;
            }
          });
          eventSummary = `撤回了候选方案并生成新排名结果快照（历史保留）`;
          break;
        }

        // ==================== STAGE 2 REVIEW & SCORING (PRD 7) ====================
        case "create_review_session": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:仅设计师或负责人可发起新评审轮次");
          }
          const selectedOptionIds: string[] = payload.optionIds || [];
          if (selectedOptionIds.length === 0) {
            throw new Error("BAD_REQUEST:请至少选中 1 个候选方案再发起智能评审");
          }
          const optionSnapshots = selectedOptionIds
            .map((optId) => {
              const opt = project.options.find((o) => o.id === optId);
              if (!opt) return null;
              const verId = payload.versionMap?.[optId] || opt.currentVersionId;
              const ver = opt.versions.find((v) => v.id === verId) || opt.versions[opt.versions.length - 1];
              return {
                optionId: opt.id,
                optionVersionId: ver.id,
                optionCode: opt.code,
                optionName: opt.name,
                versionLabel: ver.label,
                imageUrl: ver.imageUrl,
              };
            })
            .filter(Boolean) as ReviewSession["optionSnapshots"];

          // Reuse previous rule if requested (same-rule re-evaluation per PRD 9.2), else prefill new draft rule
          let ruleId = payload.reuseRuleVersionId as string | undefined;
          if (!ruleId || !project.ruleVersions.some((r) => r.id === ruleId)) {
            const baseRule = project.ruleVersions[project.ruleVersions.length - 1];
            const nextRuleNum = project.ruleVersions.length + 1;
            const newRuleId = uid("rule");
            const activeBrief = project.briefVersions.find(
              (b) => b.id === project.activeBriefVersionId
            );
            const defaultCriteria: RuleCriterion[] = baseRule
              ? structuredClone(baseRule.criteria)
              : [
                  {
                    id: "crit_brand",
                    name: "品牌契合度",
                    description: "是否符合已确认品牌调性与视觉语言",
                    criteriaDetail: "依据当前有效 Brief 品牌调性判断。",
                    weight: 30,
                    evidenceRefs: [],
                    anchors: { low: "0-1 明显偏离", mid: "2-3 基本贴合", high: "4-5 高度一致" },
                  },
                  {
                    id: "crit_market",
                    name: "市场吸引力",
                    description: "基于调研与目标人群的吸引力判断",
                    criteriaDetail: "结合调研资料与货架识别评估。",
                    weight: 25,
                    evidenceRefs: [],
                    anchors: { low: "0-1 吸引弱", mid: "2-3 一般", high: "4-5 强吸引" },
                  },
                  {
                    id: "crit_prod",
                    name: "生产可行性",
                    description: "材料、结构、工艺、成本可行性（缺证须待验证）",
                    criteriaDetail: "严格校核已知成本与环保材质限制。",
                    weight: 20,
                    evidenceRefs: [],
                    anchors: { low: "0-1 不可行", mid: "2-3 需优化", high: "4-5 成熟可控" },
                  },
                  {
                    id: "crit_diff",
                    name: "创意差异化",
                    description: "与竞品的区分度及概念支撑度",
                    criteriaDetail: "突破同类同质化视觉。",
                    weight: 15,
                    evidenceRefs: [],
                    anchors: { low: "0-1 同质化", mid: "2-3 局部差异", high: "4-5 显著独特" },
                  },
                  {
                    id: "crit_expr",
                    name: "设计表达完整度",
                    description: "概念与视觉元素是否一致完整",
                    criteriaDetail: "版式层级、字体与结构协调度。",
                    weight: 10,
                    evidenceRefs: [],
                    anchors: { low: "0-1 割裂", mid: "2-3 基本完整", high: "4-5 完整统一" },
                  },
                ];
            const confirmedHardItems = (activeBrief?.items || []).filter(
              (i) => i.confirmed && i.constraintType === "hard"
            );
            const fallbackHardItems =
              confirmedHardItems.length > 0
                ? confirmedHardItems
                : (activeBrief?.items || []).filter((i) => i.constraintType === "hard");
            const hardFromBrief: HardConstraintRule[] = baseRule
              ? structuredClone(baseRule.hardConstraints)
              : fallbackHardItems.map((i) => ({
                  id: `hc_${i.id}`,
                  title: i.title,
                  description: i.content,
                  sourceRef: {
                    type: "brief",
                    id: i.id,
                    label: `${activeBrief?.label} · ${i.title}`,
                    visibility: "shared",
                  },
                }));

            project.ruleVersions.push({
              id: newRuleId,
              projectId,
              code: `S${nextRuleNum}`,
              versionNumber: nextRuleNum,
              briefVersionId: project.activeBriefVersionId,
              criteria: defaultCriteria,
              hardConstraints: hardFromBrief,
              infoGaps: getBlockingGapTitlesForBrief(activeBrief),
              createdBy: user.id,
              createdAt: now,
            });
            ruleId = newRuleId;
          }

          const openIssueIds = project.verifyIssues
            .filter((i) => i.status === "open")
            .map((i) => i.id);

          const revId = uid("rev");
          const code = `R${project.reviewSessions.length + 1}`;
          const session: ReviewSession = {
            id: revId,
            projectId,
            code,
            name: String(payload.name || `${code} · ${payload.reuseRuleVersionId ? "同规则复评轮次" : "多方智能评审"}`),
            purpose: String(payload.purpose || "依据锁定规则进行同尺度量化对比与多方协同决策"),
            status: "rule_pending",
            optionSnapshots,
            ruleVersionId: ruleId,
            inheritedIssueIds: openIssueIds,
            scoreResultSnapshots: [],
            createdBy: user.id,
            createdAt: now,
          };
          project.reviewSessions.push(session);
          project.activeReviewSessionId = revId;
          resultData.reviewSessionId = revId;
          eventSummary = `创建了评审轮次「${session.name}」，等待确认评分规则`;
          break;
        }

        case "confirm_rule_and_score":
        case "rescore_session": {
          const rev = project.reviewSessions.find((r) => r.id === payload.reviewSessionId);
          if (!rev) throw new Error("NOT_FOUND:评审轮次不存在");
          if (rev.status === "closed") {
            throw new Error("BAD_REQUEST:该评审轮次已冻结结束，请创建新复评轮次");
          }
          let rule = project.ruleVersions.find((r) => r.id === rev.ruleVersionId);
          if (!rule) throw new Error("NOT_FOUND:评分规则不存在");

          // If rule was already confirmed and criteria/weights changed -> create new RuleVersion snapshot!
          const criteriaChanged =
            Array.isArray(payload.criteria) &&
            JSON.stringify(payload.criteria) !== JSON.stringify(rule.criteria);

          if (criteriaChanged && rule.confirmedAt) {
            if (!canConfirmDecisions(project, user)) {
              throw new Error("FORBIDDEN:变更已确认评分规则需由项目负责人确认");
            }
            const v = validateRuleWeights({ criteria: payload.criteria });
            if (!v.valid) throw new Error(`BAD_REQUEST:${v.error}`);
            const nextNum = project.ruleVersions.length + 1;
            const newRule: RuleVersion = {
              id: uid("rule"),
              projectId,
              code: `S${nextNum}`,
              versionNumber: nextNum,
              briefVersionId: project.activeBriefVersionId,
              criteria: payload.criteria,
              hardConstraints: payload.hardConstraints || rule.hardConstraints,
              infoGaps: payload.infoGaps || rule.infoGaps,
              confirmedBy: user.id,
              confirmedAt: now,
              createdBy: user.id,
              createdAt: now,
            };
            project.ruleVersions.push(newRule);
            rev.ruleVersionId = newRule.id;
            rule = newRule;
          } else if (actionType === "confirm_rule_and_score") {
            if (Array.isArray(payload.criteria)) rule.criteria = payload.criteria;
            if (Array.isArray(payload.hardConstraints)) rule.hardConstraints = payload.hardConstraints;
            rule.confirmedBy = user.id;
            rule.confirmedAt = now;
          }

          const scoringOutput = aiExtra.scoringOutput as {
            rawResults: {
              optionId: string;
              optionVersionId: string;
              criterionScores: ReturnType<typeof computeScoresAndRankings>["results"][0]["criterionScores"];
              hardChecks: ReturnType<typeof computeScoresAndRankings>["results"][0]["hardChecks"];
              status: "complete" | "partial_failed" | "failed";
              isMockResult: boolean;
            }[];
            isMockResult: boolean;
          };

          const computed = computeScoresAndRankings(
            rule,
            rev.optionSnapshots.map((snap) => {
              const found = scoringOutput.rawResults.find((r) => r.optionId === snap.optionId);
              return {
                optionId: snap.optionId,
                optionVersionId: snap.optionVersionId,
                withdrawn: snap.withdrawn,
                withdrawnReason: snap.withdrawnReason,
                criterionScores: found?.criterionScores || [],
                hardChecks: found?.hardChecks || [],
                status: found?.status || "failed",
                isMockResult: found?.isMockResult ?? scoringOutput.isMockResult,
              };
            })
          );

          const srId = uid("sr");
          rev.scoreResultSnapshots.push({
            id: srId,
            versionNumber: rev.scoreResultSnapshots.length + 1,
            ruleVersionId: rule.id,
            createdAt: now,
            createdBy: user.id,
            reason:
              payload.reason ||
              `${rev.code} 依据锁定规则 ${rule.code} 完成量化评分`,
            isMockResult: scoringOutput.isMockResult,
            results: computed.results,
            comparableCount: computed.comparableCount,
          });
          rev.activeScoreResultSnapshotId = srId;
          rev.status = computed.results.some((r) => r.status !== "complete")
            ? "partial_failed"
            : "discussing";
          eventSummary = `完成了 ${rev.code} 智能评分（规则 ${rule.code}，可比较方案 ${computed.comparableCount} 个）`;
          break;
        }

        case "switch_review_session": {
          const rev = project.reviewSessions.find((r) => r.id === payload.reviewSessionId);
          if (!rev) throw new Error("NOT_FOUND:评审轮次不存在");
          project.activeReviewSessionId = rev.id;
          eventSummary = `切换查看评审轮次 ${rev.code}`;
          break;
        }

        // ==================== COLLABORATION & COMMENTS (Stage 1 + Stage 2 Figma Pins, PRD 8.1) ====================
        case "add_comment": {
          const commentStage: StageId = payload.stage === "stage1" ? "stage1" : "stage2";
          if (commentStage === "stage1" && user.role === "client") {
            throw new Error("FORBIDDEN:客户角色无权在阶段一内部画布发表评论");
          }
          if (!canCommentStage2(project, user)) {
            throw new Error("FORBIDDEN:无权发表评论");
          }
          const content = String(payload.content || "").trim();
          if (!content) throw new Error("BAD_REQUEST:评论内容不能为空");

          const rev =
            commentStage === "stage2"
              ? project.reviewSessions.find(
                  (r) => r.id === (payload.reviewSessionId || project.activeReviewSessionId)
                )
              : undefined;
          if (rev && rev.status === "closed") {
            throw new Error("BAD_REQUEST:已冻结的评审轮次不可新增评论，请创建新复评轮次");
          }

          // Stage 1 comments are strictly internal; Client comments are strictly shared
          const visibility: Visibility =
            commentStage === "stage1"
              ? "internal"
              : user.role === "client"
                ? "shared"
                : payload.visibility === "internal"
                  ? "internal"
                  : "shared";

          const cmt: CommentItem = {
            id: uid("cmt"),
            projectId,
            stage: commentStage,
            reviewSessionId:
              commentStage === "stage2"
                ? payload.reviewSessionId || project.activeReviewSessionId
                : undefined,
            internalReviewId: payload.internalReviewId,
            optionId: payload.optionId,
            optionVersionId: payload.optionVersionId,
            criterionId: payload.criterionId,
            targetNodeId: payload.targetNodeId,
            targetEntityId: payload.targetEntityId,
            targetCardType: payload.targetCardType,
            targetLabel: payload.targetLabel,
            targetType: payload.targetType || (payload.position ? "node_pin" : "option"),
            position: payload.position,
            content,
            authorId: user.id,
            authorName: user.name,
            authorRole: user.role,
            visibility,
            status: "unresolved",
            replies: [],
            createdAt: now,
            updatedAt: now,
          };
          project.comments.push(cmt);

          // PRD 8.2: Detect new objection on confirmed consensus -> mark needs_reconfirm!
          if (commentStage === "stage2" && /反对|不同意|异议|否决|不行|改回/.test(content)) {
            project.consensusItems.forEach((cons) => {
              if (
                cons.reviewSessionId === cmt.reviewSessionId &&
                cons.status === "confirmed" &&
                (!cmt.optionId || cons.optionIds.includes(cmt.optionId))
              ) {
                cons.status = "needs_reconfirm";
                cons.hasNewObjection = true;
              }
            });
          }

          resultData.commentId = cmt.id;
          eventSummary = `${user.name} 发表了${visibility === "internal" ? "内部" : "共享"}画布评论`;
          break;
        }

        case "reply_comment": {
          if (!canCommentStage2(project, user)) {
            throw new Error("FORBIDDEN:无权回复评论");
          }
          const cmt = project.comments.find((c) => c.id === payload.commentId);
          if (!cmt) throw new Error("NOT_FOUND:评论不存在");
          if (user.role === "client" && cmt.visibility === "internal") {
            throw new Error("FORBIDDEN:无权访问内部评论");
          }
          const content = String(payload.content || "").trim();
          if (!content) throw new Error("BAD_REQUEST:回复内容不能为空");
          cmt.replies.push({
            id: uid("rep"),
            authorId: user.id,
            authorName: user.name,
            authorRole: user.role,
            content,
            createdAt: now,
          });
          if (cmt.status === "unresolved") cmt.status = "responded";
          cmt.updatedAt = now;
          eventSummary = `${user.name} 回复了一条评审讨论`;
          break;
        }

        case "update_comment_status": {
          const cmt = project.comments.find((c) => c.id === payload.commentId);
          if (!cmt) throw new Error("NOT_FOUND:评论不存在");
          if (payload.retract) {
            if (cmt.authorId !== user.id && !canConfirmDecisions(project, user)) {
              throw new Error("FORBIDDEN:仅作者或负责人可撤回评论");
            }
            cmt.retracted = true;
          } else if (payload.content) {
            if (cmt.authorId !== user.id) {
              throw new Error("FORBIDDEN:仅作者可编辑自己的评论");
            }
            cmt.content = String(payload.content).trim();
            cmt.edited = true;
          } else if (payload.status) {
            cmt.status = payload.status;
          }
          cmt.updatedAt = now;
          eventSummary = `更新了讨论状态`;
          break;
        }

        // ==================== CONSENSUS & CONVERSION (PRD 8.2 & 8.3) ====================
        case "run_consensus_summary": {
          const revId = payload.reviewSessionId || project.activeReviewSessionId;
          const newItems = (aiExtra.items as Project["consensusItems"]) || [];
          project.consensusItems = [
            ...project.consensusItems.filter((c) => c.reviewSessionId !== revId),
            ...newItems,
          ];
          eventSummary = `更新了 AI 共识与分歧摘要草稿`;
          break;
        }

        case "confirm_consensus": {
          if (!canConfirmDecisions(project, user)) {
            throw new Error("FORBIDDEN:仅项目负责人可确认或拒绝共识摘要");
          }
          const cons = project.consensusItems.find((c) => c.id === payload.consensusId);
          if (!cons) throw new Error("NOT_FOUND:摘要项不存在");
          if (payload.decision === "confirmed") {
            cons.status = "confirmed";
            cons.category = "confirmed_consensus";
            cons.hasNewObjection = false;
            cons.confirmedBy = user.id;
            cons.confirmedAt = now;
          } else {
            cons.status = "rejected";
          }
          if (typeof payload.summary === "string" && payload.summary.trim()) {
            cons.summary = payload.summary.trim();
          }
          eventSummary = `${payload.decision === "confirmed" ? "确认" : "拒绝"}了共识条目「${cons.topic}」`;
          break;
        }

        case "convert_to_task": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权创建修改任务");
          }
          const task: RevisionTask = {
            id: uid("rt"),
            projectId,
            reviewSessionId: payload.reviewSessionId || project.activeReviewSessionId || "",
            optionId: payload.optionId || project.options[0]?.id || "",
            optionVersionId: payload.optionVersionId || project.options[0]?.currentVersionId || "",
            sourceCommentIds: payload.sourceCommentIds || [],
            title: String(payload.title || "方案修改任务").trim(),
            whatToChange: String(payload.whatToChange || "").trim(),
            assigneeId: payload.assigneeId || "u_designer",
            assigneeName: payload.assigneeName || "林浅（包装设计师）",
            verifyMethod: String(payload.verifyMethod || "导入新版本后由相关角色复核"),
            status: canConfirmDecisions(project, user) ? "todo" : "pending_confirm",
            confirmedBy: canConfirmDecisions(project, user) ? user.id : undefined,
            confirmedAt: canConfirmDecisions(project, user) ? now : undefined,
            createdAt: now,
          };
          project.revisionTasks.push(task);
          eventSummary = `将评审意见转化为修改任务「${task.title}」`;
          break;
        }

        case "confirm_task": {
          if (!canConfirmDecisions(project, user) && !canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权确认修改任务");
          }
          const task = project.revisionTasks.find((t) => t.id === payload.taskId);
          if (!task) throw new Error("NOT_FOUND:任务不存在");
          task.status = payload.status || "todo";
          task.confirmedBy = user.id;
          task.confirmedAt = now;
          eventSummary = `确认了修改任务「${task.title}」`;
          break;
        }

        case "verify_task": {
          if (!canConfirmDecisions(project, user) && user.role !== "client") {
            throw new Error("FORBIDDEN:仅负责人或指定客户可核验修改任务");
          }
          const task = project.revisionTasks.find((t) => t.id === payload.taskId);
          if (!task) throw new Error("NOT_FOUND:任务不存在");
          if (payload.passed) {
            task.status = "resolved";
            task.verifiedBy = user.id;
            task.verifiedAt = now;
          } else {
            task.status = "returned";
            task.returnReason = String(payload.reason || "修改结果未达到预期，退回继续优化");
          }
          eventSummary = `${payload.passed ? "核验通过" : "退回"}了修改任务「${task.title}」`;
          break;
        }

        case "convert_to_rule": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权提炼项目设计规则");
          }
          const rule: ProjectDesignRule = {
            id: uid("dr"),
            projectId,
            reviewSessionId: payload.reviewSessionId || project.activeReviewSessionId || "",
            ruleContent: String(payload.ruleContent || "").trim(),
            reason: String(payload.reason || "来自协同评审意见转化"),
            sourceCommentIds: payload.sourceCommentIds || [],
            scope: payload.scope || "project",
            scopeRefIds: payload.scopeRefIds || [projectId],
            severity: payload.severity === "hard" ? "hard" : "guideline",
            status: canConfirmDecisions(project, user) ? "confirmed" : "ai_draft",
            confirmedBy: canConfirmDecisions(project, user) ? user.id : undefined,
            confirmedAt: canConfirmDecisions(project, user) ? now : undefined,
            createdAt: now,
          };
          if (!rule.ruleContent) throw new Error("BAD_REQUEST:规则内容不能为空");
          project.designRules.push(rule);
          eventSummary = `新增项目设计规则（${rule.status === "confirmed" ? "已生效" : "待确认"}）`;
          break;
        }

        case "confirm_rule": {
          if (!canConfirmDecisions(project, user)) {
            throw new Error("FORBIDDEN:仅项目负责人可确认或停用设计规则");
          }
          const dr = project.designRules.find((r) => r.id === payload.ruleId);
          if (!dr) throw new Error("NOT_FOUND:设计规则不存在");
          dr.status = payload.status || "confirmed";
          if (dr.status === "confirmed") {
            dr.confirmedBy = user.id;
            dr.confirmedAt = now;
          }
          eventSummary = `更新了设计规则状态为 ${dr.status}`;
          break;
        }

        case "convert_to_verify_issue": {
          if (!canCommentStage2(project, user)) {
            throw new Error("FORBIDDEN:无权创建待验证问题");
          }
          const issue: VerifyIssue = {
            id: uid("vi"),
            projectId,
            reviewSessionId: payload.reviewSessionId || project.activeReviewSessionId || "",
            optionId: payload.optionId,
            optionVersionId: payload.optionVersionId,
            title: String(payload.title || "待验证问题").trim(),
            missingEvidence: String(payload.missingEvidence || "待补充客观依据或打样验证"),
            priority: payload.priority || "medium",
            assigneeId: payload.assigneeId || "u_designer",
            assigneeName: payload.assigneeName || "林浅（包装设计师）",
            verifyCondition: String(payload.verifyCondition || "补充证明材料并经负责人核验"),
            status: "open",
            sourceCommentIds: payload.sourceCommentIds || [],
            createdAt: now,
          };
          project.verifyIssues.push(issue);
          eventSummary = `登记了待验证问题「${issue.title}」`;
          break;
        }

        case "update_verify_issue": {
          const issue = project.verifyIssues.find((v) => v.id === payload.issueId);
          if (!issue) throw new Error("NOT_FOUND:待验证问题不存在");
          if (payload.status) issue.status = payload.status;
          if (typeof payload.evidenceNote === "string") issue.evidenceNote = payload.evidenceNote;
          eventSummary = `更新了待验证问题「${issue.title}」状态`;
          break;
        }

        case "reject_opinion": {
          if (!canConfirmDecisions(project, user)) {
            throw new Error("FORBIDDEN:仅负责人可记录不采纳/暂缓决定");
          }
          project.rejectedOpinions.push({
            id: uid("rej"),
            projectId,
            reviewSessionId: payload.reviewSessionId || project.activeReviewSessionId || "",
            sourceCommentIds: payload.sourceCommentIds || [],
            decision: payload.decision === "deferred" ? "deferred" : "rejected",
            reason: String(payload.reason || "暂不明确，待补充").trim(),
            decidedBy: user.id,
            decidedAt: now,
          });
          eventSummary = `记录了一条不采纳/暂缓意见原因`;
          break;
        }

        // ==================== CONCLUSION, FINAL CONFIRMATION & DELIVERY (PRD 8.4 & 9.3) ====================
        case "confirm_conclusion_and_close": {
          if (!canConfirmDecisions(project, user)) {
            throw new Error("FORBIDDEN:仅项目负责人可确认本轮结论并冻结轮次");
          }
          const rev = project.reviewSessions.find((r) => r.id === payload.reviewSessionId);
          if (!rev) throw new Error("NOT_FOUND:评审轮次不存在");
          const conclusion: ReviewConclusion = {
            summary: String(payload.summary || "").trim() || `${rev.code} 评审结论已确认`,
            optionDecisions: payload.optionDecisions || [],
            confirmedDirection: String(payload.confirmedDirection || ""),
            remainingVerifyItems: payload.remainingVerifyItems || [],
            dissentNotes: payload.dissentNotes || [],
            status: "confirmed",
            confirmedBy: user.id,
            confirmedAt: now,
          };
          rev.conclusion = conclusion;
          rev.status = "closed";
          rev.closedAt = now;
          rev.closedBy = user.id;
          eventSummary = `确认了 ${rev.code} 评审结论并冻结本轮历史`;
          break;
        }

        case "initiate_final_confirmation": {
          if (!canConfirmDecisions(project, user)) {
            throw new Error("FORBIDDEN:仅项目负责人可发起最终方案确认");
          }
          const optionId = payload.optionId;
          const optionVersionId = payload.optionVersionId;
          const opt = project.options.find((o) => o.id === optionId);
          if (!opt) throw new Error("NOT_FOUND:目标方案不存在");
          const ver = opt.versions.find((v) => v.id === optionVersionId);
          if (!ver) throw new Error("NOT_FOUND:必须绑定具体方案版本进行最终确认");

          // Check unresolved blocking revision tasks for this option
          const unresolvedTasks = project.revisionTasks.filter(
            (t) =>
              t.optionId === optionId &&
              t.status !== "resolved" &&
              !payload.allowNonBlockingExceptions
          );
          if (unresolvedTasks.length > 0 && !payload.nonBlockingExceptions?.length) {
            throw new Error(
              `BAD_REQUEST:该方案仍有 ${unresolvedTasks.length} 项未关闭的修改任务，请先验证关闭或明确登记非阻塞例外说明`
            );
          }

          const fcId = uid("fc");
          project.finalConfirmations.push({
            id: fcId,
            projectId,
            reviewSessionId: payload.reviewSessionId || project.activeReviewSessionId || "",
            optionId,
            optionVersionId,
            ruleVersionId: payload.ruleVersionId || project.ruleVersions[project.ruleVersions.length - 1]?.id || "",
            status: "pending",
            requiredApprovers: [
              {
                userId: "u_lead",
                name: "周明远（项目负责人）",
                role: "lead",
                status: "accepted",
                note: "负责人发起并确认最终版本",
                decidedAt: now,
              },
              {
                userId: "u_client",
                name: "沈青禾（客户代表）",
                role: "client",
                status: "pending",
              },
            ],
            nonBlockingExceptions: payload.nonBlockingExceptions || [],
            initiatedBy: user.id,
            initiatedAt: now,
          });
          project.status = "pending_final_confirmation";
          resultData.finalConfirmationId = fcId;
          eventSummary = `发起了「${opt.name} ${ver.label}」最终方案确认`;
          break;
        }

        case "respond_final_confirmation": {
          const fc = project.finalConfirmations.find((f) => f.id === payload.finalConfirmationId);
          if (!fc) throw new Error("NOT_FOUND:最终确认单不存在");
          const approver = fc.requiredApprovers.find(
            (a) => a.userId === user.id || a.role === user.role
          );
          if (!approver) {
            throw new Error("FORBIDDEN:您不在本次最终确认指定确认人名单中");
          }
          const decision = payload.decision as "accepted" | "returned";
          approver.status = decision;
          approver.note = String(payload.note || "").trim();
          approver.decidedAt = now;

          if (decision === "returned") {
            fc.status = "returned";
            project.status = "in_progress";
            eventSummary = `${user.name} 退回了最终确认：${approver.note || "需继续修改"}`;
          } else {
            const allAccepted = fc.requiredApprovers.every((a) => a.status === "accepted");
            if (allAccepted) {
              fc.status = "confirmed";
              fc.confirmedAt = now;
              project.status = "confirmed";
              const opt = project.options.find((o) => o.id === fc.optionId);
              if (opt) opt.status = "confirmed";
              eventSummary = `所有指定确认人已通过最终方案确认`;
            } else {
              eventSummary = `${user.name} 已接受最终方案确认，等待其余确认人响应`;
            }
          }
          break;
        }

        case "complete_delivery": {
          if (!canConfirmDecisions(project, user)) {
            throw new Error("FORBIDDEN:仅项目负责人可执行完成交付");
          }
          const fc = project.finalConfirmations.find(
            (f) => f.id === payload.finalConfirmationId && f.status === "confirmed"
          );
          if (!fc) {
            throw new Error("BAD_REQUEST:必须先完成所有指定人员的最终确认后才能执行交付");
          }
          const opt = project.options.find((o) => o.id === fc.optionId);
          const ver = opt?.versions.find((v) => v.id === fc.optionVersionId);
          if (!opt || !ver) throw new Error("NOT_FOUND:最终方案版本不存在");

          const delId = uid("del");
          project.deliveries.push({
            id: delId,
            projectId,
            finalConfirmationId: fc.id,
            optionId: opt.id,
            optionVersionId: ver.id,
            optionName: opt.name,
            versionLabel: ver.label,
            imageUrl: ver.imageUrl,
            designNote:
              String(payload.designNote || "").trim() ||
              `最终确认版本：${opt.name} ${ver.label}。已完成多方评审与关键修改核验（注：本交付为方案确认交付，不含生产打样及工厂审批）。`,
            sharedConclusionSummary:
              String(payload.sharedConclusionSummary || "").trim() ||
              "多方评审结论一致通过该版本，满足品牌调性与环保成本核心依据。",
            nonBlockingNotes: fc.nonBlockingExceptions.map(
              (e) => `${e.title}（接受理由：${e.acceptReason}｜责任人：${e.owner}｜计划：${e.plan}）`
            ),
            deliveredBy: user.name,
            deliveredAt: now,
            status: "delivered",
          });
          project.status = "delivered";
          resultData.deliveryId = delId;
          eventSummary = `完成了「${opt.name} ${ver.label}」最终方案轻量交付`;
          break;
        }

        case "place_keyword_on_canvas": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:无权操作阶段一画布");
          }
          const kw = project.keywords.find((k) => k.id === payload.keywordId);
          if (!kw) throw new Error("NOT_FOUND:关键词不存在");
          const s1 = getActiveCanvas(project, "stage1");
          const existing = s1?.nodes.find(
            (n) => n.cardType === "keyword" && n.entityId === kw.id
          );
          if (existing) {
            resultData.nodeId = existing.id;
            resultData.alreadyOnCanvas = true;
            eventSummary = `定位到画布关键词卡「${kw.text}」`;
          } else {
            const grpBrief = s1?.groups.find((g) => g.id === "grp_brief");
            const kwNodesCount =
              s1?.nodes.filter((n) => n.cardType === "keyword").length || 0;
            const newNodeId = `n_${kw.id}`;
            addNodeToActiveCanvas(project, "stage1", {
              id: newNodeId,
              cardType: "keyword",
              entityId: kw.id,
              x: (grpBrief ? grpBrief.x + 24 : 54) + (kwNodesCount % 4) * 168,
              y: (grpBrief ? grpBrief.y + 372 : 436) + Math.floor(kwNodesCount / 4) * 86,
              w: 158,
              groupId: "grp_brief",
            });
            resultData.nodeId = newNodeId;
            resultData.alreadyOnCanvas = false;
            eventSummary = `将关键词「${kw.text}」放至画布成为卡片`;
          }
          break;
        }

        case "update_card_inline": {
          if (!canWriteStage1(project, user)) {
            throw new Error("FORBIDDEN:当前角色无权直接编辑画布卡片文字");
          }
          const cardType = String(payload.cardType || "");
          const entityId = String(payload.entityId || "");
          const field = String(payload.field || "");
          const value = String(payload.value ?? "").trim();
          if (!value) throw new Error("BAD_REQUEST:内容不能为空");

          if (cardType === "keyword") {
            const kw = project.keywords.find((k) => k.id === entityId);
            if (!kw) throw new Error("NOT_FOUND:关键词卡不存在");
            if (field === "text") kw.text = value;
            eventSummary = `编辑了关键词卡「${kw.text}」`;
          } else if (cardType === "material") {
            const mat = project.materials.find((m) => m.id === entityId);
            if (!mat) throw new Error("NOT_FOUND:资料卡不存在");
            if (field === "title") mat.title = value;
            if (field === "content") mat.content = value;
            eventSummary = `编辑了资料卡「${mat.title}」`;
          } else if (cardType === "concept") {
            const con = project.concepts.find((c) => c.id === entityId);
            if (!con) throw new Error("NOT_FOUND:概念卡不存在");
            if (field === "title") con.title = value;
            if (field === "interpretation") con.interpretation = value;
            con.updatedAt = now;
            eventSummary = `编辑了概念卡「${con.title}」`;
          } else if (cardType === "element") {
            const el = project.elements.find((e) => e.id === entityId);
            if (!el) throw new Error("NOT_FOUND:元素卡不存在");
            if (field === "label") el.label = value;
            if (field === "explanation") el.explanation = value;
            eventSummary = `编辑了元素卡「${el.label}」`;
          } else if (cardType === "direction") {
            const dir = project.visualDirections.find((d) => d.id === entityId);
            if (!dir) throw new Error("NOT_FOUND:设计方向卡不存在");
            if (field === "title") dir.title = value;
            if (field === "visualNotes") dir.visualNotes = value;
            if (field === "materialCraft") dir.materialCraft = value;
            eventSummary = `编辑了设计方向卡「${dir.title}」`;
          } else if (cardType === "task") {
            const task = project.creativeTasks.find((t) => t.id === entityId);
            if (!task) throw new Error("NOT_FOUND:创作任务卡不存在");
            if (field === "title") task.title = value;
            if (field === "promptText" && task.promptText !== value) {
              task.promptText = value;
              task.promptVersion += 1;
            }
            task.updatedAt = now;
            eventSummary = `编辑了创作任务卡「${task.title}」`;
          } else if (cardType === "rule") {
            const dr = project.designRules.find((r) => r.id === entityId);
            if (!dr) throw new Error("NOT_FOUND:设计规则卡不存在");
            if (field === "ruleContent") dr.ruleContent = value;
            eventSummary = `编辑了项目设计规则`;
          } else if (cardType === "option") {
            const opt = project.options.find((o) => o.id === entityId);
            if (!opt) throw new Error("NOT_FOUND:候选方案不存在");
            if (field === "name") opt.name = value;
            eventSummary = `编辑了方案名称「${opt.name}」`;
          } else {
            throw new Error(`BAD_REQUEST:暂不支持行内编辑 ${cardType}`);
          }
          break;
        }

        default:
          throw new Error(`BAD_REQUEST:不支持的操作类型 ${actionType}`);
      }

      project.version += 1;
      project.updatedAt = now;
      return filterProjectForUser(project, user);
    });

    emitRealtimeEvent({
      type: actionType.includes("comment") ? "comment_added" : "project_updated",
      projectId,
      version: updatedProject?.version,
      actorName: user.name,
      summary: eventSummary,
    });

    return NextResponse.json({
      ok: true,
      project: updatedProject,
      summary: eventSummary,
      ...resultData,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "操作失败";
    if (msg.startsWith("NOT_FOUND:")) {
      return NextResponse.json({ error: msg.slice(10) }, { status: 404 });
    }
    if (msg.startsWith("FORBIDDEN:")) {
      return NextResponse.json({ error: msg.slice(10) }, { status: 403 });
    }
    if (msg.startsWith("CONFLICT:")) {
      return NextResponse.json({ error: msg.slice(9) }, { status: 409 });
    }
    if (msg.startsWith("BAD_REQUEST:")) {
      return NextResponse.json({ error: msg.slice(12) }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
