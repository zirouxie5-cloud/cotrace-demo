import { EventEmitter } from "events";
import fs from "fs";
import os from "os";
import path from "path";
import { createInitialDatabase, createWalkthroughProject } from "./seed";
import { LEGACY_WALKTHROUGH_ID, SHUANGXI_WALKTHROUGH_ID } from "./shuangxiCase";
import type { DatabaseState, Project, Role, UserAccount } from "./types";

const IS_VERCEL = Boolean(process.env.VERCEL);
const DATA_DIR = process.env.COTRACE_DATA_DIR
  ? path.resolve(process.env.COTRACE_DATA_DIR)
  : IS_VERCEL
    ? path.join(os.tmpdir(), "cotrace-data")
    : path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

function applyEnvAiSettings(db: DatabaseState) {
  const envTextKey = process.env.DEEPSEEK_API_KEY || process.env.AI_API_KEY || "";
  const envVisionKey = process.env.QWEN_VISION_API_KEY || process.env.VISION_API_KEY || "";
  if (envTextKey && !db.aiSettings.apiKey?.trim()) {
    db.aiSettings.mode = (process.env.AI_MODE as "mock" | "real") || "real";
    db.aiSettings.baseUrl =
      process.env.DEEPSEEK_BASE_URL || process.env.AI_BASE_URL || "https://api.deepseek.com/v1";
    db.aiSettings.model = process.env.DEEPSEEK_MODEL || process.env.AI_MODEL || "deepseek-chat";
    db.aiSettings.apiKey = envTextKey.trim();
  }
  if (envVisionKey && !db.aiSettings.visionApiKey?.trim()) {
    db.aiSettings.mode = (process.env.AI_MODE as "mock" | "real") || "real";
    db.aiSettings.visionBaseUrl =
      process.env.QWEN_VISION_BASE_URL ||
      process.env.VISION_BASE_URL ||
      "https://dashscope.aliyuncs.com/compatible-mode/v1";
    db.aiSettings.visionModel =
      process.env.QWEN_VISION_MODEL || process.env.VISION_MODEL || "qwen3-vl-plus";
    db.aiSettings.visionApiKey = envVisionKey.trim();
  }
}

// Global singleton across Next.js hot reloads
const globalForStore = globalThis as unknown as {
  __packflowDb?: DatabaseState;
  __packflowBus?: EventEmitter;
};

export function getRealtimeBus(): EventEmitter {
  if (!globalForStore.__packflowBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(100);
    globalForStore.__packflowBus = emitter;
  }
  return globalForStore.__packflowBus;
}

export interface RealtimeEvent {
  type: "project_updated" | "comment_added" | "ai_settings_updated" | "projects_changed";
  projectId?: string;
  version?: number;
  actorName?: string;
  summary?: string;
  timestamp: string;
}

export function emitRealtimeEvent(event: Omit<RealtimeEvent, "timestamp">) {
  const payload: RealtimeEvent = {
    ...event,
    timestamp: new Date().toISOString(),
  };
  getRealtimeBus().emit("event", payload);
}

function ensureDbLoaded(): DatabaseState {
  if (globalForStore.__packflowDb) {
    return globalForStore.__packflowDb;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, "utf-8");
      const parsed = JSON.parse(raw) as DatabaseState;
      if (parsed && Array.isArray(parsed.projects) && Array.isArray(parsed.users)) {
        // Ensure the clean updated Shuangxi walkthrough exists ONCE without overwriting legacy history.
        if (!parsed.projects.some((p) => p.id === SHUANGXI_WALKTHROUGH_ID)) {
          const legacyIdx = parsed.projects.findIndex((p) => p.id === LEGACY_WALKTHROUGH_ID);
          if (legacyIdx >= 0) {
            const legacy = parsed.projects[legacyIdx];
            const hasLegacyHistory =
              (legacy.options?.length || 0) > 0 ||
              (legacy.reviewSessions?.length || 0) > 0 ||
              (legacy.materials?.length || 0) > 0 ||
              (legacy.references?.length || 0) > 0 ||
              (legacy.briefVersions || []).some((b) => (b.items?.length || 0) > 0);
            if (hasLegacyHistory) {
              // Preserve legacy project intact so old images & comments stay accessible and never mix.
              parsed.projects.push(createWalkthroughProject());
            } else {
              // Legacy entry was completely untouched/empty — upgrade cleanly in place.
              parsed.projects[legacyIdx] = createWalkthroughProject();
            }
          } else {
            parsed.projects.push(createWalkthroughProject());
          }
        }
        applyEnvAiSettings(parsed);
        persistDb(parsed);
        globalForStore.__packflowDb = parsed;
        return parsed;
      }
    }
  } catch {
    // Fall back to fresh seed if unreadable or ephemeral
  }
  const initial = createInitialDatabase();
  applyEnvAiSettings(initial);
  persistDb(initial);
  globalForStore.__packflowDb = initial;
  return initial;
}

export function persistDb(db: DatabaseState) {
  db.updatedAt = new Date().toISOString();
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), "utf-8");
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    // On ephemeral or read-only serverless environments, keep running in-memory safely
    console.warn("[CoTrace Store] Disk persist skipped:", err instanceof Error ? err.message : err);
  }
}

export function getDb(): DatabaseState {
  return ensureDbLoaded();
}

export function resetDb(): DatabaseState {
  const prevAiSettings = globalForStore.__packflowDb?.aiSettings;
  const fresh = createInitialDatabase();
  if (prevAiSettings?.apiKey?.trim() || prevAiSettings?.visionApiKey?.trim()) {
    fresh.aiSettings = structuredClone(prevAiSettings);
  }
  applyEnvAiSettings(fresh);
  persistDb(fresh);
  globalForStore.__packflowDb = fresh;
  emitRealtimeEvent({ type: "projects_changed", summary: "演示数据已重置" });
  return fresh;
}

export function mutateDb<T>(fn: (db: DatabaseState) => T): T {
  const db = ensureDbLoaded();
  const result = fn(db);
  persistDb(db);
  return result;
}

export function getMemberForUser(project: Project, userId: string) {
  return project.members.find((m) => m.userId === userId && !m.revoked);
}

export function canAccessProject(project: Project, user: UserAccount): boolean {
  const member = getMemberForUser(project, user.id);
  return Boolean(member);
}

export function canWriteStage1(project: Project, user: UserAccount): boolean {
  const member = getMemberForUser(project, user.id);
  if (!member || project.status === "archived") return false;
  return member.role === "designer" || member.role === "lead";
}

export function canConfirmDecisions(project: Project, user: UserAccount): boolean {
  const member = getMemberForUser(project, user.id);
  if (!member || project.status === "archived") return false;
  return member.role === "lead";
}

export function canCommentStage2(project: Project, user: UserAccount): boolean {
  const member = getMemberForUser(project, user.id);
  if (!member || project.status === "archived") return false;
  return true;
}

/**
 * PRD 3.2 & 3.3 & 8.1 Server-side Permission Filtering:
 * - Client NEVER sees Stage 1 canvases, internal materials/keywords/concepts,
 *   unsubmitted draft options, internal reviews, or visibility="internal" comments.
 * - Frontend hiding is NOT authorization control; this runs on every API read & AI context build!
 */
export function filterProjectForUser(project: Project, user: UserAccount): Project | null {
  const member = getMemberForUser(project, user.id);
  if (!member) return null;

  const role: Role = member.role;
  if (role !== "client") {
    return structuredClone(project);
  }

  // Client view: strictly Stage 2 authorized snapshots & shared evidence only
  const activeSubs = project.submissions.filter(
    (s) => s.status === "active" && s.allowedRoles.includes("client")
  );
  const allowedOptionIds = new Set(activeSubs.map((s) => s.optionId));
  const allowedConceptIds = new Set(activeSubs.flatMap((s) => s.sharedConceptIds));
  const allowedEvidenceIds = new Set(activeSubs.flatMap((s) => s.sharedEvidenceIds));

  // Include options referenced in review sessions too (for historical frozen rounds)
  for (const rev of project.reviewSessions) {
    for (const snap of rev.optionSnapshots) {
      allowedOptionIds.add(snap.optionId);
    }
  }

  const clone = structuredClone(project);
  clone.briefVersions = clone.briefVersions.map((bv) => ({
    ...bv,
    items: bv.items.filter((i) => i.visibility === "shared"),
  }));
  clone.materials = clone.materials.filter(
    (m) => m.visibility === "shared" || allowedEvidenceIds.has(m.id)
  );
  clone.keywords = clone.keywords.filter((k) => k.visibility === "shared");
  clone.concepts = clone.concepts.filter(
    (c) => c.visibility === "shared" || allowedConceptIds.has(c.id)
  );
  clone.internalReviews = [];
  clone.references = [];
  clone.elements = [];
  clone.visualDirections = clone.visualDirections.filter(
    (d) => d.visibility === "shared" || allowedEvidenceIds.has(d.id)
  );
  clone.creativeTasks = [];
  clone.options = clone.options.filter((o) => allowedOptionIds.has(o.id));
  clone.comments = clone.comments.filter(
    (c) => c.visibility === "shared" && c.stage !== "stage1"
  );
  clone.canvasVersions = clone.canvasVersions.filter((cv) => cv.stage === "stage2");
  return clone;
}
