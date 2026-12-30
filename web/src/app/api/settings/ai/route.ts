import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { emitRealtimeEvent, getDb, mutateDb } from "@/lib/store";

export async function GET() {
  const settings = getDb().aiSettings;
  return NextResponse.json({
    mode: settings.mode,
    baseUrl: settings.baseUrl,
    model: settings.model,
    visionModel: settings.visionModel,
    visionBaseUrl: settings.visionBaseUrl || "",
    hasApiKey: Boolean(settings.apiKey?.trim()),
    hasVisionApiKey: Boolean(settings.visionApiKey?.trim()),
    maskedApiKey: settings.apiKey
      ? `${settings.apiKey.slice(0, 5)}••••${settings.apiKey.slice(-4)}`
      : "",
    maskedVisionApiKey: settings.visionApiKey
      ? `${settings.visionApiKey.slice(0, 6)}••••${settings.visionApiKey.slice(-4)}`
      : "",
  });
}

export async function PUT(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    mode?: "mock" | "real";
    baseUrl?: string;
    apiKey?: string;
    model?: string;
    visionModel?: string;
    visionBaseUrl?: string;
    visionApiKey?: string;
  };

  const updated = mutateDb((db) => {
    if (body.mode === "mock" || body.mode === "real") {
      db.aiSettings.mode = body.mode;
    }
    if (typeof body.baseUrl === "string" && body.baseUrl.trim()) {
      db.aiSettings.baseUrl = body.baseUrl.trim();
    }
    if (typeof body.apiKey === "string" && body.apiKey !== "__KEEP__") {
      db.aiSettings.apiKey = body.apiKey.trim();
    }
    if (typeof body.model === "string" && body.model.trim()) {
      db.aiSettings.model = body.model.trim();
    }
    if (typeof body.visionModel === "string" && body.visionModel.trim()) {
      db.aiSettings.visionModel = body.visionModel.trim();
    }
    if (typeof body.visionBaseUrl === "string" && body.visionBaseUrl.trim()) {
      db.aiSettings.visionBaseUrl = body.visionBaseUrl.trim();
    }
    if (typeof body.visionApiKey === "string" && body.visionApiKey !== "__KEEP__") {
      db.aiSettings.visionApiKey = body.visionApiKey.trim();
    }
    return db.aiSettings;
  });

  emitRealtimeEvent({
    type: "ai_settings_updated",
    actorName: auth.effectiveUser.name,
    summary: `AI 模式已切换为 ${updated.mode === "real" ? "真实大模型 API" : "确定性演示引擎"}`,
  });

  return NextResponse.json({
    ok: true,
    mode: updated.mode,
    baseUrl: updated.baseUrl,
    model: updated.model,
    visionModel: updated.visionModel,
    visionBaseUrl: updated.visionBaseUrl || "",
    hasApiKey: Boolean(updated.apiKey?.trim()),
    hasVisionApiKey: Boolean(updated.visionApiKey?.trim()),
  });
}
