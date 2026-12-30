import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import {
  canConfirmDecisions,
  emitRealtimeEvent,
  filterProjectForUser,
  getDb,
  mutateDb,
} from "@/lib/store";
import type { ProjectMember, ProjectStatus } from "@/lib/types";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "未登录" }, { status: 401, headers: CORS_HEADERS });
  }
  const { id } = await context.params;
  const project = getDb().projects.find((p) => p.id === id);
  if (!project) {
    return NextResponse.json({ error: "项目不存在" }, { status: 404, headers: CORS_HEADERS });
  }
  const filtered = filterProjectForUser(project, auth.effectiveUser);
  if (!filtered) {
    return NextResponse.json(
      { error: "无权访问该项目（你的访问权限可能已被撤销）" },
      { status: 403, headers: CORS_HEADERS }
    );
  }
  return NextResponse.json({ project: filtered }, { headers: CORS_HEADERS });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "未登录" }, { status: 401, headers: CORS_HEADERS });
  }
  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    description?: string;
    status?: ProjectStatus;
    reopenReason?: string;
    members?: ProjectMember[];
    expectedVersion?: number;
  };

  try {
    const updated = mutateDb((db) => {
      const project = db.projects.find((p) => p.id === id);
      if (!project) throw new Error("NOT_FOUND");
      if (!canConfirmDecisions(project, auth.effectiveUser)) {
        throw new Error("FORBIDDEN:仅项目负责人可修改项目配置、成员权限或状态");
      }
      if (
        typeof body.expectedVersion === "number" &&
        body.expectedVersion !== project.version
      ) {
        throw new Error("CONFLICT:项目已被其他协作者更新，请刷新后重试");
      }
      if (typeof body.name === "string" && body.name.trim()) {
        project.name = body.name.trim();
      }
      if (typeof body.description === "string") {
        project.description = body.description.trim();
      }
      if (body.status) {
        if (project.status === "delivered" && body.status === "in_progress") {
          if (!body.reopenReason?.trim()) {
            throw new Error("BAD_REQUEST:重新开启已交付项目必须填写原因");
          }
          project.reopenReason = body.reopenReason.trim();
        }
        project.status = body.status;
      }
      if (Array.isArray(body.members)) {
        project.members = body.members;
      }
      project.version += 1;
      project.updatedAt = new Date().toISOString();
      return filterProjectForUser(project, auth.effectiveUser);
    });

    emitRealtimeEvent({
      type: "project_updated",
      projectId: id,
      version: updated?.version,
      actorName: auth.effectiveUser.name,
      summary: "更新了项目配置或成员权限",
    });

    return NextResponse.json({ ok: true, project: updated }, { headers: CORS_HEADERS });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "操作失败";
    if (msg === "NOT_FOUND") {
      return NextResponse.json({ error: "项目不存在" }, { status: 404, headers: CORS_HEADERS });
    }
    if (msg.startsWith("FORBIDDEN:")) {
      return NextResponse.json({ error: msg.slice(10) }, { status: 403, headers: CORS_HEADERS });
    }
    if (msg.startsWith("CONFLICT:")) {
      return NextResponse.json({ error: msg.slice(9) }, { status: 409, headers: CORS_HEADERS });
    }
    if (msg.startsWith("BAD_REQUEST:")) {
      return NextResponse.json({ error: msg.slice(12) }, { status: 400, headers: CORS_HEADERS });
    }
    return NextResponse.json({ error: msg }, { status: 500, headers: CORS_HEADERS });
  }
}
