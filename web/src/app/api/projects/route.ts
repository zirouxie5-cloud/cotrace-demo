import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { createWalkthroughProject } from "@/lib/seed";
import { SHUANGXI_WALKTHROUGH_ID } from "@/lib/shuangxiCase";
import {
  canAccessProject,
  canWriteStage1,
  emitRealtimeEvent,
  getDb,
  mutateDb,
  resetDb,
} from "@/lib/store";
import type { Project } from "@/lib/types";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "未登录或授权失效" }, { status: 401, headers: CORS_HEADERS });
  }
  const writableOnly = req.nextUrl.searchParams.get("writableOnly") === "1";
  const db = getDb();

  const projects = db.projects
    .filter((p) => {
      if (!canAccessProject(p, auth.effectiveUser)) return false;
      if (writableOnly) {
        return p.status === "in_progress" && canWriteStage1(p, auth.effectiveUser);
      }
      return true;
    })
    .map((p) => {
      const activeBrief = p.briefVersions.find((b) => b.id === p.activeBriefVersionId);
      const member = p.members.find((m) => m.userId === auth.effectiveUser.id && !m.revoked);
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        projectKind:
          p.projectKind ||
          (p.id === "proj_shanlan_tea"
            ? "showcase"
            : p.id === SHUANGXI_WALKTHROUGH_ID
              ? "walkthrough"
              : "custom"),
        status: p.status,
        myRole: member?.role,
        activeBriefVersionId: p.activeBriefVersionId,
        activeBriefLabel: activeBrief?.label || "Brief V1",
        stage1Groups:
          p.canvasVersions
            .find((cv) => cv.id === p.activeStage1CanvasId)
            ?.groups.map((g) => ({ id: g.id, title: g.title })) || [],
        optionCount:
          member?.role === "client"
            ? p.submissions.filter((s) => s.status === "active" && s.allowedRoles.includes("client")).length
            : p.options.length,
        reviewCount: p.reviewSessions.length,
        updatedAt: p.updatedAt,
      };
    });

  return NextResponse.json({ projects }, { headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "未登录" }, { status: 401, headers: CORS_HEADERS });
  }
  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    name?: string;
    description?: string;
  };

  if (body.action === "reset_demo") {
    const fresh = resetDb();
    return NextResponse.json({ ok: true, projectId: fresh.projects[0]?.id }, { headers: CORS_HEADERS });
  }

  if (body.action === "reset_walkthrough") {
    const freshWalk = mutateDb((db) => {
      const idx = db.projects.findIndex((p) => p.id === SHUANGXI_WALKTHROUGH_ID);
      const recreated = createWalkthroughProject();
      if (idx >= 0) db.projects[idx] = recreated;
      else db.projects.push(recreated);
      return recreated;
    });
    emitRealtimeEvent({
      type: "project_updated",
      projectId: freshWalk.id,
      version: freshWalk.version,
      actorName: auth.effectiveUser.name,
      summary: "已重置「双喜·春天」演示项目至第 1 步起点",
    });
    return NextResponse.json({ ok: true, project: freshWalk }, { headers: CORS_HEADERS });
  }

  if (auth.effectiveUser.role === "client") {
    return NextResponse.json({ error: "客户角色无权新建项目" }, { status: 403, headers: CORS_HEADERS });
  }

  const name = (body.name || "").trim();
  if (!name) {
    return NextResponse.json({ error: "请输入项目名称（必填）" }, { status: 400, headers: CORS_HEADERS });
  }

  const now = new Date().toISOString();
  const projectId = `proj_${Date.now().toString(36)}`;
  const briefId = `brief_${Date.now().toString(36)}_v1`;
  const cv1Id = `cv_${Date.now().toString(36)}_s1`;
  const cv2Id = `cv_${Date.now().toString(36)}_s2`;

  const created = mutateDb((db) => {
    const newProject: Project = {
      id: projectId,
      name,
      projectKind: "custom",
      description: (body.description || "").trim(),
      status: "in_progress",
      activeBriefVersionId: briefId,
      activeStage1CanvasId: cv1Id,
      activeStage2CanvasId: cv2Id,
      members: db.users.map((u) => ({
        userId: u.id,
        name: u.name,
        role: u.id === auth.effectiveUser.id ? "lead" : u.role,
        title: u.title,
        visibleScope:
          u.role === "client"
            ? "stage2_shared_only"
            : u.role === "marketer"
              ? "internal_invited"
              : "all",
        addedAt: now,
      })),
      briefVersions: [
        {
          id: briefId,
          projectId,
          versionNumber: 1,
          label: "Brief V1（初始草稿）",
          status: "ai_draft",
          rawSourceText: "",
          visualSpec: {
            whiteModelImageUrl: "/demo/brief-white-model.svg",
            whiteModelCaption: "默认盒型白模（点击展开替换）",
            noticeTitle: "注意事项",
            noticeSummary: "点击展开补充品类法规、工艺或尺寸红线提醒",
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
          },
          items: [],
          gaps: [
            {
              id: `gap_${Date.now().toString(36)}`,
              title: "尚未录入客户需求",
              description: "点击 Brief 卡导入客户文字需求并生成结构化条目，或手动逐条添加。",
              severity: "missing",
              resolved: false,
            },
          ],
          createdBy: auth.effectiveUser.id,
          createdAt: now,
        },
      ],
      materials: [],
      keywords: [],
      concepts: [],
      internalReviews: [],
      references: [],
      elements: [],
      visualDirections: [],
      creativeTasks: [],
      options: [],
      submissions: [],
      ruleVersions: [],
      reviewSessions: [],
      comments: [],
      consensusItems: [],
      revisionTasks: [],
      designRules: [],
      verifyIssues: [],
      rejectedOpinions: [],
      finalConfirmations: [],
      deliveries: [],
      canvasVersions: [
        {
          id: cv1Id,
          projectId,
          stage: "stage1",
          versionNumber: 1,
          name: "阶段一画布 V1",
          status: "draft",
          groups: [
            { id: "grp_brief", title: "1. 包装 Brief 卡与调研资料", x: 30, y: 64, w: 990, h: 495, color: "#EEF3F7" },
            { id: "grp_concept", title: "2. 概念构思与首次内部评审", x: 1054, y: 64, w: 360, h: 495, color: "#F5F2EA" },
            { id: "grp_visual", title: "3. 视觉参考自动识别与转译", x: 1448, y: 64, w: 680, h: 495, color: "#EDF4F0" },
          ],
          nodes: [
            { id: `n_brief_${projectId}`, cardType: "brief", entityId: briefId, x: 54, y: 108, w: 620, groupId: "grp_brief" },
          ],
          edges: [],
          createdBy: auth.effectiveUser.id,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: cv2Id,
          projectId,
          stage: "stage2",
          versionNumber: 1,
          name: "阶段二画布 V1",
          status: "draft",
          groups: [
            { id: "grp_s2_ctx", title: "已授权评审依据", x: 30, y: 24, w: 1050, h: 165, color: "#EEF3F7" },
            { id: "grp_s2_cand", title: "候选方案与图片下方评分卡", x: 30, y: 214, w: 1050, h: 560, color: "#FAF8F3" },
          ],
          nodes: [
            { id: `n2_brief_${projectId}`, cardType: "brief", entityId: briefId, x: 54, y: 64, w: 320, collapsed: true, groupId: "grp_s2_ctx" },
          ],
          edges: [],
          createdBy: auth.effectiveUser.id,
          createdAt: now,
          updatedAt: now,
        },
      ],
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    db.projects.unshift(newProject);
    return newProject;
  });

  emitRealtimeEvent({
    type: "projects_changed",
    projectId: created.id,
    actorName: auth.effectiveUser.name,
    summary: `新建项目「${created.name}」`,
  });

  return NextResponse.json({ ok: true, project: created }, { headers: CORS_HEADERS });
}
