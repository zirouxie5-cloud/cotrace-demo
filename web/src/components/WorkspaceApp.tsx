"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  FolderKanban,
  Plus,
  Users,
  Puzzle,
  LogIn,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  Layers,
  GitBranch,
  Scale,
  Sparkles,
  SlidersHorizontal,
  X,
  Upload,
  RotateCcw,
  Copy,
  ShieldCheck,
  Lock,
  ChevronDown,
  ChevronRight,
  Home,
  Keyboard,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react";
import { AiAssistantTab } from "./AiAssistantTab";
import { BriefDetailPanel } from "./BriefDetailPanel";
import { CanvasBoard } from "./CanvasBoard";
import { ProjectHub, type ProjectHubItem } from "./ProjectHub";
import { ShortcutModal } from "./ShortcutModal";
import { Stage1Panel } from "./Stage1Panel";
import { Stage2Panel } from "./Stage2Panel";
import { WALKTHROUGH_STEPS, WalkthroughBar } from "./WalkthroughBar";
import {
  DEFAULT_COMMENT_FILTERS,
  type CommentFilterState,
} from "@/lib/commentFilters";
import {
  SHUANGXI_CONCEPT,
  SHUANGXI_CREATIVE_TASK,
  SHUANGXI_DIRECTION,
  SHUANGXI_MATERIALS,
  SHUANGXI_OPTIONS_V1,
  SHUANGXI_REFERENCES,
  SHUANGXI_V2,
  SHUANGXI_WALKTHROUGH_ID,
  isShuangxiChunchuangOption,
  isShuangxiWalkthroughProject,
} from "@/lib/shuangxiCase";
import {
  ROLE_LABEL_MAP,
  extractPersonName,
  formatRoleFirst,
  sortByRolePriority,
} from "@/lib/roleDisplay";
import type {
  CanvasEdge,
  CanvasGroup,
  CanvasNode,
  CommentItem,
  Project,
  Role,
  StageId,
} from "@/lib/types";

interface SafeUser {
  id: string;
  username: string;
  name: string;
  role: Role;
  title: string;
  avatarColor: string;
  hintPassword?: string;
}

interface ProjectListItem extends ProjectHubItem {
  id: string;
  name: string;
  description: string;
  projectKind?: "showcase" | "walkthrough" | "custom";
  status: string;
  myRole: Role;
  optionCount: number;
  reviewCount: number;
}

const PROJECT_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  in_progress: { label: "进行中", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  pending_final_confirmation: { label: "待最终确认", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  confirmed: { label: "已最终确认", cls: "bg-sky-50 text-sky-800 border-sky-200" },
  delivered: { label: "已交付", cls: "bg-teal-50 text-teal-800 border-teal-200" },
  archived: { label: "已归档只读", cls: "bg-stone-100 text-stone-700 border-stone-300" },
};

export function WorkspaceApp() {
  // Auth & accounts
  const [realUser, setRealUser] = useState<SafeUser | null>(null);
  const [effectiveUser, setEffectiveUser] = useState<SafeUser | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [accounts, setAccounts] = useState<SafeUser[]>([]);
  const [extensionToken, setExtensionToken] = useState<string>("");

  // View mode: Project Hub entry page ("hub") vs interactive project canvas ("workspace")
  const [viewMode, setViewMode] = useState<"hub" | "workspace">("hub");
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [walkthroughStep, setWalkthroughStep] = useState(0);
  const [walkthroughCollapsed, setWalkthroughCollapsed] = useState(false);

  // Projects & active workspace state
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>("");
  const [project, setProject] = useState<Project | null>(null);
  const [stage, setStage] = useState<StageId>("stage2");
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [rightMainMode, setRightMainMode] = useState<"inspector" | "ai">("inspector");
  const [stage2Tab, setStage2Tab] = useState<"scoring" | "discussion" | "consensus" | "actions">("scoring");

  // UI feedback & realtime sync
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [sseConnected, setSseConnected] = useState(false);
  const [toast, setToast] = useState<{ type: "info" | "success" | "error"; text: string } | null>(null);
  const [focusedCriterion, setFocusedCriterion] = useState<{ optionId: string; criterionId: string } | null>(null);
  const [commentFilters, setCommentFilters] = useState<CommentFilterState>(DEFAULT_COMMENT_FILTERS);
  const [focusedCommentId, setFocusedCommentId] = useState<string | null>(null);
  const [pendingConversion, setPendingConversion] = useState<{
    mode: "task" | "rule" | "verify";
    comment: CommentItem;
  } | null>(null);
  const [highlightedOptionId, setHighlightedOptionId] = useState<string | null>(null);
  const [questionOptionId, setQuestionOptionId] = useState<string | null>(null);
  const [canvasVersionsOpen, setCanvasVersionsOpen] = useState(false);

  // AI settings
  const [aiMode, setAiMode] = useState<"mock" | "real">("mock");
  const [aiBaseUrl, setAiBaseUrl] = useState("https://api.openai.com/v1");
  const [aiModel, setAiModel] = useState("gpt-4o-mini");
  const [aiApiKey, setAiApiKey] = useState("");
  const [hasAiKey, setHasAiKey] = useState(false);

  // Modals
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [activeModal, setActiveModal] = useState<{ name: string; data?: any } | null>(null);

  // Modal form states
  const [loginUsername, setLoginUsername] = useState("designer");
  const [loginPassword, setLoginPassword] = useState("123");
  const [newProjName, setNewProjName] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");

  // Stage 1 modal forms
  const [matTitle, setMatTitle] = useState("");
  const [matContent, setMatContent] = useState("");
  const [matUrl, setMatUrl] = useState("");
  const [refTitle, setRefTitle] = useState("");
  const [refImgUrl, setRefImgUrl] = useState("");
  const [refUploading, setRefUploading] = useState(false);
  const [conceptTitle, setConceptTitle] = useState("");
  const [conceptInterp, setConceptInterp] = useState("");
  const [conceptGoals, setConceptGoals] = useState<string[]>([]);
  const [conceptDrafting, setConceptDrafting] = useState(false);
  const [dirTitle, setDirTitle] = useState("");
  const [dirVisual, setDirVisual] = useState("");
  const [dirCraft, setDirCraft] = useState("");
  const [optName, setOptName] = useState("");
  const [optImgUrl, setOptImgUrl] = useState("");
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(true);
  const [rightSidebarOpen, setRightSidebarOpen] = useState(true);
  const [v2OptionId, setV2OptionId] = useState("");
  const [v2ImgUrl, setV2ImgUrl] = useState("");
  const [v2Summary, setV2Summary] = useState("");
  const [v2LinkedTasks, setV2LinkedTasks] = useState<string[]>([]);
  const [showExtensionToken, setShowExtensionToken] = useState(false);
  const [showExtensionSetup, setShowExtensionSetup] = useState(false);
  const [handoffOptionIds, setHandoffOptionIds] = useState<string[]>([]);
  const [handoffShareClient, setHandoffShareClient] = useState(true);

  const showToast = useCallback((text: string, type: "info" | "success" | "error" = "info") => {
    setToast({ text, type });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3600);
  }, []);

  const loadAuth = useCallback(async () => {
    const res = await fetch("/api/auth", { cache: "no-store" });
    const data = await res.json();
    setRealUser(data.realUser);
    setEffectiveUser(data.effectiveUser);
    setIsSimulating(Boolean(data.isSimulating));
    setAccounts(data.accounts || []);
    setExtensionToken(data.extensionToken || "");
    return data.effectiveUser as SafeUser | null;
  }, []);

  const loadAiSettings = useCallback(async () => {
    const res = await fetch("/api/settings/ai", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setAiMode(data.mode || "mock");
      setAiBaseUrl(data.baseUrl || "https://api.openai.com/v1");
      setAiModel(data.model || "gpt-4o-mini");
      setHasAiKey(Boolean(data.hasApiKey));
    }
  }, []);

  const loadProjectsList = useCallback(async () => {
    const res = await fetch("/api/projects", { cache: "no-store" });
    if (!res.ok) {
      setProjects([]);
      return [];
    }
    const data = await res.json();
    const list = (data.projects || []) as ProjectListItem[];
    setProjects(list);
    return list;
  }, []);

  const loadProjectDetail = useCallback(async (id: string) => {
    if (!id) {
      setProject(null);
      return;
    }
    const res = await fetch(`/api/projects/${id}`, { cache: "no-store" });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setProject(null);
      showToast(err.error || "无法访问该项目", "error");
      return;
    }
    const data = await res.json();
    setProject(data.project);
  }, [showToast]);

  const bootstrap = useCallback(async (preferredProjectId?: string) => {
    setLoading(true);
    try {
      const user = await loadAuth();
      await loadAiSettings();
      if (!user) {
        setProject(null);
        setProjects([]);
        setActiveModal({ name: "login" });
        return;
      }
      if (user.role === "client") {
        setStage("stage2");
      }
      const list = await loadProjectsList();
      const targetId =
        preferredProjectId && list.some((p) => p.id === preferredProjectId)
          ? preferredProjectId
          : list[0]?.id || "";
      setActiveProjectId(targetId);
      if (targetId) {
        await loadProjectDetail(targetId);
      } else {
        setProject(null);
      }
    } finally {
      setLoading(false);
    }
  }, [loadAuth, loadAiSettings, loadProjectsList, loadProjectDetail]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  // Real-time SSE listener across browser windows (A3 requirement!)
  useEffect(() => {
    const es = new EventSource("/api/events");
    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as {
          type?: string;
          projectId?: string;
          actorName?: string;
          summary?: string;
        };
        if (msg.type === "projects_changed") {
          loadProjectsList();
        } else if (msg.type === "ai_settings_updated") {
          loadAiSettings();
        } else if (
          (msg.type === "project_updated" || msg.type === "comment_added") &&
          msg.projectId &&
          msg.projectId === activeProjectId
        ) {
          loadProjectDetail(activeProjectId);
          if (msg.summary) {
            showToast(`实时同步：${msg.summary}`, "info");
          }
        }
      } catch {
        // ignore keepalive parse
      }
    };
    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [activeProjectId, loadProjectDetail, loadProjectsList, loadAiSettings, showToast]);

  // Enforce client Stage 2 lock
  useEffect(() => {
    if (effectiveUser?.role === "client" && stage !== "stage2") {
      setStage("stage2");
      setSelectedNodeIds([]);
    }
  }, [effectiveUser?.role, stage]);

  const runProjectAction = useCallback(
    async (type: string, payload: Record<string, unknown> = {}) => {
      if (!project) return null;
      setBusy(true);
      setSaveState("saving");
      try {
        const res = await fetch(`/api/projects/${project.id}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type,
            payload,
            expectedVersion: project.version,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSaveState("error");
          showToast(data.error || "操作失败", "error");
          return null;
        }
        if (data.project) {
          setProject(data.project);
        }
        setSaveState("saved");
        if (data.summary && type !== "update_canvas") {
          showToast(data.summary, "success");
        }
        return data;
      } catch {
        setSaveState("error");
        showToast("网络异常，草稿保留，请点击重试", "error");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [project, showToast]
  );

  // Derived active canvas, review session, rule
  const activeCanvas = useMemo(() => {
    if (!project) return undefined;
    const id = stage === "stage1" ? project.activeStage1CanvasId : project.activeStage2CanvasId;
    return (
      project.canvasVersions.find((cv) => cv.id === id) ||
      project.canvasVersions.find((cv) => cv.stage === stage)
    );
  }, [project, stage]);

  const activeReview = useMemo(() => {
    if (!project) return undefined;
    return (
      project.reviewSessions.find((r) => r.id === project.activeReviewSessionId) ||
      project.reviewSessions[project.reviewSessions.length - 1]
    );
  }, [project]);

  const activeRule = useMemo(() => {
    if (!project || !activeReview) return undefined;
    return project.ruleVersions.find((r) => r.id === activeReview.ruleVersionId);
  }, [project, activeReview]);

  const activeScoreMap = useMemo(() => {
    const map = new Map<
      string,
      { rankEligible: boolean; displayScore: string; rank: number | null; isTied?: boolean }
    >();
    const snap = activeReview?.scoreResultSnapshots.find(
      (s) => s.id === activeReview.activeScoreResultSnapshotId
    );
    if (snap) {
      for (const r of snap.results) {
        map.set(r.optionId, {
          rankEligible: r.computed.rankEligible,
          displayScore: r.computed.displayScore,
          rank: r.computed.rank,
          isTied: r.computed.isTied,
        });
      }
    }
    return map;
  }, [activeReview]);

  const selectedNode = useMemo(() => {
    if (!activeCanvas || selectedNodeIds.length === 0) return undefined;
    return activeCanvas.nodes.find((n) => n.id === selectedNodeIds[0]);
  }, [activeCanvas, selectedNodeIds]);

  const selectedNodesList = useMemo(() => {
    if (!activeCanvas || selectedNodeIds.length === 0) return [];
    return activeCanvas.nodes.filter((n) => selectedNodeIds.includes(n.id));
  }, [activeCanvas, selectedNodeIds]);

  const selectedContextTags = useMemo(() => {
    if (!project || !activeCanvas) return [];
    return selectedNodeIds
      .map((nid) => {
        const node = activeCanvas.nodes.find((n) => n.id === nid);
        if (!node) return null;
        if (node.cardType === "brief")
          return { id: nid, label: "设计需求", cardType: "brief" };
        if (node.cardType === "material") {
          const m = project.materials.find((x) => x.id === node.entityId);
          return { id: nid, label: `资料：${m?.title.slice(0, 14) || "资料"}`, cardType: "material" };
        }
        if (node.cardType === "keyword") {
          const k = project.keywords.find((x) => x.id === node.entityId);
          return { id: nid, label: `关键词：${k?.text || ""}`, cardType: "keyword" };
        }
        if (node.cardType === "concept") {
          const c = project.concepts.find((x) => x.id === node.entityId);
          return { id: nid, label: `概念：${c?.title.slice(0, 12) || ""}`, cardType: "concept" };
        }
        if (node.cardType === "reference") {
          const r = project.references.find((x) => x.id === node.entityId);
          return { id: nid, label: `参考图：${r?.title.slice(0, 12) || ""}`, cardType: "reference" };
        }
        if (node.cardType === "option") {
          const o = project.options.find((x) => x.id === node.entityId);
          return {
            id: nid,
            label: `方案 ${o?.code || ""}：${o?.name.slice(0, 10) || ""}`,
            cardType: "option",
          };
        }
        return { id: nid, label: "画布卡片", cardType: node.cardType };
      })
      .filter(Boolean) as { id: string; label: string; cardType?: string }[];
  }, [project, activeCanvas, selectedNodeIds]);

  const handleUploadImage = async (file: File): Promise<string | null> => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "图片上传失败", "error");
      return null;
    }
    showToast(`图片已上传：${data.originalName}`, "success");
    return data.url as string;
  };

  const handleQuickAction = (action: string, payload?: Record<string, unknown>) => {
    if (action === "open_brief_input") {
      const bNode = activeCanvas?.nodes.find((n) => n.cardType === "brief");
      if (bNode) setSelectedNodeIds([bNode.id]);
      setRightMainMode("inspector");
      setActiveModal({ name: "brief_detail", data: { briefVersionId: project?.activeBriefVersionId } });
    } else if (action === "open_brief_detail") {
      setActiveModal({ name: "brief_detail", data: payload });
    } else if (action === "open_import_material") {
      setActiveModal({ name: "import_material" });
    } else if (action === "open_add_reference") {
      setRefImgUrl("");
      setRefTitle("");
      setActiveModal({ name: "add_reference" });
    } else if (action === "open_combine_concept") {
      setActiveModal({ name: "combine_concept", data: payload });
    } else if (action === "open_internal_review") {
      runProjectAction("start_internal_review", {
        conceptIds: payload?.conceptIds || [],
        purpose: "第一次内部概念方向评审",
      });
    } else if (action === "open_combine_direction") {
      setActiveModal({ name: "combine_direction", data: payload });
    } else if (action === "open_create_task") {
      runProjectAction("create_creative_task", {
        conceptId: project?.concepts.find((c) => c.status === "approved")?.id,
        visualDirectionId: project?.visualDirections[0]?.id,
      });
    } else if (action === "open_import_option") {
      setOptImgUrl("");
      setOptName("");
      setActiveModal({ name: "import_option", data: payload });
    } else if (action === "open_import_option_version") {
      const defOpt = (payload?.optionId as string) || project?.options[0]?.id || "";
      setV2OptionId(defOpt);
      setV2ImgUrl("");
      setV2Summary("");
      setV2LinkedTasks([]);
      setActiveModal({ name: "import_option_version" });
    } else if (action === "open_stage2_handoff") {
      setHandoffOptionIds((payload?.optionIds as string[]) || []);
      setActiveModal({ name: "stage2_handoff" });
    } else if (action === "start_smart_review") {
      const optionIds = (payload?.optionIds as string[]) || [];
      if (optionIds.length === 0) {
        showToast("请先在画布选中至少 1 个候选方案再发起智能评审", "error");
        return;
      }
      runProjectAction("create_review_session", {
        optionIds,
        reuseRuleVersionId: activeRule?.id,
      }).then((res) => {
        if (res?.ok) {
          setRightMainMode("inspector");
          setStage2Tab("scoring");
        }
      });
    } else if (action === "collect_element") {
      runProjectAction("collect_element", payload);
    } else if (action === "update_card_inline") {
      runProjectAction("update_card_inline", payload);
    } else if (action === "create_canvas_version") {
      runProjectAction("create_canvas_version", payload);
    } else if (action === "quick_import_sample_material" && isShuangxiWalkthroughProject(project)) {
      runProjectAction("import_material", {
        title: SHUANGXI_MATERIALS.merged.title,
        sourceTitle: SHUANGXI_MATERIALS.sourceLabel,
        sourceUrl: SHUANGXI_MATERIALS.merged.sourceUrl,
        content: SHUANGXI_MATERIALS.merged.content,
      }).then((res) => {
        if (res?.materialId) {
          setSelectedNodeIds([`n_${res.materialId}`]);
          setRightMainMode("inspector");
        }
      });
    } else if (action === "quick_import_sample_concept" && isShuangxiWalkthroughProject(project)) {
      runProjectAction("create_concept", {
        title: SHUANGXI_CONCEPT.title,
        interpretation: SHUANGXI_CONCEPT.interpretation,
        designGoals: SHUANGXI_CONCEPT.designGoals,
        sourceKeywordIds: project?.keywords.map((k) => k.id) || [],
      }).then((res) => {
        if (res?.conceptId) {
          setSelectedNodeIds([`n_${res.conceptId}`]);
          setRightMainMode("inspector");
        }
      });
    } else if (action === "quick_import_sample_reference" && isShuangxiWalkthroughProject(project)) {
      const pid = project!.id;
      (async () => {
        const addedIds: string[] = [];
        for (const preset of SHUANGXI_REFERENCES) {
          const res = await runProjectAction("add_reference", {
            title: preset.title,
            imageUrl: preset.imageUrl,
            sourceNote: preset.directionNote,
            autoRecognize: false,
          });
          if (res?.referenceId) {
            addedIds.push(res.referenceId as string);
          }
        }
        if (addedIds[0]) {
          setSelectedNodeIds([`n_${addedIds[0]}`]);
          setRightMainMode("inspector");
        }
        if (addedIds.length > 0) {
          showToast(`已放入 ${addedIds.length} 份视觉参考图，正在识别色彩与元素…`, "info");
          for (const refId of addedIds) {
            try {
              const r = await fetch(`/api/projects/${pid}/action`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  type: "retry_reference_recognition",
                  payload: { referenceId: refId },
                }),
              });
              const d = await r.json();
              if (d?.project) setProject(d.project);
            } catch {
              // ignore individual failure
            }
          }
          showToast("4 份视觉参考图色彩与元素分析完成", "success");
        }
      })();
    } else if (action === "quick_import_sample_options" && isShuangxiWalkthroughProject(project)) {
      (async () => {
        const taskRes = await runProjectAction("create_creative_task", {
          title: SHUANGXI_CREATIVE_TASK.title,
          requirements: SHUANGXI_CREATIVE_TASK.requirements,
          constraints: SHUANGXI_CREATIVE_TASK.constraints,
          promptText: SHUANGXI_CREATIVE_TASK.promptText,
          conceptId:
            project?.concepts.find((c) => c.status === "approved")?.id || project?.concepts[0]?.id,
          visualDirectionId: project?.visualDirections[0]?.id,
        });
        const taskId = taskRes?.taskId as string | undefined;
        let firstOptId: string | undefined;
        for (const optPreset of SHUANGXI_OPTIONS_V1) {
          const res = await runProjectAction("import_option", {
            name: optPreset.name,
            imageUrl: optPreset.imageUrl,
            creativeTaskId: taskId,
            sourceNote: optPreset.sourceNote,
            shortlistNote: optPreset.shortlistNote,
          });
          if (!firstOptId && res?.optionId) {
            firstOptId = res.optionId as string;
          }
        }
        if (firstOptId) {
          setSelectedNodeIds([`n_${firstOptId}`]);
          setRightMainMode("inspector");
        }
        showToast("已导入 A 春窗 / B 叠绢 / C 玉兰三套首轮方案，可框选后提交评审", "success");
      })();
    }
  };

  const handleLogin = async (username: string, password: string) => {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login", username, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "登录失败", "error");
      return;
    }
    setActiveModal(null);
    showToast(`已切换真实登录账号：${formatRoleFirst(data.realUser)}`, "success");
    await bootstrap(activeProjectId);
  };

  const handleSimulateRole = async (role: Role | null) => {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "simulate", role }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "切换模拟角色失败", "error");
      return;
    }
    await bootstrap(activeProjectId);
    showToast(
      role ? `已进入答辩角色模拟模式（预览视角：${role}）` : "已退出角色模拟模式",
      "info"
    );
  };

  const handleCreateProject = async () => {
    if (!newProjName.trim()) return;
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newProjName, description: newProjDesc }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "新建项目失败", "error");
      return;
    }
    setNewProjName("");
    setNewProjDesc("");
    setActiveModal(null);
    setStage("stage1");
    setRightMainMode("inspector");
    setViewMode("workspace");
    await bootstrap(data.project.id);
    const s1Canvas = (data.project as Project).canvasVersions.find(
      (c) => c.id === (data.project as Project).activeStage1CanvasId
    );
    const briefNode = s1Canvas?.nodes.find((n) => n.cardType === "brief");
    if (briefNode) setSelectedNodeIds([briefNode.id]);
    showToast(`已创建新项目「${data.project.name}」，请在右侧录入客户需求生成 Brief`, "success");
  };

  const handleOpenProjectFromHub = async (
    projectId: string,
    opts?: {
      stage?: StageId;
      stage2Tab?: "scoring" | "discussion" | "consensus" | "actions";
      rightMode?: "inspector" | "ai";
      selectCardType?: string;
    }
  ) => {
    setActiveProjectId(projectId);
    setSelectedNodeIds([]);
    setViewMode("workspace");
    const targetStage: StageId =
      effectiveUser?.role === "client" ? "stage2" : opts?.stage || "stage1";
    setStage(targetStage);
    if (opts?.stage2Tab) setStage2Tab(opts.stage2Tab);
    if (opts?.rightMode) setRightMainMode(opts.rightMode);
    if (projectId === SHUANGXI_WALKTHROUGH_ID) {
      setWalkthroughStep(0);
      setWalkthroughCollapsed(false);
    }

    const res = await fetch(`/api/projects/${projectId}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const loaded = data.project as Project;
      setProject(loaded);
      const cvId =
        targetStage === "stage1" ? loaded.activeStage1CanvasId : loaded.activeStage2CanvasId;
      const cv = loaded.canvasVersions.find((c) => c.id === cvId);
      if (opts?.selectCardType) {
        const match = cv?.nodes.find((n) => n.cardType === opts.selectCardType);
        if (match) setSelectedNodeIds([match.id]);
      } else if (targetStage === "stage1") {
        // If Brief hasn't been filled yet, auto-select the Brief card so the input panel opens immediately!
        const activeBv = loaded.briefVersions.find((b) => b.id === loaded.activeBriefVersionId);
        if (activeBv && activeBv.items.length === 0) {
          const briefNode = cv?.nodes.find((n) => n.cardType === "brief");
          if (briefNode) {
            setSelectedNodeIds([briefNode.id]);
            setRightMainMode("inspector");
          }
        }
      }
    }
  };

  const handleResetWalkthrough = async () => {
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset_walkthrough" }),
    });
    if (res.ok) {
      const data = await res.json();
      await loadProjectsList();
      if (activeProjectId === SHUANGXI_WALKTHROUGH_ID) {
        setProject(data.project);
        setStage("stage1");
        setWalkthroughStep(0);
        setSelectedNodeIds(["n_shuangxi_brief"]);
        setRightMainMode("inspector");
      }
      showToast("「双喜·春天」演示项目已重置回第 1 步起点", "success");
    }
  };

  // Gently advance the walkthrough hint pill when the user manually completes the current step
  const prevStepDoneRef = React.useRef<boolean>(false);
  const prevStepKeyRef = React.useRef<string>("");
  useEffect(() => {
    if (!isShuangxiWalkthroughProject(project) || !project) return;
    const stepDef = WALKTHROUGH_STEPS[walkthroughStep];
    if (!stepDef) return;
    const key = `${project.id}:${walkthroughStep}`;
    const isNowDone = stepDef.isDone(project);
    if (prevStepKeyRef.current !== key) {
      prevStepKeyRef.current = key;
      prevStepDoneRef.current = isNowDone;
      return;
    }
    if (!prevStepDoneRef.current && isNowDone) {
      prevStepDoneRef.current = true;
      const nextUndone = WALKTHROUGH_STEPS.findIndex(
        (s, idx) => idx > walkthroughStep && !s.isDone(project)
      );
      if (nextUndone !== -1) {
        setWalkthroughStep(nextUndone);
      } else if (walkthroughStep < WALKTHROUGH_STEPS.length - 1) {
        setWalkthroughStep(walkthroughStep + 1);
      }
    }
  }, [project, walkthroughStep]);

  // Fill-only sample presets for the active workflow modal (NEVER auto-submits!)
  const fillSampleForActiveModal = useCallback(
    (presetVariant?: "A" | "B" | "C" | "01" | "02" | "03" | "04" | "part1" | "part2" | "part3" | "merged") => {
      if (!activeModal) return false;
      const isShuangxi = isShuangxiWalkthroughProject(project);
      const isShanlan = project?.id === "proj_shanlan_tea" || project?.projectKind === "showcase";

      if (activeModal.name === "import_material") {
        if (isShuangxi) {
          const picked =
            presetVariant === "part1"
              ? SHUANGXI_MATERIALS.part1
              : presetVariant === "part2"
                ? SHUANGXI_MATERIALS.part2
                : presetVariant === "part3"
                  ? SHUANGXI_MATERIALS.part3
                  : SHUANGXI_MATERIALS.merged;
          setMatTitle(picked.title);
          setMatUrl(picked.sourceUrl);
          setMatContent(picked.content);
        } else {
          setMatTitle("2026 东方冷泡茶货架与礼赠趋势摘录");
          setMatUrl("项目冷泡茶货架观察整理");
          setMatContent(
            "24–35 岁新中产消费者在购买东方冷泡茶礼盒时，偏好「清透宋韵留白」与「哑光再生棉纸触感」，同时希望在 1.5 米商超货架上能一眼看清「3分钟冷水鲜萃」与茶品风味。"
          );
        }
        showToast("已填入示例调研资料，请手动点击下方按钮导入", "info");
        return true;
      }

      if (activeModal.name === "add_reference") {
        if (isShuangxi) {
          let chosen = SHUANGXI_REFERENCES.find((r) => r.key === presetVariant);
          if (!chosen) {
            const existingUrls = new Set((project?.references || []).map((r) => r.imageUrl));
            const currentIdx = SHUANGXI_REFERENCES.findIndex((r) => r.imageUrl === refImgUrl);
            if (currentIdx >= 0) {
              chosen = SHUANGXI_REFERENCES[(currentIdx + 1) % SHUANGXI_REFERENCES.length];
            } else {
              chosen =
                SHUANGXI_REFERENCES.find((r) => !existingUrls.has(r.imageUrl)) ||
                SHUANGXI_REFERENCES[0];
            }
          }
          setRefTitle(chosen.title);
          setRefImgUrl(chosen.imageUrl);
          showToast(`已填入参考图「${chosen.chipLabel}」，请手动点击下方按钮添加`, "info");
          return true;
        }
        if (presetVariant === "B") {
          setRefTitle("视觉参考 · 再生棉纸压凹与折线结构");
          setRefImgUrl("/demo/ref-paper.svg");
        } else {
          setRefTitle("视觉参考 · 宋瓷天青釉色与清透留白");
          setRefImgUrl("/demo/ref-celadon.svg");
        }
        showToast("已填入示例参考图信息，请手动点击下方按钮放入画布", "info");
        return true;
      }

      if (activeModal.name === "combine_concept") {
        if (isShuangxi) {
          setConceptTitle(SHUANGXI_CONCEPT.title);
          setConceptInterp(SHUANGXI_CONCEPT.interpretation);
          setConceptGoals([...SHUANGXI_CONCEPT.designGoals]);
        } else {
          setConceptTitle("山岚冰翠 · 东方清透礼盒");
          setConceptInterp(
            "以大面积宣纸留白搭配山岚冷青釉色带，强化货架 1.5 米识别度与环保轻礼赠质感。"
          );
          setConceptGoals([]);
        }
        showToast("已填入示例概念内容，请手动点击「创建概念」", "info");
        return true;
      }

      if (activeModal.name === "combine_direction") {
        if (isShuangxi) {
          setDirTitle(SHUANGXI_DIRECTION.title);
          setDirVisual(SHUANGXI_DIRECTION.visualNotes);
          setDirCraft(SHUANGXI_DIRECTION.materialCraft);
        } else {
          setDirTitle("宋韵留白 × 肌理棉纸视觉方向");
          setDirVisual(
            "大面积宣纸白留白 + 低饱和青柚天青腰封 + 细衬线立式品名字标与哑金细线点缀"
          );
          setDirCraft(
            "350g FSC 可回收再生棉纸 + 单色无墨压凹，禁止塑料覆膜，一体式卡纸内托"
          );
        }
        showToast("已填入示例设计方向，请手动点击「组合为设计方向卡」", "info");
        return true;
      }

      if (activeModal.name === "import_option") {
        if (isShuangxi) {
          let chosen = SHUANGXI_OPTIONS_V1.find((o) => o.code === presetVariant);
          if (!chosen) {
            const existingNames = new Set((project?.options || []).map((o) => o.name));
            const existingUrls = new Set(
              (project?.options || []).flatMap((o) => o.versions.map((v) => v.imageUrl))
            );
            chosen =
              SHUANGXI_OPTIONS_V1.find(
                (o) => !existingNames.has(o.name) && !existingUrls.has(o.imageUrl)
              ) || SHUANGXI_OPTIONS_V1[(project?.options.length || 0) % SHUANGXI_OPTIONS_V1.length];
          }
          setOptName(chosen.name);
          setOptImgUrl(chosen.imageUrl);
          showToast(`已填入示例方案「${chosen.name}」，请手动点击下方按钮添加`, "info");
          return true;
        }
        const existingCount = project?.options.length || 0;
        const pick =
          presetVariant === "A" || presetVariant === "B" || presetVariant === "C"
            ? presetVariant
            : existingCount === 0
              ? "A"
              : existingCount === 1
                ? "B"
                : "C";
        if (pick === "A") {
          setOptName("「素瓷折扇」极简东方礼盒");
          setOptImgUrl("/demo/option-a-v1.svg");
        } else if (pick === "B") {
          setOptName("「青峦透窗」自然插画盒");
          setOptImgUrl("/demo/option-b-v1.svg");
        } else {
          setOptName("「浮光透明罐」轻盈冷萃瓶");
          setOptImgUrl("/demo/option-c-v1.svg");
        }
        showToast(`已填入示例方案 ${pick}，请手动点击下方按钮导入`, "info");
        return true;
      }

      if (activeModal.name === "import_option_version") {
        const targetOpt = project?.options.find((o) => o.id === v2OptionId) || project?.options[0];
        if (isShuangxi) {
          if (!isShuangxiChunchuangOption(project, targetOpt)) {
            setV2ImgUrl("");
            setV2Summary("");
            setV2LinkedTasks([]);
            showToast(SHUANGXI_V2.noSampleMessage, "info");
            return true;
          }
          setV2ImgUrl(SHUANGXI_V2.imageUrl);
          setV2Summary(SHUANGXI_V2.changeSummary);
          const matchingTasks = (project?.revisionTasks || [])
            .filter((t) => t.optionId === targetOpt?.id)
            .map((t) => t.id);
          if (matchingTasks.length > 0) {
            setV2LinkedTasks(matchingTasks);
          }
          showToast("已填入「A 春窗」V2 示例图与说明，请核对后再上传", "info");
          return true;
        }
        if (isShanlan && targetOpt?.code === "A" && /素瓷/.test(targetOpt.name)) {
          setV2ImgUrl("/demo/option-a-v2.svg");
          setV2Summary(
            "依据首轮评审与修改任务：放大正面腰封品类与「3分钟冰萃·0糖」卖点字号，并将内托改为单材质一体可回收卡纸结构。"
          );
          showToast("已填入当前案例示例图与说明，请核对后再上传", "info");
          return true;
        }
        setV2ImgUrl("");
        setV2Summary("");
        setV2LinkedTasks([]);
        showToast(SHUANGXI_V2.noSampleMessage, "info");
        return true;
      }

      return false;
    },
    [activeModal, project, refImgUrl, showToast, v2OptionId]
  );

  // Global Shortcuts: "?" for shortcut sheet, Alt+F to fill sample into active modal (never submits!),
  // and Alt+1..8 / Alt+Arrow / Alt+G for switching walkthrough step hint
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Alt+F works even while focused inside an input/textarea of an open workflow modal!
      if (e.altKey && e.key.toLowerCase() === "f" && activeModal) {
        if (fillSampleForActiveModal()) {
          e.preventDefault();
          return;
        }
      }

      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (typing) return;

      if (e.key === "?" || (e.shiftKey && e.code === "Slash")) {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }

      if (viewMode === "workspace" && isShuangxiWalkthroughProject(project) && e.altKey) {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          setWalkthroughStep((s) => {
            const next = Math.min(WALKTHROUGH_STEPS.length - 1, s + 1);
            setStage(WALKTHROUGH_STEPS[next].stage);
            return next;
          });
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          setWalkthroughStep((s) => {
            const prev = Math.max(0, s - 1);
            setStage(WALKTHROUGH_STEPS[prev].stage);
            return prev;
          });
        } else if (e.key.toLowerCase() === "g") {
          e.preventDefault();
          setWalkthroughCollapsed((v) => !v);
        } else if (e.key >= "1" && e.key <= "8") {
          e.preventDefault();
          const idx = Number(e.key) - 1;
          setWalkthroughStep(idx);
          setStage(WALKTHROUGH_STEPS[idx].stage);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeModal, fillSampleForActiveModal, project?.projectKind, viewMode]);

  const handleResetDemo = async () => {
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset_demo" }),
    });
    if (res.ok) {
      await bootstrap();
      showToast("演示项目数据已恢复初始基线", "success");
    }
  };

  const handleSaveAiSettings = async () => {
    const res = await fetch("/api/settings/ai", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: aiMode,
        baseUrl: aiBaseUrl,
        model: aiModel,
        apiKey: aiApiKey ? aiApiKey : "__KEEP__",
      }),
    });
    if (res.ok) {
      setAiApiKey("");
      await loadAiSettings();
      setActiveModal(null);
      showToast(
        `AI 引擎设置已保存（当前：${aiMode === "real" ? "真实大模型 API" : "确定性演示引擎"}）`,
        "success"
      );
    }
  };

  if (loading && !project && !activeModal) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[#F3F2EE] text-sm text-[#668A78]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/cotrace-logo.svg"
          alt="CoTrace 合序"
          className="h-9 w-auto object-contain"
        />
        <span className="text-xs text-[#668A78]">正在加载 AI 辅助设计评审与共创平台…</span>
      </div>
    );
  }

  const statusMeta = project ? PROJECT_STATUS_LABEL[project.status] : null;
  const stageCanvases = (project?.canvasVersions || []).filter((cv) => cv.stage === stage);

  // Render Project Entry Hub ("hub") with shared modals & toast
  if (viewMode === "hub") {
    return (
      <>
        <ProjectHub
          user={effectiveUser}
          projects={projects}
          onOpenProject={handleOpenProjectFromHub}
          onCreateNewProject={() => setActiveModal({ name: "new_project" })}
          onResetWalkthrough={handleResetWalkthrough}
          onOpenLogin={() => setActiveModal({ name: "login" })}
          onOpenExtensionGuide={() => {
            setShowExtensionToken(false);
            setShowExtensionSetup(false);
            setActiveModal({ name: "extension_guide" });
          }}
          onOpenShortcuts={() => setShowShortcuts(true)}
        />
        {showShortcuts && <ShortcutModal onClose={() => setShowShortcuts(false)} />}
        {toast && (
          <div
            className={`fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-xs font-medium text-white shadow-lg ${
              toast.type === "error"
                ? "bg-rose-700"
                : toast.type === "success"
                  ? "bg-[#285C50]"
                  : "bg-[#25302C]"
            }`}
          >
            {toast.type === "error" ? (
              <AlertCircle className="h-3.5 w-3.5" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            {toast.text}
          </div>
        )}
        {activeModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
            onClick={() => setActiveModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#DFDBD2] bg-[#FFFEFA] p-5 shadow-2xl"
            >
              <div className="mb-3 flex items-center justify-between border-b border-[#EFECE4] pb-2.5">
                <h3 className="text-sm font-bold text-[#25302C]">
                  {activeModal.name === "login" && "多角色账号登录与实时协同测试"}
                  {activeModal.name === "new_project" && "新建项目"}
                  {activeModal.name === "extension_guide" && "连接网页采集插件"}
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="rounded-lg p-1 text-[#6B706C] hover:bg-[#F3F1EC]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {activeModal.name === "login" && (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-col items-center justify-center rounded-xl border border-[#B9D2C1]/60 bg-[#F3F2EE]/70 px-4 py-3 text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/brand/cotrace-logo.svg"
                      alt="CoTrace 合序"
                      className="h-8 w-auto object-contain"
                    />
                    <span className="mt-1 text-[11px] text-[#668A78]">
                      AI 辅助设计评审与共创平台
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {sortByRolePriority(accounts).map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => handleLogin(acc.username, "123")}
                        className={`rounded-xl border p-2.5 text-left transition hover:border-[#285C50] ${
                          realUser?.id === acc.id
                            ? "border-[#285C50] bg-[#EDF5F1]/60"
                            : "border-[#E5E1D8] bg-[#FAF9F6]"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-bold text-[#25302C]">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: acc.avatarColor }}
                          />
                          {formatRoleFirst(acc)}
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-[#666C68]">
                          账号：{acc.username} / 密码：123
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {activeModal.name === "new_project" && (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block font-semibold">项目名称（必填）</label>
                    <input
                      value={newProjName}
                      onChange={(e) => setNewProjName(e.target.value)}
                      placeholder="例如：松风白茶 · 便携挂耳冷泡礼盒包装"
                      className="w-full rounded-lg border border-[#DAD5C9] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">项目简介（选填）</label>
                    <textarea
                      rows={3}
                      value={newProjDesc}
                      onChange={(e) => setNewProjDesc(e.target.value)}
                      placeholder="简要描述产品品类、目标场景与设计范围…"
                      className="w-full rounded-lg border border-[#DAD5C9] p-2.5"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!newProjName.trim()}
                    onClick={handleCreateProject}
                    className="w-full rounded-lg bg-[#285C50] py-2 font-semibold text-white hover:bg-[#1F4A40] disabled:opacity-45"
                  >
                    创建并打开画布
                  </button>
                </div>
              )}
              {activeModal.name === "extension_guide" && (
                <div className="space-y-3 text-xs">
                  <div className="rounded-xl border border-[#B9D2C1] bg-[#EDF5F1]/80 p-3 text-[#214B3E]">
                    <div className="font-semibold">在外部网页划词采集，直接同步到设计画布</div>
                    <p className="mt-1 text-[11px] text-[#355A4E]">
                      连接后请先进入目标项目，采集的调研资料会自动同步到当前打开的项目画布。
                    </p>
                  </div>

                  <div>
                    <div className="mb-1.5 font-semibold text-[#25302C]">插件连接码</div>
                    <div className="flex items-center gap-2 rounded-lg border border-[#DAD5C9] bg-[#FAF9F6] p-2.5">
                      <code className="flex-1 truncate font-mono text-[11px] font-semibold text-[#25302C]">
                        {showExtensionToken
                          ? extensionToken || "ext_demo_designer_token"
                          : "••••••••••••••••••••••"}
                      </code>
                      <button
                        type="button"
                        onClick={() => setShowExtensionToken((v) => !v)}
                        className="inline-flex items-center gap-1 rounded border border-[#D8D3C8] bg-white px-2 py-1 text-[10.5px] text-[#4C524E] hover:bg-[#F3F1EC]"
                        title={showExtensionToken ? "隐藏连接码" : "显示连接码"}
                      >
                        {showExtensionToken ? (
                          <EyeOff className="h-3 w-3" />
                        ) : (
                          <Eye className="h-3 w-3" />
                        )}
                        {showExtensionToken ? "隐藏" : "显示"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(
                            extensionToken || "ext_demo_designer_token"
                          );
                          showToast("已复制连接码", "success");
                        }}
                        className="inline-flex items-center gap-1 rounded bg-[#285C50] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1F4A40]"
                      >
                        <Copy className="h-3 w-3" />
                        复制连接码
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#E5E1D8] bg-[#FAF9F6]">
                    <button
                      type="button"
                      onClick={() => setShowExtensionSetup((v) => !v)}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-medium text-[#3C423F]"
                    >
                      <span>首次安装与手动配置（高级）</span>
                      {showExtensionSetup ? (
                        <ChevronDown className="h-3.5 w-3.5 text-[#7A807C]" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-[#7A807C]" />
                      )}
                    </button>
                    {showExtensionSetup && (
                      <ol className="list-decimal space-y-1.5 border-t border-[#EAE6DD] px-7 py-2.5 text-[11px] leading-relaxed text-[#4C524E]">
                        <li>
                          在 Chrome 打开 <code className="rounded bg-white px-1">chrome://extensions</code> 并开启右上角「开发者模式」。
                        </li>
                        <li>
                          点击「加载已解压的扩展程序」，选择项目目录下的 <code className="rounded bg-white px-1">chrome-extension</code> 文件夹。
                        </li>
                        <li>
                          点击浏览器右上角插件图标，填入服务地址 <code className="rounded bg-white px-1">http://localhost:3000</code> 并粘贴上方连接码即可。
                        </li>
                      </ol>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F3F2EE] text-[#25302C]">
      {/* ==================== TOP HEADER BAR (64px height) ==================== */}
      <header className="z-30 flex h-16 shrink-0 items-center justify-between border-b border-[#DFDBD2] bg-[#FFFEFA] px-4 shadow-2xs">
        {/* Left: CoTrace 合序 Brand Area + Project Switcher */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setViewMode("hub")}
            className="flex shrink-0 items-center rounded-lg px-1 py-1 text-left transition hover:bg-[#F3F2EE]"
            title="返回 CoTrace 合序 · 项目空间"
          >
            <div className="flex items-center gap-[10px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/cotrace-icon.svg"
                alt="CoTrace 合序"
                width={32}
                height={32}
                className="h-8 w-8 shrink-0"
              />
              <span className="whitespace-nowrap text-[16px] font-semibold tracking-tight text-[#25302C]">
                CoTrace 合序
              </span>
            </div>
            <span className="mx-2.5 hidden h-4 w-px bg-[#B9D2C1] xl:inline-block" />
            <span className="hidden whitespace-nowrap text-[13px] text-[#668A78] xl:inline">
              设计评审与共创
            </span>
          </button>

          <div className="h-5 w-px shrink-0 bg-[#E5E1D8]" />

          <div className="flex min-w-0 items-center gap-1.5">
            <FolderKanban className="h-3.5 w-3.5 shrink-0 text-[#668A78]" />
            <select
              value={activeProjectId}
              onChange={(e) => {
                setActiveProjectId(e.target.value);
                setSelectedNodeIds([]);
                loadProjectDetail(e.target.value);
              }}
              className="max-w-[195px] truncate rounded-lg border border-[#E2DDD4] bg-[#F3F2EE]/60 px-2 py-1 text-xs font-semibold text-[#25302C] outline-none focus:border-[#285C50]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {effectiveUser?.role !== "client" && (
              <button
                type="button"
                onClick={() => setActiveModal({ name: "new_project" })}
                className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-[#DFDBD2] bg-[#FFFEFA] px-2 py-1 text-[11px] font-medium text-[#25302C] hover:border-[#B9D2C1] hover:bg-[#F3F2EE]"
                title="新建项目"
              >
                <Plus className="h-3.5 w-3.5 text-[#285C50]" />
                新建项目
              </button>
            )}
          </div>

          {statusMeta && project?.status !== "in_progress" && (
            <span className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold 2xl:inline-block ${statusMeta.cls}`}>
              {statusMeta.label}
            </span>
          )}
        </div>

        {/* Center: Dual Stage Tabs (PRD 4.2) */}
        <div className="flex items-center rounded-xl border border-[#E2DDD4] bg-[#F5F3EE] p-0.5">
          <button
            type="button"
            disabled={effectiveUser?.role === "client"}
            onClick={() => {
              setStage("stage1");
              setSelectedNodeIds([]);
            }}
            title={
              effectiveUser?.role === "client"
                ? "客户视角默认仅查看阶段二已共享的候选方案与评审内容"
                : "切换至阶段一：内部设计探索与概念评审"
            }
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition ${
              stage === "stage1"
                ? "bg-white text-[#285C50] shadow-xs"
                : "text-[#656C68] hover:text-[#25302C]"
            } disabled:cursor-not-allowed disabled:opacity-40`}
          >
            {effectiveUser?.role === "client" && <Lock className="h-3 w-3" />}
            阶段一 · 内部探索与评审
          </button>
          <button
            type="button"
            onClick={() => {
              setStage("stage2");
              setSelectedNodeIds([]);
            }}
            className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
              stage === "stage2"
                ? "bg-white text-[#27496D] shadow-xs"
                : "text-[#656C68] hover:text-[#25302C]"
            }`}
          >
            阶段二 · 多方协同评审
          </button>
        </div>

        {/* Right: Sync, Extension, AI Settings, Members, Account & Simulation */}
        <div className="flex items-center gap-1.5">
          <span
            className="hidden items-center gap-1 px-1 text-[10.5px] text-[#7A807C] lg:inline-flex"
            title={sseConnected ? "多窗口实时同步已连接" : "正在重连实时同步"}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                saveState === "saving"
                  ? "bg-amber-400 animate-pulse"
                  : sseConnected
                    ? "bg-emerald-500"
                    : "bg-stone-300"
              }`}
            />
            {saveState === "saving" ? "保存中" : null}
          </span>

          {stage === "stage1" && (
            <button
              type="button"
              onClick={() => {
                setShowExtensionToken(false);
                setShowExtensionSetup(false);
                setActiveModal({ name: "extension_guide" });
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2DDD4] px-2 py-1 text-[11px] font-medium text-[#3C423F] hover:bg-[#F4F2EC]"
              title="连接网页采集插件"
            >
              <Puzzle className="h-3.5 w-3.5 text-[#27496D]" />
              <span className="hidden xl:inline">采集插件</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveModal({ name: "members" })}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2DDD4] px-2 py-1 text-[11px] font-medium text-[#3C423F] hover:bg-[#F4F2EC]"
            title="成员、角色与可见权限管理"
          >
            <Users className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">成员</span>
          </button>

          {/* Role Simulation Quick Dropdown (subtle neutral unless actively simulating!) */}
          {realUser && (realUser.role === "designer" || realUser.role === "lead") && (
            <select
              value={isSimulating && effectiveUser ? effectiveUser.role : ""}
              onChange={(e) =>
                handleSimulateRole((e.target.value || null) as Role | null)
              }
              title="答辩演示快捷视角切换（真实协作请开多窗口登录不同账号）"
              className={`rounded-lg border px-2 py-1 text-[11px] font-medium outline-none transition ${
                isSimulating
                  ? "border-amber-300 bg-amber-50 text-amber-900"
                  : "border-[#E2DDD4] bg-[#FAF9F6] text-[#5B625E] hover:border-[#CFCAC0]"
              }`}
            >
              <option value="">本人视角</option>
              <option value="designer">预览：设计师</option>
              <option value="lead">预览：负责人</option>
              <option value="marketer">预览：市场</option>
              <option value="client">预览：客户</option>
            </select>
          )}

          {/* Account / Multi-Window Login trigger */}
          <button
            type="button"
            onClick={() => setActiveModal({ name: "login" })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#25302C] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#323835]"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: effectiveUser?.avatarColor || "#4E9A7F" }}
            />
            <span className="max-w-[140px] truncate">
              {effectiveUser ? formatRoleFirst(effectiveUser) : "登录"}
            </span>
            <LogIn className="h-3 w-3 opacity-80" />
          </button>
        </div>
      </header>

      {/* Pure-Text Minimalist Step Hint Pill (NO auto-execution; all steps performed manually) */}
      {isShuangxiWalkthroughProject(project) && project && (
        <WalkthroughBar
          project={project}
          currentStepIndex={walkthroughStep}
          collapsed={walkthroughCollapsed}
          onSelectStep={(idx) => {
            setWalkthroughStep(idx);
            const targetStage = WALKTHROUGH_STEPS[idx]?.stage;
            if (targetStage && effectiveUser?.role !== "client") {
              setStage(targetStage);
            }
          }}
          onToggleCollapse={() => setWalkthroughCollapsed((v) => !v)}
          onResetWalkthrough={handleResetWalkthrough}
        />
      )}

      {/* ==================== MAIN 3-PANE WORKSPACE (with collapsible sidebars for 1280px screens — #07!) ==================== */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT SIDEBAR: Clean, Low-Noise Navigation */}
        {leftSidebarOpen ? (
        <aside className="flex w-[218px] shrink-0 flex-col border-r border-[#DFDBD2] bg-[#FFFEFA]">
          <div className="flex items-center justify-between border-b border-[#EFECE4] px-3 py-1.5 text-[11px] text-[#666C68]">
            <span className="font-semibold text-[#25302C]">
              {stage === "stage1" ? "探索导航" : "评审导航"}
            </span>
            <button
              type="button"
              onClick={() => setLeftSidebarOpen(false)}
              className="rounded p-1 text-[#757B77] hover:bg-[#F3F2EE] hover:text-[#25302C]"
              title="收起左侧栏，扩大画布视野"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto p-3 text-xs">
            {/* Helper sections rendered in stage-appropriate order */}
            {(() => {
              const showCanvasSection = stage === "stage1" || stageCanvases.length > 1;
              const showCanvasExpanded =
                stage === "stage1" || canvasVersionsOpen || stageCanvases.length > 1;

              const reviewRoundsSection = (
                <div key="rounds">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-1 text-[11px] font-bold text-[#25302C]">
                      <Scale className="h-3.5 w-3.5 text-amber-700" />
                      评审轮次
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {(project?.reviewSessions || []).map((rev) => {
                      const isActive = rev.id === activeReview?.id;
                      const roundDisplay = rev.code.replace(/^R(\d+)$/i, "第 $1 轮");
                      return (
                        <button
                          key={rev.id}
                          type="button"
                          onClick={() => {
                            setStage("stage2");
                            runProjectAction("switch_review_session", { reviewSessionId: rev.id });
                          }}
                          className={`w-full rounded-lg border p-2 text-left text-[11px] transition ${
                            isActive
                              ? "border-[#27496D] bg-sky-50/60"
                              : "border-[#ECE8DF] bg-[#FAF9F6] hover:border-[#C8CFD6]"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[#25302C]">
                              {roundDisplay}评审
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9.5px] font-medium ${
                                rev.status === "closed"
                                  ? "bg-stone-200 text-stone-700"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {rev.status === "closed" ? "已结束" : "进行中"}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-[10px] text-[#666C68]">
                            {rev.optionSnapshots.length} 个参评方案
                            {rev.scoreResultSnapshots.length > 0 ? " · 已评分" : " · 待评分"}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );

              const optionsSection = (
                <div key="options" className="border-t border-[#EFECE4] pt-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-1 text-[11px] font-bold text-[#25302C]">
                      <GitBranch className="h-3.5 w-3.5 text-[#27496D]" />
                      候选方案
                    </span>
                    {stage === "stage1" && effectiveUser?.role !== "client" && (
                      <button
                        type="button"
                        onClick={() => handleQuickAction("open_import_option_version")}
                        className="rounded px-1.5 py-0.5 text-[10px] font-medium text-[#27496D] hover:bg-sky-50"
                        title="上传某个方案的新修改版本"
                      >
                        + 传新版
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {(project?.options || []).map((opt) => {
                      const reviewSnap = activeReview?.optionSnapshots.find(
                        (s) => s.optionId === opt.id
                      );
                      const inCurrentCanvas = Boolean(
                        activeCanvas?.nodes.some(
                          (n) => n.cardType === "option" && n.entityId === opt.id
                        )
                      );
                      const isInStage2Round = Boolean(reviewSnap && !reviewSnap.withdrawn);
                      const scoreInfo = activeScoreMap.get(opt.id);
                      const isNotInRound = stage === "stage2" && !reviewSnap;
                      const isSelectedOnCanvas = Boolean(
                        activeCanvas?.nodes.some(
                          (n) =>
                            n.cardType === "option" &&
                            n.entityId === opt.id &&
                            selectedNodeIds.includes(n.id)
                        )
                      );

                      return (
                        <div
                          key={opt.id}
                          className={`rounded-lg border p-2 text-[11px] transition ${
                            isSelectedOnCanvas || highlightedOptionId === opt.id
                              ? "border-[#285C50] bg-[#EDF5F1]/60"
                              : isNotInRound
                                ? "border-dashed border-[#DFDBD2] bg-[#FAF9F6]/60 opacity-70"
                                : "border-[#ECE8DF] bg-[#FAF9F6] hover:border-[#CFCAC0]"
                          }`}
                          title={
                            isNotInRound
                              ? "该方案仅在阶段一草稿中，尚未提交至当前评审轮次"
                              : "点击定位画布中的该方案"
                          }
                        >
                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (isNotInRound) {
                                  showToast(
                                    `方案 ${opt.code} 尚未提交至阶段二，仅存在于阶段一画布`,
                                    "info"
                                  );
                                  return;
                                }
                                const node = activeCanvas?.nodes.find(
                                  (n) => n.cardType === "option" && n.entityId === opt.id
                                );
                                if (node) setSelectedNodeIds([node.id]);
                                setHighlightedOptionId(opt.id);
                                setTimeout(() => setHighlightedOptionId(null), 2000);
                              }}
                              className="truncate text-left font-semibold text-[#25302C] hover:text-[#285C50]"
                            >
                              方案 {opt.code} · {opt.name}
                            </button>
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1">
                            <div className="flex flex-wrap items-center gap-1">
                              {opt.versions.length > 1 && (
                                <>
                                  {opt.versions.map((v) => (
                                    <span
                                      key={v.id}
                                      className={`rounded px-1.5 py-0.5 text-[9.5px] font-medium ${
                                        v.id === opt.currentVersionId
                                          ? isNotInRound
                                            ? "bg-stone-300 text-stone-700"
                                            : "bg-[#25302C] text-white"
                                          : "border border-[#DFDBD2] bg-white text-[#5B625E]"
                                      }`}
                                    >
                                      {v.label}
                                    </span>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveModal({
                                        name: "compare_versions",
                                        data: { optionId: opt.id },
                                      })
                                    }
                                    className="rounded bg-sky-50 px-1.5 py-0.5 text-[9.5px] font-medium text-sky-800 hover:bg-sky-100"
                                  >
                                    对比
                                  </button>
                                </>
                              )}
                            </div>

                            {/* Clear status pill explaining why A/B/C are on canvas and D is not */}
                            {stage === "stage2" ? (
                              isNotInRound ? (
                                <span className="rounded bg-stone-200/80 px-1.5 py-0.5 text-[9.5px] font-medium text-stone-600">
                                  未入围本轮
                                </span>
                              ) : reviewSnap?.withdrawn ? (
                                <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[9.5px] text-stone-600">
                                  已撤回
                                </span>
                              ) : scoreInfo ? (
                                scoreInfo.rankEligible ? (
                                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-800">
                                    {scoreInfo.rank ? `#${scoreInfo.rank} · ` : ""}
                                    {scoreInfo.displayScore}分
                                  </span>
                                ) : (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-800">
                                    待验证
                                  </span>
                                )
                              ) : isInStage2Round ? (
                                <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[9.5px] text-sky-800">
                                  参评中
                                </span>
                              ) : null
                            ) : (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9.5px] ${
                                  opt.status === "submitted" || opt.status === "confirmed"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : inCurrentCanvas
                                      ? "bg-stone-100 text-stone-600"
                                      : "bg-stone-100 text-stone-500"
                                }`}
                              >
                                {opt.status === "confirmed"
                                  ? "已定稿"
                                  : opt.status === "submitted"
                                    ? "已送审"
                                    : "初筛草稿"}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );

              const canvasVersionsSection = showCanvasSection ? (
                <div
                  key="canvas-versions"
                  className={stage === "stage2" ? "border-t border-[#EFECE4] pt-3" : ""}
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setCanvasVersionsOpen((v) => !v)}
                      className="flex items-center gap-1 text-[11px] font-bold text-[#25302C] hover:text-[#285C50]"
                    >
                      {stage === "stage2" &&
                        (showCanvasExpanded ? (
                          <ChevronDown className="h-3 w-3 text-[#7A807C]" />
                        ) : (
                          <ChevronRight className="h-3 w-3 text-[#7A807C]" />
                        ))}
                      <Layers className="h-3.5 w-3.5 text-[#285C50]" />
                      画布布局版本
                    </button>
                    {effectiveUser?.role !== "client" && (
                      <button
                        type="button"
                        onClick={() =>
                          runProjectAction("create_canvas_version", {
                            stage,
                            freezePrevious: true,
                          })
                        }
                        className="rounded px-1.5 py-0.5 text-[10px] font-medium text-[#285C50] hover:bg-[#EDF5F1]"
                        title="保存当前画布快照并新建可编辑布局"
                      >
                        + 存快照
                      </button>
                    )}
                  </div>
                  {showCanvasExpanded && (
                    <div className="space-y-1">
                      {stageCanvases.map((cv) => {
                        const isActive = cv.id === activeCanvas?.id;
                        return (
                          <button
                            key={cv.id}
                            type="button"
                            onClick={() =>
                              runProjectAction("switch_canvas_version", { canvasVersionId: cv.id })
                            }
                            className={`flex w-full items-center justify-between rounded-lg border px-2 py-1.5 text-left text-[11px] transition ${
                              isActive
                                ? "border-[#285C50] bg-[#EDF5F1]/70 font-semibold text-[#25302C]"
                                : "border-transparent bg-[#FAF9F6] text-[#4C524E] hover:border-[#DFDBD2]"
                            }`}
                          >
                            <span className="truncate">{cv.name}</span>
                            <span
                              className={`shrink-0 rounded px-1 text-[9.5px] ${
                                cv.status === "frozen"
                                  ? "bg-stone-200 text-stone-700"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {cv.status === "frozen" ? "历史只读" : "当前编辑"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null;

              return stage === "stage2"
                ? [reviewRoundsSection, optionsSection, canvasVersionsSection]
                : [canvasVersionsSection, optionsSection, reviewRoundsSection];
            })()}
          </div>

          {/* Demo Reset footer */}
          <div className="border-t border-[#EFECE4] p-2.5">
            <button
              type="button"
              onClick={handleResetDemo}
              className="flex w-full items-center justify-center gap-1 rounded-lg border border-[#E2DDD4] py-1.5 text-[11px] text-[#5B625E] hover:bg-[#F4F2EC]"
            >
              <RotateCcw className="h-3 w-3" />
              重置演示数据
            </button>
          </div>
        </aside>
        ) : (
          <button
            type="button"
            onClick={() => setLeftSidebarOpen(true)}
            className="absolute top-3 left-3 z-30 inline-flex items-center gap-1 rounded-full border border-[#DAD5C9] bg-[#FFFEFA]/95 px-2.5 py-1.5 text-[11px] font-medium text-[#25302C] shadow-sm backdrop-blur-xs hover:border-[#285C50]"
            title="展开左侧栏"
          >
            <PanelLeftOpen className="h-3.5 w-3.5 text-[#285C50]" />
            <span>导航</span>
          </button>
        )}

        {/* CENTER: INTERACTIVE 2D DUAL-STAGE CANVAS */}
        <main className="relative min-w-0 flex-1 overflow-hidden">
          {project ? (
            <CanvasBoard
              project={project}
              stage={stage}
              canvasVersion={activeCanvas}
              activeReview={activeReview}
              activeRule={activeRule}
              userRole={effectiveUser?.role || "designer"}
              selectedNodeIds={selectedNodeIds}
              onSelectNodes={setSelectedNodeIds}
              onSaveCanvas={(update: {
                nodes?: CanvasNode[];
                edges?: CanvasEdge[];
                groups?: CanvasGroup[];
              }) => {
                if (!activeCanvas) return;
                runProjectAction("update_canvas", {
                  stage,
                  canvasVersionId: activeCanvas.id,
                  ...(update.nodes ? { nodes: update.nodes } : {}),
                  ...(update.edges ? { edges: update.edges } : {}),
                  ...(update.groups ? { groups: update.groups } : {}),
                });
              }}
              onQuickAction={handleQuickAction}
              onClickCriterion={(optionId, criterionId) => {
                setFocusedCriterion({ optionId, criterionId });
                setRightMainMode("inspector");
                setStage2Tab("scoring");
              }}
              onQuestionOptionScore={(optionId) => {
                setQuestionOptionId(optionId);
                setRightMainMode("inspector");
                setStage2Tab("discussion");
                setHighlightedOptionId(optionId);
                setTimeout(() => setHighlightedOptionId(null), 2000);
              }}
              onOpenVersionCompare={(optionId) =>
                setActiveModal({ name: "compare_versions", data: { optionId } })
              }
              onCreateComment={async (payload) => {
                const res = await runProjectAction("add_comment", payload);
                return Boolean(res?.ok);
              }}
              onReplyComment={async (commentId, content) => {
                await runProjectAction("reply_comment", { commentId, content });
              }}
              onToggleResolveComment={async (commentId, nextStatus) => {
                await runProjectAction("update_comment_status", {
                  commentId,
                  status: nextStatus,
                });
              }}
              onConvertComment={(mode, comment) => {
                setPendingConversion({ mode, comment });
                setRightMainMode("inspector");
                setStage2Tab("discussion");
              }}
              commentFilters={commentFilters}
              onUpdateCommentFilters={(patch) =>
                setCommentFilters((prev) => ({ ...prev, ...patch }))
              }
              onNotify={(text) => showToast(text, "info")}
              focusedCommentId={focusedCommentId}
              onClearFocusedComment={() => setFocusedCommentId(null)}
              highlightedOptionId={highlightedOptionId}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-[#6B706C]">
              请选择或新建一个项目
            </div>
          )}
        </main>

        {/* RIGHT SIDEBAR: CONTEXTUAL INSPECTOR / STAGE 2 COLLAB + AI ASSISTANT (collapsible!) */}
        {rightSidebarOpen ? (
        <aside className="flex w-[392px] shrink-0 flex-col border-l border-[#DFDBD2] bg-[#FFFEFA]">
          <div className="flex items-center gap-1 border-b border-[#E5E1D8] bg-[#F3F2EE]/75 p-1.5 text-xs">
            <div className="grid flex-1 grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setRightMainMode("inspector")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition ${
                  rightMainMode === "inspector"
                    ? "bg-white text-[#25302C] shadow-xs"
                    : "text-[#656C68] hover:text-[#25302C]"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {stage === "stage1" ? "卡片详情" : "评审工作区"}
              </button>
              <button
                type="button"
                onClick={() => setRightMainMode("ai")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition ${
                  rightMainMode === "ai"
                    ? "bg-white text-[#285C50] shadow-xs"
                    : "text-[#656C68] hover:text-[#25302C]"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                AI 问答助手
              </button>
            </div>
            <button
              type="button"
              onClick={() => setRightSidebarOpen(false)}
              className="shrink-0 rounded-lg p-1.5 text-[#757B77] hover:bg-white hover:text-[#25302C]"
              title="收起右侧栏，扩大画布视野"
            >
              <PanelRightClose className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-hidden">
            {project && rightMainMode === "ai" && (
              <AiAssistantTab
                projectId={project.id}
                stage={stage}
                userRole={effectiveUser?.role || "designer"}
                selectedContextTags={selectedContextTags}
                onRemoveContextTag={(id) =>
                  setSelectedNodeIds((prev) => prev.filter((x) => x !== id))
                }
                onExtractSnippetToCanvas={async (text) => {
                  await runProjectAction("create_keyword_manual", {
                    text,
                    category: "concept_keyword",
                    reason: "从右侧统一 AI 助手回答中人工摘取生成草稿卡",
                    sourceTitle: "右侧 AI 助手摘取",
                  });
                }}
              />
            )}

            {project && rightMainMode === "inspector" && stage === "stage1" && (
              <div className="h-full overflow-y-auto">
                <Stage1Panel
                  project={project}
                  selectedNode={selectedNode}
                  selectedNodes={selectedNodesList}
                  onRemoveSelectedNode={(nid) =>
                    setSelectedNodeIds((prev) => prev.filter((x) => x !== nid))
                  }
                  onClearSelection={() => setSelectedNodeIds([])}
                  userRole={effectiveUser?.role || "designer"}
                  busy={busy}
                  onAction={runProjectAction}
                  onOpenModal={(name, data) => {
                    if (name === "extension_guide") {
                      setShowExtensionToken(false);
                      setShowExtensionSetup(false);
                    }
                    if (name === "import_option_version") {
                      handleQuickAction("open_import_option_version", data);
                      return;
                    }
                    if (name === "stage2_handoff") {
                      handleQuickAction("open_stage2_handoff", data);
                      return;
                    }
                    setActiveModal({ name, data });
                  }}
                  onSelectNodeId={(nid) => setSelectedNodeIds([nid])}
                  onUploadImage={handleUploadImage}
                  commentFilters={commentFilters}
                  onUpdateCommentFilters={(patch) =>
                    setCommentFilters((prev) => ({ ...prev, ...patch }))
                  }
                  onFocusComment={(cid) => setFocusedCommentId(cid)}
                />
              </div>
            )}

            {project && rightMainMode === "inspector" && stage === "stage2" && (
              <Stage2Panel
                project={project}
                activeReview={activeReview}
                activeRule={activeRule}
                userRole={effectiveUser?.role || "designer"}
                userId={effectiveUser?.id || ""}
                selectedOptionId={
                  selectedNode?.cardType === "option" ? selectedNode.entityId : null
                }
                selectedNodeIds={selectedNodeIds}
                focusedCriterion={focusedCriterion}
                activeTab={stage2Tab}
                onChangeTab={setStage2Tab}
                busy={busy}
                onAction={runProjectAction}
                onLocateOption={(optId) => {
                  setHighlightedOptionId(optId);
                  setTimeout(() => setHighlightedOptionId(null), 2200);
                }}
                onFocusComment={(cid) => setFocusedCommentId(cid)}
                commentFilters={commentFilters}
                onUpdateCommentFilters={(patch) =>
                  setCommentFilters((prev) => ({ ...prev, ...patch }))
                }
                pendingConversion={pendingConversion}
                onClearPendingConversion={() => setPendingConversion(null)}
                onOpenVersionCompare={(optionId) =>
                  setActiveModal({ name: "compare_versions", data: { optionId } })
                }
                onOpenImportV2={(optId) =>
                  handleQuickAction("open_import_option_version", { optionId: optId })
                }
                onStartNewReview={() =>
                  handleQuickAction("start_smart_review", {
                    optionIds: project.submissions
                      .filter((s) => s.status === "active")
                      .map((s) => s.optionId),
                  })
                }
                onOpenBriefDetail={() =>
                  setActiveModal({
                    name: "brief_detail",
                    data: { briefVersionId: project.activeBriefVersionId },
                  })
                }
                onSwitchToLead={
                  realUser && (realUser.role === "designer" || realUser.role === "lead")
                    ? () => handleSimulateRole("lead")
                    : undefined
                }
                questionOptionId={questionOptionId}
                onClearQuestionOption={() => setQuestionOptionId(null)}
              />
            )}
          </div>
        </aside>
        ) : (
          <button
            type="button"
            onClick={() => setRightSidebarOpen(true)}
            className="absolute right-3 bottom-4 z-30 inline-flex items-center gap-1 rounded-full border border-[#DAD5C9] bg-[#FFFEFA]/95 px-3 py-1.5 text-[11px] font-medium text-[#25302C] shadow-md backdrop-blur-xs hover:border-[#285C50]"
            title="展开右侧工作区"
          >
            <PanelRightOpen className="h-3.5 w-3.5 text-[#285C50]" />
            <span>{stage === "stage1" ? "卡片详情" : "评审面板"}</span>
          </button>
        )}
      </div>

      {/* Toast Feedback */}
      {toast && (
        <div
          className={`fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-xs font-medium text-white shadow-lg ${
            toast.type === "error"
              ? "bg-rose-700"
              : toast.type === "success"
                ? "bg-[#285C50]"
                : "bg-[#25302C]"
          }`}
        >
          {toast.type === "error" ? (
            <AlertCircle className="h-3.5 w-3.5" />
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
          {toast.text}
        </div>
      )}

      {/* ==================== MODALS ==================== */}
      {activeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
          onClick={() => setActiveModal(null)}
        >
          <div
            data-modal-dialog="true"
            onClick={(e) => e.stopPropagation()}
            className={`flex max-h-[88vh] w-full flex-col overflow-hidden rounded-2xl border border-[#DFDBD2] bg-[#FFFEFA] shadow-2xl ${
              activeModal.name === "brief_detail" &&
              (project?.briefVersions.find(
                (b) => b.id === (activeModal.data?.briefVersionId || project.activeBriefVersionId)
              )?.items.length || 0) > 0
                ? "max-w-3xl"
                : "max-w-lg"
            }`}
          >
            {/* Fixed Modal Header so Title & Close are ALWAYS visible even when scrolling (#09) */}
            <div className="flex shrink-0 items-center justify-between border-b border-[#EFECE4] bg-[#FFFEFA] px-5 py-3.5">
              <h3 className="text-sm font-bold text-[#25302C]">
                {activeModal.name === "login" && "切换账号"}
                {activeModal.name === "ai_settings" && "AI 模型配置"}
                {activeModal.name === "members" && "谁能看到项目内容"}
                {activeModal.name === "new_project" && "新建项目"}
                {activeModal.name === "extension_guide" && "连接网页采集插件"}
                {activeModal.name === "import_material" && "导入调研资料"}
                {activeModal.name === "add_reference" && "添加参考图"}
                {activeModal.name === "combine_concept" && "创建概念"}
                {activeModal.name === "combine_direction" && "组合设计方向"}
                {activeModal.name === "import_option" && "添加新方案"}
                {activeModal.name === "import_option_version" && "上传修改版"}
                {activeModal.name === "stage2_handoff" && "提交候选方案至多方评审"}
                {activeModal.name === "compare_versions" && "方案新旧版本对比"}
                {activeModal.name === "brief_detail" && "设计需求"}
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label="关闭弹窗"
                className="rounded-lg p-1 text-[#6B706C] hover:bg-[#F3F1EC]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">

            {/* 1. LOGIN & MULTI-ACCOUNT MODAL */}
            {activeModal.name === "login" && (
              <div className="space-y-3 text-xs">
                <div className="flex flex-col items-center justify-center rounded-xl border border-[#B9D2C1]/60 bg-[#F3F2EE]/70 px-4 py-3 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/brand/cotrace-logo.svg"
                    alt="CoTrace 合序"
                    className="h-8 w-auto object-contain"
                  />
                  <span className="mt-1 text-[11px] text-[#668A78]">
                    AI 辅助设计评审与共创平台
                  </span>
                </div>

                <div className="rounded-xl bg-[#F2F7F5] p-3 text-[11px] text-[#285C50]">
                  <strong>多窗口真实同步测试方式：</strong>
                  可打开两个不同浏览器窗口（或一个普通窗口 + 一个无痕窗口）分别登录「设计师」与「客户代表」账号，在一侧发表局部标注评论、确认任务或更改状态，另一侧窗口会通过 SSE 实时同步并严格按角色隔离权限。
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {sortByRolePriority(accounts).map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => handleLogin(acc.username, "123")}
                      className={`rounded-xl border p-2.5 text-left transition hover:border-[#285C50] ${
                        realUser?.id === acc.id
                          ? "border-[#285C50] bg-[#EDF5F1]/60"
                          : "border-[#E5E1D8] bg-[#FAF9F6]"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold text-[#25302C]">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: acc.avatarColor }}
                        />
                        {formatRoleFirst(acc)}
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-[#666C68]">
                        账号：{acc.username} / 密码：123
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#285C50]">点击一键切换登录</div>
                    </button>
                  ))}
                </div>

                <div className="space-y-2 border-t border-[#EFECE4] pt-3">
                  <div className="font-semibold text-[#25302C]">手动输入账号密码登录</div>
                  <div className="flex gap-2">
                    <input
                      value={loginUsername}
                      onChange={(e) => setLoginUsername(e.target.value)}
                      placeholder="用户名 (designer/lead/marketer/client)"
                      className="flex-1 rounded-lg border border-[#DAD5C9] px-2.5 py-1.5"
                    />
                    <input
                      type="password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="密码 (123)"
                      className="w-24 rounded-lg border border-[#DAD5C9] px-2.5 py-1.5"
                    />
                    <button
                      type="button"
                      onClick={() => handleLogin(loginUsername, loginPassword)}
                      className="rounded-lg bg-[#285C50] px-3 py-1.5 font-medium text-white"
                    >
                      登录
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 2. AI SETTINGS MODAL */}
            {activeModal.name === "ai_settings" && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAiMode("mock")}
                    className={`rounded-xl border p-3 text-left ${
                      aiMode === "mock"
                        ? "border-[#285C50] bg-[#EDF5F1]"
                        : "border-[#E5E1D8] bg-[#FAF9F6]"
                    }`}
                  >
                    <div className="font-bold text-[#25302C]">确定性演示引擎（默认）</div>
                    <div className="mt-1 text-[10.5px] text-[#5B625E]">
                      零配置离线稳定运行全部 T01–T20 流程，界面显式标明「演示引擎」。
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiMode("real")}
                    className={`rounded-xl border p-3 text-left ${
                      aiMode === "real"
                        ? "border-[#27496D] bg-sky-50"
                        : "border-[#E5E1D8] bg-[#FAF9F6]"
                    }`}
                  >
                    <div className="font-bold text-[#25302C]">真实大模型 API 模式</div>
                    <div className="mt-1 text-[10.5px] text-[#5B625E]">
                      兼容 OpenAI / DeepSeek / 通义千问等 Chat Completions 接口。
                    </div>
                  </button>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="mb-1 block font-medium text-[#3C423F]">API Base URL</label>
                    <input
                      value={aiBaseUrl}
                      onChange={(e) => setAiBaseUrl(e.target.value)}
                      placeholder="https://api.deepseek.com/v1 或 https://api.openai.com/v1"
                      className="w-full rounded-lg border border-[#DAD5C9] px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-[#3C423F]">模型名称 (Model)</label>
                    <input
                      value={aiModel}
                      onChange={(e) => setAiModel(e.target.value)}
                      placeholder="deepseek-chat / gpt-4o-mini / qwen-plus"
                      className="w-full rounded-lg border border-[#DAD5C9] px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-[#3C423F]">
                      API Key {hasAiKey && <span className="text-emerald-700">（已配置，留空保持不变）</span>}
                    </label>
                    <input
                      type="password"
                      value={aiApiKey}
                      onChange={(e) => setAiApiKey(e.target.value)}
                      placeholder="sk-..."
                      className="w-full rounded-lg border border-[#DAD5C9] px-2.5 py-1.5"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSaveAiSettings}
                  className="w-full rounded-lg bg-[#285C50] py-2 font-semibold text-white hover:bg-[#1F4A40]"
                >
                  保存 AI 引擎配置
                </button>
              </div>
            )}

            {/* 3. MEMBERS & VISIBILITY SCOPE MODAL (#05 — grouped by visibility, role first then name) */}
            {activeModal.name === "members" && project && (() => {
              const fullMembers = sortByRolePriority(
                project.members.filter((m) => m.visibleScope !== "stage2_shared_only")
              );
              const sharedOnlyMembers = sortByRolePriority(
                project.members.filter((m) => m.visibleScope === "stage2_shared_only")
              );
              const renderMemberRow = (m: (typeof project.members)[number]) => (
                <div
                  key={m.userId}
                  className="flex items-center justify-between rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded border border-[#E5E1D8] bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-[#285C50]">
                      {ROLE_LABEL_MAP[m.role] || m.title}
                    </span>
                    <span className="font-semibold text-[#25302C]">
                      {extractPersonName(m.name)}
                    </span>
                    {m.revoked && (
                      <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                        已撤销访问
                      </span>
                    )}
                  </div>
                  {effectiveUser?.role === "lead" && m.userId !== effectiveUser.id && (
                    <button
                      type="button"
                      onClick={async () => {
                        const nextMembers = project.members.map((x) =>
                          x.userId === m.userId ? { ...x, revoked: !x.revoked } : x
                        );
                        const res = await fetch(`/api/projects/${project.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            members: nextMembers,
                            expectedVersion: project.version,
                          }),
                        });
                        if (res.ok) {
                          const d = await res.json();
                          setProject(d.project);
                          showToast(
                            m.revoked ? `已恢复 ${m.name} 的访问权限` : `已撤销 ${m.name} 的访问权限`,
                            "success"
                          );
                        }
                      }}
                      className={`rounded-lg px-2.5 py-1 text-[10.5px] font-medium ${
                        m.revoked
                          ? "bg-emerald-700 text-white"
                          : "border border-rose-300 text-rose-700 hover:bg-rose-50"
                      }`}
                    >
                      {m.revoked ? "恢复权限" : "撤销权限"}
                    </button>
                  )}
                </div>
              );

              return (
                <div className="space-y-3.5 text-xs">
                  {sharedOnlyMembers.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#25302C]">仅看已授权内容（外部客户）</span>
                        <span className="text-[10.5px] text-[#668A78]">
                          仅可看已提交评审方案与「客户可见」讨论
                        </span>
                      </div>
                      {sharedOnlyMembers.map(renderMemberRow)}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#25302C]">项目全阶段可见（内部团队）</span>
                      <span className="text-[10.5px] text-[#668A78]">
                        可查看内部探索画布与全部讨论
                      </span>
                    </div>
                    {fullMembers.map(renderMemberRow)}
                  </div>
                </div>
              );
            })()}

            {/* 4. NEW PROJECT MODAL (#03) */}
            {activeModal.name === "new_project" && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-semibold">项目名称（必填）</label>
                  <input
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    placeholder="例如：松风白茶 · 便携挂耳冷泡礼盒"
                    className="w-full rounded-lg border border-[#DAD5C9] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">项目简介（选填）</label>
                  <textarea
                    rows={3}
                    value={newProjDesc}
                    onChange={(e) => setNewProjDesc(e.target.value)}
                    placeholder="简要描述产品品类、目标场景与设计范围…"
                    className="w-full rounded-lg border border-[#DAD5C9] p-2.5"
                  />
                </div>
                <button
                  type="button"
                  disabled={!newProjName.trim()}
                  onClick={handleCreateProject}
                  className="w-full rounded-lg bg-[#285C50] py-2 font-semibold text-white hover:bg-[#1F4A40] disabled:opacity-45"
                >
                  创建并打开画布
                </button>
              </div>
            )}

            {/* 5. UNIFIED WEB CLIPPER EXTENSION MODAL (#04 — token masked by default, setup collapsed) */}
            {activeModal.name === "extension_guide" && (
              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-[#B9D2C1] bg-[#EDF5F1]/80 p-3 text-[#214B3E]">
                  <div className="font-semibold">在外部网页划词采集，实时同步到当前项目画布</div>
                  <p className="mt-1 text-[11px] text-[#355A4E]">
                    采集目标：<strong>{project?.name || "当前项目"}</strong>（阶段一设计画布）
                  </p>
                </div>

                <div>
                  <div className="mb-1.5 font-semibold text-[#25302C]">插件连接码</div>
                  <div className="flex items-center gap-2 rounded-lg border border-[#DAD5C9] bg-[#FAF9F6] p-2.5">
                    <code className="flex-1 truncate font-mono text-[11px] font-semibold text-[#25302C]">
                      {showExtensionToken
                        ? extensionToken || "ext_demo_designer_token"
                        : "••••••••••••••••••••••"}
                    </code>
                    <button
                      type="button"
                      onClick={() => setShowExtensionToken((v) => !v)}
                      className="inline-flex items-center gap-1 rounded border border-[#D8D3C8] bg-white px-2 py-1 text-[10.5px] text-[#4C524E] hover:bg-[#F3F1EC]"
                      title={showExtensionToken ? "隐藏连接码" : "显示连接码"}
                    >
                      {showExtensionToken ? (
                        <EyeOff className="h-3 w-3" />
                      ) : (
                        <Eye className="h-3 w-3" />
                      )}
                      {showExtensionToken ? "隐藏" : "显示"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(
                          extensionToken || "ext_demo_designer_token"
                        );
                        showToast("已复制连接码", "success");
                      }}
                      className="inline-flex items-center gap-1 rounded bg-[#285C50] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1F4A40]"
                    >
                      <Copy className="h-3 w-3" />
                      复制连接码
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E5E1D8] bg-[#FAF9F6]">
                  <button
                    type="button"
                    onClick={() => setShowExtensionSetup((v) => !v)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-medium text-[#3C423F]"
                  >
                    <span>首次安装与手动配置（高级）</span>
                    {showExtensionSetup ? (
                      <ChevronDown className="h-3.5 w-3.5 text-[#7A807C]" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-[#7A807C]" />
                    )}
                  </button>
                  {showExtensionSetup && (
                    <ol className="list-decimal space-y-1.5 border-t border-[#EAE6DD] px-7 py-2.5 text-[11px] leading-relaxed text-[#4C524E]">
                      <li>
                        在 Chrome 打开 <code className="rounded bg-white px-1">chrome://extensions</code> 并开启右上角「开发者模式」。
                      </li>
                      <li>
                        点击「加载已解压的扩展程序」，选择项目目录下的 <code className="rounded bg-white px-1">chrome-extension</code> 文件夹。
                      </li>
                      <li>
                        点击插件图标，填入服务地址 <code className="rounded bg-white px-1">http://localhost:3000</code> 并粘贴上方连接码即可。
                      </li>
                    </ol>
                  )}
                </div>
              </div>
            )}

                {/* 6. IMPORT MATERIAL (#11:正文置顶，固定字段标签，去掉系统腔) */}
            {activeModal.name === "import_material" && (
              <div className="space-y-3 text-xs">
                <div>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
                    <label className="font-semibold text-[#25302C]">调研原文（必填）</label>
                    <div className="flex flex-wrap items-center gap-1">
                      {isShuangxiWalkthroughProject(project) && (
                        <>
                          <button
                            type="button"
                            onClick={() => fillSampleForActiveModal("part1")}
                            className="rounded-md border border-[#E5E1D8] bg-white px-2 py-0.5 text-[10px] text-[#5B625E] hover:border-[#285C50] hover:text-[#285C50]"
                          >
                            品牌与纸面
                          </button>
                          <button
                            type="button"
                            onClick={() => fillSampleForActiveModal("part2")}
                            className="rounded-md border border-[#E5E1D8] bg-white px-2 py-0.5 text-[10px] text-[#5B625E] hover:border-[#285C50] hover:text-[#285C50]"
                          >
                            模拟市场调研
                          </button>
                          <button
                            type="button"
                            onClick={() => fillSampleForActiveModal("part3")}
                            className="rounded-md border border-[#E5E1D8] bg-white px-2 py-0.5 text-[10px] text-[#5B625E] hover:border-[#285C50] hover:text-[#285C50]"
                          >
                            模拟报价打样
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => fillSampleForActiveModal("merged")}
                        className="inline-flex items-center gap-1 rounded-md border border-[#D8D3C8] bg-[#FAF9F6] px-2 py-0.5 text-[10.5px] font-medium text-[#4C524E] hover:border-[#285C50] hover:text-[#285C50]"
                      >
                        <Sparkles className="h-3 w-3" />
                        使用当前案例示例
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={5}
                    value={matContent}
                    onChange={(e) => setMatContent(e.target.value)}
                    placeholder="粘贴调研文章、用户反馈或访谈摘录…"
                    className="w-full rounded-lg border border-[#DAD5C9] p-2.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#25302C]">标题（选填）</label>
                  <input
                    value={matTitle}
                    onChange={(e) => setMatTitle(e.target.value)}
                    placeholder="为这份资料起个简短名称"
                    className="w-full rounded-lg border border-[#DAD5C9] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#25302C]">出处（选填，仅作记录）</label>
                  <input
                    value={matUrl}
                    onChange={(e) => setMatUrl(e.target.value)}
                    placeholder="链接、报告名或调研地点"
                    className="w-full rounded-lg border border-[#DAD5C9] px-2.5 py-1.5"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy || !matContent.trim()}
                  onClick={async () => {
                    const res = await runProjectAction("import_material", {
                      title: matTitle,
                      content: matContent,
                      sourceUrl: matUrl,
                      sourceTitle: matUrl || matTitle || "平台资料助手导入",
                    });
                    if (res?.materialId) {
                      setSelectedNodeIds([`n_${res.materialId}`]);
                      setMatTitle("");
                      setMatContent("");
                      setMatUrl("");
                      setActiveModal(null);
                    }
                  }}
                  className="w-full rounded-lg bg-[#285C50] py-2 font-semibold text-white hover:bg-[#1F4A40] disabled:opacity-45"
                >
                  导入并选关键词
                </button>
              </div>
            )}

            {/* 7. ADD REFERENCE IMAGE (#16: zero pre-selected cross-project image, explicit preview + secondary sample!) */}
            {activeModal.name === "add_reference" && (
              <div className="space-y-3 text-xs">
                <div className="relative overflow-hidden rounded-xl border border-dashed border-[#CFCAC0] bg-[#F3F2EE]">
                  {refImgUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={refImgUrl}
                      alt={refTitle || "参考图预览"}
                      className="h-44 w-full object-contain p-2"
                    />
                  ) : (
                    <div className="flex h-44 flex-col items-center justify-center gap-1 text-[#6B706C]">
                      <span>请先选择本地图片</span>
                      <span className="text-[10.5px] text-[#8A908C]">选图后可自动提取色彩与风格细节</span>
                    </div>
                  )}
                  <label className="absolute right-2.5 bottom-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#B9D2C1] bg-[#FFFEFA]/95 px-2.5 py-1.5 text-[11px] font-medium text-[#285C50] shadow-sm transition hover:bg-[#EDF5F1]">
                    <Upload className="h-3.5 w-3.5" />
                    {refUploading ? "上传中…" : refImgUrl ? "更换图片" : "上传本地图片"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setRefUploading(true);
                        try {
                          const url = await handleUploadImage(f);
                          if (url) {
                            setRefImgUrl(url);
                            const cleanName = f.name.replace(/\.[^.]+$/, "");
                            const isGuid = /^\{?[0-9a-fA-F-]{20,}\}?$/.test(cleanName);
                            if (!refTitle) {
                              setRefTitle(isGuid ? "视觉参考图" : cleanName);
                            }
                          }
                        } finally {
                          setRefUploading(false);
                        }
                      }}
                    />
                  </label>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#25302C]">名称（选填）</label>
                  <input
                    value={refTitle}
                    onChange={(e) => setRefTitle(e.target.value)}
                    placeholder="给参考图起个名字，方便后续查找"
                    className="w-full rounded-lg border border-[#DAD5C9] bg-white px-2.5 py-1.5 text-[#25302C] outline-none focus:border-[#285C50]"
                  />
                </div>

                {isShuangxiWalkthroughProject(project) ? (
                  <div className="space-y-1.5 rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-semibold text-[#5B625E]">
                        当前案例 4 份参考样例（点选切换标题与图）
                      </span>
                      <button
                        type="button"
                        onClick={() => fillSampleForActiveModal()}
                        className="inline-flex items-center gap-1 rounded-md border border-[#D8D3C8] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#4C524E] hover:border-[#285C50] hover:text-[#285C50]"
                      >
                        <Sparkles className="h-3 w-3" />
                        使用当前案例示例
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {SHUANGXI_REFERENCES.map((preset) => {
                        const isPicked = refImgUrl === preset.imageUrl;
                        return (
                          <button
                            key={preset.key}
                            type="button"
                            onClick={() => fillSampleForActiveModal(preset.key)}
                            className={`rounded-lg border px-2 py-1 text-left text-[10.5px] font-medium transition ${
                              isPicked
                                ? "border-[#285C50] bg-[#EDF5F1] text-[#285C50]"
                                : "border-[#E5E1D8] bg-white text-[#4C524E] hover:border-[#B9D2C1]"
                            }`}
                          >
                            {preset.chipLabel}
                          </button>
                        );
                      })}
                    </div>
                    {(() => {
                      const activePreset = SHUANGXI_REFERENCES.find(
                        (r) => r.imageUrl === refImgUrl
                      );
                      return activePreset ? (
                        <p className="text-[10.5px] leading-relaxed text-[#5B625E]">
                          {activePreset.directionNote}
                        </p>
                      ) : null;
                    })()}
                  </div>
                ) : (
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => fillSampleForActiveModal("A")}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D8D3C8] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#4C524E] hover:border-[#285C50] hover:text-[#285C50]"
                    >
                      <Sparkles className="h-3 w-3" />
                      使用当前案例示例
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={busy || refUploading || !refImgUrl}
                  onClick={async () => {
                    if (!project) return;
                    const pid = project.id;
                    const res = await runProjectAction("add_reference", {
                      title: refTitle.trim() || "视觉参考图",
                      imageUrl: refImgUrl,
                      autoRecognize: false,
                    });
                    if (res?.referenceId) {
                      setSelectedNodeIds([`n_${res.referenceId}`]);
                      setRefTitle("");
                      setRefImgUrl("");
                      setActiveModal(null);
                      showToast("已添加到画布，正在分析图片风格…", "info");
                      fetch(`/api/projects/${pid}/action`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          type: "retry_reference_recognition",
                          payload: { referenceId: res.referenceId },
                        }),
                      })
                        .then((r) => r.json())
                        .then((d) => {
                          if (d?.project) {
                            setProject(d.project);
                            showToast("参考图风格分析完成", "success");
                          }
                        })
                        .catch(() => {});
                    }
                  }}
                  className="w-full rounded-lg bg-[#285C50] py-2 font-semibold text-white transition hover:bg-[#1F4A40] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {busy ? "正在添加…" : "添加并分析图片"}
                </button>
              </div>
            )}

            {/* 8. COMBINE KEYWORDS -> CONCEPT (#14: neutral placeholders, clear drafting vs submit) */}
            {activeModal.name === "combine_concept" && (() => {
              const chosenKwIds: string[] = activeModal.data?.keywordIds || [];
              const chosenKws = (project?.keywords || []).filter((k) =>
                chosenKwIds.includes(k.id)
              );
              return (
                <div className="space-y-3 text-xs">
                  {chosenKws.length > 0 && (
                    <div className="rounded-xl border border-[#E5E1D8] bg-[#F3F2EE]/75 p-2.5">
                      <div className="mb-1.5 text-[10.5px] font-medium text-[#5B625E]">
                        已选关键词（{chosenKws.length}）
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {chosenKws.map((k) => (
                          <span
                            key={k.id}
                            className="rounded-md border border-[#DFDBD2] bg-[#FFFEFA] px-2 py-0.5 text-[10.5px] font-medium text-[#25302C]"
                          >
                            {k.text}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={conceptDrafting || busy || !project}
                      onClick={async () => {
                        if (!project) return;
                        setConceptDrafting(true);
                        try {
                          const res = await fetch(`/api/projects/${project.id}/action`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              type: "draft_concept_from_keywords",
                              payload: { keywordIds: chosenKwIds },
                            }),
                          });
                          const data = await res.json();
                          if (!res.ok) {
                            showToast(data.error || "起草概念失败", "error");
                            return;
                          }
                          if (data.draft) {
                            setConceptTitle(data.draft.title || "");
                            setConceptInterp(data.draft.interpretation || "");
                            setConceptGoals(
                              Array.isArray(data.draft.designGoals) ? data.draft.designGoals : []
                            );
                            showToast("已用所选词起草概念，可编辑后创建", "success");
                          }
                        } catch {
                          showToast("网络异常，起草概念失败", "error");
                        } finally {
                          setConceptDrafting(false);
                        }
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#B9D2C1] bg-[#EDF5F1] px-3 py-1.5 text-[11.5px] font-semibold text-[#285C50] transition hover:bg-[#DCECE4] disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {conceptDrafting ? "正在起草…" : "用所选词起草"}
                    </button>

                    <button
                      type="button"
                      onClick={() => fillSampleForActiveModal()}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#DFDBD2] bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] font-medium text-[#4C524E] hover:border-[#285C50] hover:text-[#285C50]"
                    >
                      使用当前案例示例
                    </button>
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-[#25302C]">概念名称（必填）</label>
                    <input
                      value={conceptTitle}
                      onChange={(e) => setConceptTitle(e.target.value)}
                      placeholder="输入简洁的包装设计概念名称"
                      className="w-full rounded-lg border border-[#DAD5C9] bg-white px-2.5 py-1.5 text-[#25302C] outline-none focus:border-[#285C50]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-[#25302C]">设计思路</label>
                    <textarea
                      rows={3}
                      value={conceptInterp}
                      onChange={(e) => setConceptInterp(e.target.value)}
                      placeholder="描述视觉调性、结构构想与核心卖点表达…"
                      className="w-full rounded-lg border border-[#DAD5C9] bg-white p-2 text-[#25302C] outline-none focus:border-[#285C50]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy || conceptDrafting || !conceptTitle.trim()}
                    onClick={async () => {
                      await runProjectAction("create_concept", {
                        title: conceptTitle,
                        interpretation: conceptInterp,
                        designGoals: conceptGoals,
                        sourceKeywordIds: chosenKwIds,
                      });
                      setConceptTitle("");
                      setConceptInterp("");
                      setConceptGoals([]);
                      setActiveModal(null);
                    }}
                    className="w-full rounded-lg bg-[#285C50] py-2 font-semibold text-white hover:bg-[#1F4A40] disabled:opacity-45"
                  >
                    创建概念
                  </button>
                </div>
              );
            })()}

            {/* 9. COMBINE ELEMENTS -> VISUAL DIRECTION */}
            {activeModal.name === "combine_direction" && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#6B706C]">整合已选视觉元素形成设计方向</span>
                  <button
                    type="button"
                    onClick={() => fillSampleForActiveModal()}
                    className="inline-flex items-center gap-1 rounded-md border border-[#B9D2C1] bg-[#EDF5F1] px-2 py-0.5 text-[11px] font-medium text-[#285C50] hover:bg-[#DCECE4]"
                  >
                    <Sparkles className="h-3 w-3" />
                    填入示例方向
                    <kbd className="rounded bg-white/80 px-1 font-mono text-[9.5px]">Alt+F</kbd>
                  </button>
                </div>
                <input
                  value={dirTitle}
                  onChange={(e) => setDirTitle(e.target.value)}
                  placeholder="设计方向名称"
                  className="w-full rounded-lg border border-[#DAD5C9] px-2.5 py-1.5"
                />
                <textarea
                  rows={2}
                  value={dirVisual}
                  onChange={(e) => setDirVisual(e.target.value)}
                  placeholder="视觉色彩与版式要求…"
                  className="w-full rounded-lg border border-[#DAD5C9] p-2"
                />
                <textarea
                  rows={2}
                  value={dirCraft}
                  onChange={(e) => setDirCraft(e.target.value)}
                  placeholder="材料、触感、结构与工艺要求…"
                  className="w-full rounded-lg border border-[#DAD5C9] p-2"
                />
                <button
                  type="button"
                  disabled={busy || !dirTitle.trim()}
                  onClick={async () => {
                    await runProjectAction("create_visual_direction", {
                      title: dirTitle,
                      elementIds: activeModal.data?.elementIds || [],
                      visualNotes: dirVisual,
                      materialCraft: dirCraft,
                    });
                    setDirTitle("");
                    setDirVisual("");
                    setDirCraft("");
                    setActiveModal(null);
                  }}
                  className="w-full rounded-lg bg-[#285C50] py-2 font-semibold text-white"
                >
                  组合为设计方向卡
                </button>
              </div>
            )}

            {/* 10. ADD NEW OPTION (#20: clear task target, zero cross-project default image, secondary sample button) */}
            {activeModal.name === "import_option" && project && (() => {
              const targetTask = activeModal.data?.creativeTaskId
                ? project.creativeTasks.find((t) => t.id === activeModal.data.creativeTaskId)
                : project.creativeTasks[project.creativeTasks.length - 1];
              return (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] px-3 py-2 text-[11px]">
                    <span className="text-[#5B625E]">
                      将作为<strong>新方案</strong>添加到项目
                      {targetTask ? `（关联：${targetTask.title}）` : ""}
                    </span>
                    {project.options.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleQuickAction("open_import_option_version")}
                        className="shrink-0 font-medium text-[#27496D] hover:underline"
                      >
                        更新已有方案 →
                      </button>
                    )}
                  </div>

                  {/* Image Preview */}
                  <div className="flex h-36 items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#CFCAC0] bg-[#FAF9F6] p-2">
                    {optImgUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={optImgUrl}
                        alt={optName || "新方案预览"}
                        className="h-full w-auto object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-[#8A908C]">请先上传新方案图片</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-[#285C50] bg-[#EDF5F1]/60 px-3 py-1.5 font-medium text-[#285C50] hover:bg-[#DCECE4]">
                      <Upload className="h-3.5 w-3.5" />
                      {optImgUrl ? "更换图片" : "上传本地成品图"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const url = await handleUploadImage(f);
                          if (url) setOptImgUrl(url);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => fillSampleForActiveModal()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D8D3C8] bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] font-medium text-[#4C524E] hover:border-[#285C50] hover:text-[#285C50]"
                    >
                      <Sparkles className="h-3 w-3" />
                      使用当前案例示例
                    </button>
                  </div>

                  {isShuangxiWalkthroughProject(project) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10.5px] text-[#6B706C]">快捷选例：</span>
                      {SHUANGXI_OPTIONS_V1.map((preset) => (
                        <button
                          key={preset.code}
                          type="button"
                          onClick={() => fillSampleForActiveModal(preset.code)}
                          className={`rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition ${
                            optImgUrl === preset.imageUrl
                              ? "border-[#285C50] bg-[#EDF5F1] text-[#285C50]"
                              : "border-[#E5E1D8] bg-white text-[#4C524E] hover:border-[#B9D2C1]"
                          }`}
                        >
                          {preset.name}
                        </button>
                      ))}
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block font-semibold text-[#25302C]">方案名称</label>
                    <input
                      value={optName}
                      onChange={(e) => setOptName(e.target.value)}
                      placeholder="为新方案起个名称"
                      className="w-full rounded-lg border border-[#DAD5C9] px-2.5 py-1.5"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={busy || !optImgUrl}
                    onClick={async () => {
                      await runProjectAction("import_option", {
                        name: optName.trim() || "新候选方案",
                        imageUrl: optImgUrl,
                        creativeTaskId: targetTask?.id,
                      });
                      setOptName("");
                      setOptImgUrl("");
                      setActiveModal(null);
                    }}
                    className="w-full rounded-lg bg-[#285C50] py-2 font-semibold text-white hover:bg-[#1F4A40] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    添加为新方案
                  </button>
                </div>
              );
            })()}

            {/* 11. UPLOAD NEW OPTION VERSION (#32 — zero cross-project defaults, explicit image & task choice) */}
            {activeModal.name === "import_option_version" && project && (() => {
              const targetOption =
                project.options.find((o) => o.id === v2OptionId) || project.options[0];
              const currentVer =
                targetOption?.versions.find((v) => v.id === targetOption.currentVersionId) ||
                targetOption?.versions[targetOption.versions.length - 1];
              const nextVerNum = (targetOption?.versions.length || 1) + 1;
              const optionTasks = project.revisionTasks.filter(
                (t) => t.optionId === (targetOption?.id || v2OptionId)
              );
              const isShuangxiProj = isShuangxiWalkthroughProject(project);
              const hasV2Sample = isShuangxiProj
                ? isShuangxiChunchuangOption(project, targetOption)
                : project.id === "proj_shanlan_tea" &&
                  targetOption?.code === "A" &&
                  /素瓷/.test(targetOption?.name || "");

              return (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block font-semibold text-[#25302C]">
                      要更新的方案
                    </label>
                    <select
                      value={v2OptionId}
                      onChange={(e) => {
                        setV2OptionId(e.target.value);
                        setV2ImgUrl("");
                        setV2Summary("");
                        setV2LinkedTasks([]);
                      }}
                      className="w-full rounded-lg border border-[#DAD5C9] bg-white px-2.5 py-1.5"
                    >
                      {project.options.map((o) => (
                        <option key={o.id} value={o.id}>
                          方案 {o.code} · {o.name}（当前 V{o.versions.length}）
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Side-by-side Original vs New Image Preview */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] p-2">
                      <div className="mb-1 text-[10.5px] font-medium text-[#6B706C]">
                        当前原图（{currentVer?.label || "V1"}）
                      </div>
                      <div className="flex h-28 items-center justify-center overflow-hidden rounded-lg bg-white p-1">
                        {currentVer?.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={currentVer.imageUrl}
                            alt={targetOption?.name || "原图"}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <span className="text-[10.5px] text-[#8A908C]">暂无原图</span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] p-2">
                      <div className="mb-1 text-[10.5px] font-medium text-[#27496D]">
                        待上传新版（V{nextVerNum}）
                      </div>
                      <div className="flex h-28 items-center justify-center overflow-hidden rounded-lg border border-dashed border-[#CFCAC0] bg-white p-1">
                        {v2ImgUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={v2ImgUrl}
                            alt="新版预览"
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <span className="px-2 text-center text-[10.5px] text-[#8A908C]">
                            请先选择本地图片
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-[#27496D] bg-sky-50 px-3 py-1.5 font-medium text-[#27496D] hover:bg-sky-100">
                      <Upload className="h-3.5 w-3.5" />
                      {v2ImgUrl ? "更换图片" : "选择本地图片"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const url = await handleUploadImage(f);
                          if (url) setV2ImgUrl(url);
                        }}
                      />
                    </label>
                    {hasV2Sample ? (
                      <button
                        type="button"
                        onClick={() => fillSampleForActiveModal()}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#D8D3C8] bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] font-medium text-[#4C524E] hover:border-[#285C50] hover:text-[#285C50]"
                        title="填入当前演示项目的示例新版图与说明"
                      >
                        <Sparkles className="h-3 w-3" />
                        使用当前案例示例
                      </button>
                    ) : (
                      <span className="text-[11px] text-amber-800">
                        {SHUANGXI_V2.noSampleMessage}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold text-[#25302C]">
                      本版修改说明
                    </label>
                    <textarea
                      rows={2}
                      value={v2Summary}
                      onChange={(e) => setV2Summary(e.target.value)}
                      placeholder="简要说明本版调整了哪些内容（选填）…"
                      className="w-full rounded-lg border border-[#DAD5C9] p-2"
                    />
                  </div>

                  {optionTasks.length > 0 && (
                    <div>
                      <label className="mb-1 block font-semibold text-[#25302C]">
                        本次回应的修改任务（按需勾选）
                      </label>
                      <div className="space-y-1">
                        {optionTasks.map((rt) => (
                          <label
                            key={rt.id}
                            className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] p-2 hover:border-[#B9D2C1]"
                          >
                            <input
                              type="checkbox"
                              checked={v2LinkedTasks.includes(rt.id)}
                              onChange={(e) =>
                                setV2LinkedTasks((prev) =>
                                  e.target.checked
                                    ? [...prev, rt.id]
                                    : prev.filter((x) => x !== rt.id)
                                )
                              }
                              className="accent-[#285C50]"
                            />
                            <span className="text-[#25302C]">{rt.title}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 pt-1">
                    <button
                      type="button"
                      disabled={busy || !v2OptionId || !v2ImgUrl}
                      onClick={async () => {
                        const res = await runProjectAction("import_option_version", {
                          optionId: v2OptionId,
                          imageUrl: v2ImgUrl,
                          changeSummary: v2Summary,
                          linkedTaskIds: v2LinkedTasks,
                        });
                        if (res?.ok) {
                          setV2ImgUrl("");
                          setV2Summary("");
                          setV2LinkedTasks([]);
                          setActiveModal(null);
                        }
                      }}
                      className="w-full rounded-lg bg-[#27496D] py-2 font-semibold text-white hover:bg-[#1E3B59] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      上传为第 {nextVerNum} 版
                    </button>
                    <p className="text-center text-[10.5px] text-[#7A807C]">
                      {!v2ImgUrl
                        ? "请先选择新版图片后再上传"
                        : "保留原版历史记录，已勾选任务将进入待核验状态"}
                    </p>
                  </div>
                </div>
              );
            })()}

            {/* 12. STAGE 1 -> STAGE 2 HANDOFF PREVIEW MODAL */}
            {activeModal.name === "stage2_handoff" && project && (
              <div className="space-y-3 text-xs">
                <p className="text-[11px] leading-relaxed text-[#5B625E]">
                  勾选要进入阶段二评审的候选方案，未勾选草稿与内部资料仅保留在阶段一。
                </p>
                <div className="space-y-1.5">
                  {project.options.map((opt) => {
                    const checked = handoffOptionIds.includes(opt.id);
                    const curV = opt.versions.find((v) => v.id === opt.currentVersionId);
                    return (
                      <label
                        key={opt.id}
                        className={`flex cursor-pointer items-center justify-between rounded-lg border p-2.5 ${
                          checked ? "border-[#27496D] bg-sky-50/40" : "border-[#E5E1D8]"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setHandoffOptionIds((prev) =>
                                e.target.checked
                                  ? [...prev, opt.id]
                                  : prev.filter((x) => x !== opt.id)
                              )
                            }
                          />
                          <span className="font-semibold">
                            方案 {opt.code} · {opt.name} ({curV?.label})
                          </span>
                        </div>
                        <span className="text-[10.5px] text-[#6B706C]">{opt.status}</span>
                      </label>
                    );
                  })}
                </div>
                <label className="flex items-start gap-2 rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] p-2.5 text-[11px]">
                  <input
                    type="checkbox"
                    checked={handoffShareClient}
                    onChange={(e) => setHandoffShareClient(e.target.checked)}
                    className="mt-0.5 accent-[#27496D]"
                  />
                  <div>
                    <div className="font-semibold text-[#25302C]">同时对客户代表可见</div>
                    <div className="mt-0.5 text-[10.5px] text-[#6B706C]">
                      客户仅能看到本次提交的方案与共享讨论，不可见内部评论与未提交草稿
                    </div>
                  </div>
                </label>
                <button
                  type="button"
                  disabled={busy || handoffOptionIds.length === 0}
                  onClick={async () => {
                    const res = await runProjectAction("submit_to_stage2", {
                      optionIds: handoffOptionIds,
                      allowedRoles: handoffShareClient
                        ? ["designer", "lead", "marketer", "client"]
                        : ["designer", "lead", "marketer"],
                    });
                    if (res?.ok) {
                      setActiveModal(null);
                      setStage("stage2");
                    }
                  }}
                  className="w-full rounded-lg bg-[#27496D] py-2 font-semibold text-white disabled:opacity-45"
                >
                  确认提交并进入阶段二
                </button>
              </div>
            )}

            {/* 13. SIDE-BY-SIDE VERSION COMPARISON MODAL (PRD 9.2 + V1/V2 Score Delta) */}
            {activeModal.name === "compare_versions" && project && (() => {
              const opt = project.options.find((o) => o.id === activeModal.data?.optionId);
              if (!opt) return null;
              const vOld = opt.versions[0];
              const vNew = opt.versions[opt.versions.length - 1];
              const relatedTasks = project.revisionTasks.filter((t) => t.optionId === opt.id);

              // Find scored snapshots for vOld and vNew across all review sessions
              const findScoreForVersion = (versionId: string) => {
                for (let i = project.reviewSessions.length - 1; i >= 0; i--) {
                  const rev = project.reviewSessions[i];
                  const snap = rev.scoreResultSnapshots.find(
                    (s) => s.id === rev.activeScoreResultSnapshotId
                  );
                  if (!snap) continue;
                  const found = snap.results.find(
                    (r) => r.optionId === opt.id && r.optionVersionId === versionId
                  );
                  if (found) {
                    const rule = project.ruleVersions.find((rv) => rv.id === snap.ruleVersionId);
                    return { roundCode: rev.code, result: found, rule };
                  }
                }
                return null;
              };
              const oldScoreInfo = findScoreForVersion(vOld.id);
              const newScoreInfo =
                vNew.id !== vOld.id ? findScoreForVersion(vNew.id) : null;
              const compareRule = newScoreInfo?.rule || oldScoreInfo?.rule || activeRule;
              const totalDelta =
                oldScoreInfo?.result.computed.weightedScore !== null &&
                oldScoreInfo?.result.computed.weightedScore !== undefined &&
                newScoreInfo?.result.computed.weightedScore !== null &&
                newScoreInfo?.result.computed.weightedScore !== undefined
                  ? Math.round(
                      (newScoreInfo.result.computed.weightedScore -
                        oldScoreInfo.result.computed.weightedScore) *
                        10
                    ) / 10
                  : null;

              return (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-[#E5E1D8] p-2.5">
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="font-bold text-[#5A615D]">
                          旧版：{opt.name} {vOld.label}
                        </span>
                        {oldScoreInfo && (
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10.5px] font-bold text-[#434946]">
                            {oldScoreInfo.result.computed.displayScore}
                            {oldScoreInfo.result.computed.weightedScore !== null ? " 分" : ""}
                            {oldScoreInfo.result.computed.rank
                              ? ` · #${oldScoreInfo.result.computed.rank}`
                              : ""}
                          </span>
                        )}
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={vOld.imageUrl}
                        alt={vOld.label}
                        className="h-52 w-full rounded-lg border border-[#EFECE4] bg-[#FAF9F7] object-contain p-1.5"
                      />
                      <p className="mt-1.5 text-[10.5px] text-[#6B706C]">{vOld.sourceNote}</p>
                    </div>
                    <div className="rounded-xl border-2 border-[#285C50] p-2.5">
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="font-bold text-[#285C50]">
                          新版：{opt.name} {vNew.label}
                        </span>
                        {newScoreInfo ? (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-900">
                            {newScoreInfo.result.computed.displayScore}
                            {newScoreInfo.result.computed.weightedScore !== null ? " 分" : ""}
                            {newScoreInfo.result.computed.rank
                              ? ` · #${newScoreInfo.result.computed.rank}`
                              : ""}
                          </span>
                        ) : (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                            待同规则复评
                          </span>
                        )}
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={vNew.imageUrl}
                        alt={vNew.label}
                        className="h-52 w-full rounded-lg border border-[#EFECE4] bg-[#FAF9F7] object-contain p-1.5"
                      />
                      <p className="mt-1.5 text-[10.5px] text-[#285C50]">
                        {vNew.changeSummary || vNew.sourceNote}
                      </p>
                    </div>
                  </div>

                  {/* V1 vs V2 Quantitative Score Comparison */}
                  {(oldScoreInfo || newScoreInfo) && compareRule && (
                    <div className="space-y-2 rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#25302C]">
                          {vOld.label} → {vNew.label} 量化评分对比（规则 {compareRule.code}）
                        </span>
                        {totalDelta !== null ? (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                              totalDelta > 0
                                ? "bg-emerald-100 text-emerald-800"
                                : totalDelta < 0
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-stone-200 text-stone-700"
                            }`}
                          >
                            综合分 {oldScoreInfo?.result.computed.displayScore} →{" "}
                            {newScoreInfo?.result.computed.displayScore}（
                            {totalDelta > 0 ? `+${totalDelta}` : totalDelta} 分）
                          </span>
                        ) : (
                          <span className="text-[10.5px] text-[#6B706C]">
                            发起同规则复评后自动生成 V1 → V2 五维分差与排名变化
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {compareRule.criteria.map((crit) => {
                          const cOld = oldScoreInfo?.result.criterionScores.find(
                            (x) => x.criterionId === crit.id
                          );
                          const cNew = newScoreInfo?.result.criterionScores.find(
                            (x) => x.criterionId === crit.id
                          );
                          const oldVal =
                            cOld && cOld.status === "scored" && cOld.score !== null
                              ? cOld.score
                              : null;
                          const newVal =
                            cNew && cNew.status === "scored" && cNew.score !== null
                              ? cNew.score
                              : null;
                          const delta =
                            oldVal !== null && newVal !== null ? newVal - oldVal : null;
                          return (
                            <div
                              key={crit.id}
                              className="flex items-center justify-between rounded-lg border border-[#EAE6DD] bg-white px-2.5 py-1.5 text-[11px]"
                            >
                              <span className="text-[#434946]">
                                {crit.name}
                                <span className="ml-1 text-[10px] text-[#8A908C]">
                                  {crit.weight}%
                                </span>
                              </span>
                              <span className="flex items-center gap-1.5 font-semibold">
                                <span className="text-[#6B706C]">
                                  {oldVal !== null ? `${oldVal}` : "待验"}
                                </span>
                                <span className="text-[#9A9E9A]">→</span>
                                <span className="text-[#25302C]">
                                  {newScoreInfo
                                    ? newVal !== null
                                      ? `${newVal}`
                                      : "待验"
                                    : "待评"}
                                </span>
                                {delta !== null && delta !== 0 && (
                                  <span
                                    className={`rounded px-1 text-[10px] ${
                                      delta > 0
                                        ? "bg-emerald-100 text-emerald-800"
                                        : "bg-rose-100 text-rose-800"
                                    }`}
                                  >
                                    {delta > 0 ? `+${delta}` : delta}
                                  </span>
                                )}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {relatedTasks.length > 0 && (
                    <div className="space-y-1.5 rounded-xl bg-[#FAF9F6] p-2.5">
                      <div className="font-bold text-[#25302C]">关联修改任务核验状态</div>
                      {relatedTasks.map((rt) => (
                        <div key={rt.id} className="flex items-center justify-between text-[11px]">
                          <span>{rt.title}</span>
                          <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-800">
                            {rt.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {effectiveUser?.role !== "client" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        await runProjectAction("create_review_session", {
                          name: `R${project.reviewSessions.length + 1} · 方案 ${opt.code} ${vNew.label} 同规则复评`,
                          optionIds: [opt.id, ...project.submissions.filter((s) => s.status === "active" && s.optionId !== opt.id).map((s) => s.optionId)],
                          reuseRuleVersionId: activeRule?.id,
                        });
                        setActiveModal(null);
                        setStage("stage2");
                        setRightMainMode("inspector");
                        setStage2Tab("scoring");
                      }}
                      className="w-full rounded-lg bg-[#285C50] py-2 font-semibold text-white hover:bg-[#1F4A40]"
                    >
                      使用新版本 {vNew.label} 发起同规则复评轮次（规则 {activeRule?.code || "S1"}）
                    </button>
                  )}
                </div>
              );
            })()}
            {/* 14. EXPANDED BRIEF DETAIL MODAL (Visual Brief + Hard/Preference/Unconfirmed Constraints) */}
            {activeModal.name === "brief_detail" && project && (() => {
              const bv =
                project.briefVersions.find((b) => b.id === activeModal.data?.briefVersionId) ||
                project.briefVersions.find((b) => b.id === project.activeBriefVersionId);
              if (!bv) return null;
              const spec = bv.visualSpec;
              const isEmptyBrief = bv.items.length === 0;
              return (
                <div className="space-y-4">
                  {/* When Brief is still empty, render ONLY the clean focused composer without extra borders */}
                  {isEmptyBrief && (
                    <BriefDetailPanel
                      project={project}
                      briefVersion={bv}
                      userRole={effectiveUser?.role || "designer"}
                      busy={busy}
                      inModal
                      onAction={runProjectAction}
                      onUploadImage={handleUploadImage}
                    />
                  )}

                  {/* Large Visual Brief Preview (shown first once populated, or below input when blank) */}
                  {spec && !isEmptyBrief && (
                    <div className="overflow-hidden rounded-xl border-2 border-[#6C716E] bg-[#585C5A] p-3 text-white">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-[170px_1fr_190px]">
                        <div className="overflow-hidden rounded-md bg-white p-1.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={spec.whiteModelImageUrl}
                            alt="盒型白模"
                            className="h-[240px] w-full object-contain"
                          />
                        </div>
                        <div className="flex flex-col gap-2">
                          <div className="rounded-md bg-white p-2 text-[#25302C]">
                            <div className="text-[11px] font-semibold">
                              {spec.noticeTitle || "注意事项"} ⚠️
                            </div>
                            <div className="mt-1 text-[10.5px] font-medium text-[#BE2E67]">
                              {spec.noticeSummary}
                            </div>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={spec.noticeImageUrl}
                              alt="注意事项"
                              className="mt-1 h-[84px] w-full object-contain"
                            />
                          </div>
                          <div className="rounded-md bg-white p-1.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={spec.designElementsImageUrl}
                              alt="设计元素"
                              className="h-[96px] w-full object-contain"
                            />
                          </div>
                        </div>
                        <div className="space-y-1.5 px-1 text-[11px] text-white/90">
                          <div className="mb-2 text-lg font-light tracking-wide text-white">
                            brief 卡 · V{bv.versionNumber}
                          </div>
                          <div>
                            <span className="text-white/65">品类：</span>
                            {spec.fields.category || "待补录"}
                          </div>
                          <div>
                            <span className="text-white/65">人群：</span>
                            {spec.fields.audience || "待补录"}
                          </div>
                          <div>
                            <span className="text-white/65">价格带：</span>
                            {spec.fields.priceBand || "待补录"}
                          </div>
                          <div>
                            <span className="text-white/65">竞品对标：</span>
                            {spec.fields.competitorBenchmark || "待补录"}
                          </div>
                          <div>
                            <span className="text-white/65">必要元素：</span>
                            {spec.fields.mandatoryElements || "待补录"}
                          </div>
                          <div className="pt-1.5">
                            <span className="text-white/65">包装尺寸：</span>
                            {spec.fields.dimensions || "待补录"}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Full Constraints Management (Hard / Preference / Unconfirmed) */}
                  {!isEmptyBrief && (
                    <div className="rounded-xl border border-[#E5E1D8] bg-[#FAF9F6]">
                      <BriefDetailPanel
                        project={project}
                        briefVersion={bv}
                        userRole={effectiveUser?.role || "designer"}
                        busy={busy}
                        inModal
                        onAction={runProjectAction}
                        onUploadImage={handleUploadImage}
                      />
                    </div>
                  )}
                </div>
              );
            })()}
            </div>
          </div>
        </div>
      )}
      {/* Shortcuts Cheatsheet Modal (press ?) */}
      {showShortcuts && <ShortcutModal onClose={() => setShowShortcuts(false)} />}
    </div>
  );
}
