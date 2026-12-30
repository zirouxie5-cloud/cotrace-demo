"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MousePointer2,
  Hand,
  MessageCircle,
  Sparkles,
  MessageSquarePlus,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Layers,
  Send,
  Scale,
  Plus,
  GitCompare,
  Copy,
  Eye,
  EyeOff,
  X,
  Check,
  RotateCcw,
  Maximize2,
  Lock,
  Undo2,
  Redo2,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  DEFAULT_COMMENT_FILTERS,
  filterCommentsForView,
  ROLE_PIN_STYLE,
  type CommentFilterState,
} from "@/lib/commentFilters";
import { getShuangxiSampleComment, isShuangxiWalkthroughProject } from "@/lib/shuangxiCase";
import type {
  CanvasEdge,
  CanvasGroup,
  CanvasNode,
  CanvasVersion,
  CommentItem,
  OptionScoreResult,
  Project,
  ReviewSession,
  Role,
  RuleVersion,
  StageId,
  Visibility,
} from "@/lib/types";

interface DraftPin {
  space: "image_percent" | "node_offset" | "canvas";
  x: number;
  y: number;
  targetType: CommentItem["targetType"];
  targetNodeId?: string;
  targetEntityId?: string;
  targetCardType?: CanvasNode["cardType"];
  targetLabel: string;
  optionId?: string;
  optionVersionId?: string;
}

interface CanvasBoardProps {
  project: Project;
  stage: StageId;
  canvasVersion: CanvasVersion | undefined;
  activeReview: ReviewSession | undefined;
  activeRule: RuleVersion | undefined;
  userRole: Role;
  selectedNodeIds: string[];
  onSelectNodes: (ids: string[]) => void;
  onSaveCanvas: (update: {
    nodes?: CanvasNode[];
    edges?: CanvasEdge[];
    groups?: CanvasGroup[];
  }) => void;
  onQuickAction: (action: string, payload?: Record<string, unknown>) => void;
  onClickCriterion: (optionId: string, criterionId: string) => void;
  onQuestionOptionScore?: (optionId: string) => void;
  onOpenVersionCompare: (optionId: string) => void;
  onCreateComment: (payload: Record<string, unknown>) => Promise<boolean>;
  onReplyComment: (commentId: string, content: string) => Promise<void>;
  onToggleResolveComment: (commentId: string, nextStatus: "resolved" | "unresolved") => Promise<void>;
  onConvertComment: (mode: "task" | "rule" | "verify", comment: CommentItem) => void;
  commentFilters: CommentFilterState;
  onUpdateCommentFilters: (patch: Partial<CommentFilterState>) => void;
  onNotify?: (text: string) => void;
  focusedCommentId?: string | null;
  onClearFocusedComment?: () => void;
  highlightedOptionId?: string | null;
}

const KEYWORD_CAT_STYLE: Record<string, { label: string; bg: string; text: string; border: string }> = {
  user_need: { label: "用户需求", bg: "bg-sky-50", text: "text-sky-800", border: "border-sky-200" },
  design_trend: { label: "设计趋势", bg: "bg-emerald-50", text: "text-emerald-800", border: "border-emerald-200" },
  opportunity: { label: "机会点", bg: "bg-amber-50", text: "text-amber-800", border: "border-amber-200" },
  concept_keyword: { label: "概念关键词", bg: "bg-violet-50", text: "text-violet-800", border: "border-violet-200" },
  custom: { label: "自定义", bg: "bg-stone-100", text: "text-stone-700", border: "border-stone-300" },
};

const CONCEPT_STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: { label: "草稿", cls: "bg-stone-100 text-stone-700" },
  pending_review: { label: "待内部评审", cls: "bg-amber-100 text-amber-800" },
  discussing: { label: "讨论中", cls: "bg-sky-100 text-sky-800" },
  approved: { label: "已通过", cls: "bg-emerald-100 text-emerald-800" },
  needs_revision: { label: "需调整", cls: "bg-orange-100 text-orange-800" },
  deferred: { label: "暂缓", cls: "bg-stone-200 text-stone-600" },
};

const STYLE_TAG_CAT_META: Record<
  string,
  { label: string; dot: string; badgeBg: string; badgeText: string }
> = {
  color: { label: "色彩", dot: "#0EA5E9", badgeBg: "bg-sky-50", badgeText: "text-sky-800" },
  typography: { label: "字体", dot: "#8B5CF6", badgeBg: "bg-violet-50", badgeText: "text-violet-800" },
  graphic: { label: "图形", dot: "#10B981", badgeBg: "bg-emerald-50", badgeText: "text-emerald-800" },
  material: { label: "材质", dot: "#D97706", badgeBg: "bg-amber-50", badgeText: "text-amber-800" },
  layout: { label: "构图版式", dot: "#EC4899", badgeBg: "bg-pink-50", badgeText: "text-pink-800" },
  structure: { label: "形态结构", dot: "#475569", badgeBg: "bg-slate-100", badgeText: "text-slate-700" },
  style: { label: "风格", dot: "#285C50", badgeBg: "bg-teal-50", badgeText: "text-teal-800" },
};

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export function CanvasBoard({
  project,
  stage,
  canvasVersion,
  activeReview,
  activeRule,
  userRole,
  selectedNodeIds,
  onSelectNodes,
  onSaveCanvas,
  onQuickAction,
  onClickCriterion,
  onQuestionOptionScore,
  onOpenVersionCompare,
  onCreateComment,
  onReplyComment,
  onToggleResolveComment,
  onConvertComment,
  commentFilters,
  onUpdateCommentFilters,
  onNotify,
  focusedCommentId,
  onClearFocusedComment,
  highlightedOptionId,
}: CanvasBoardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const nodeElemMap = useRef<Map<string, HTMLDivElement>>(new Map());

  // Viewport transform (pan + zoom)
  const [zoom, setZoom] = useState(0.8);
  const [pan, setPan] = useState({ x: 36, y: 24 });
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  zoomRef.current = zoom;
  panRef.current = pan;

  // Figma tool state: default is SELECT ("select" = V)
  const [toolMode, setToolMode] = useState<"select" | "hand" | "comment">("select");
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showZoomMenu, setShowZoomMenu] = useState(false);
  const [showFilterPopover, setShowFilterPopover] = useState(false);

  // Canvas Undo / Redo history stacks (Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y)
  const [undoStack, setUndoStack] = useState<
    { nodes: CanvasNode[]; edges: CanvasEdge[]; groups: CanvasGroup[] }[]
  >([]);
  const [redoStack, setRedoStack] = useState<
    { nodes: CanvasNode[]; edges: CanvasEdge[]; groups: CanvasGroup[] }[]
  >([]);
  const undoStackRef = useRef(undoStack);
  const redoStackRef = useRef(redoStack);
  undoStackRef.current = undoStack;
  redoStackRef.current = redoStack;

  // Confirmation state when deleting cards with downstream references (PRD 4.3)
  const [pendingDeleteConfirm, setPendingDeleteConfirm] = useState<{
    nodeIds: string[];
    reason: string;
  } | null>(null);

  // Marquee selection rectangle (in world coordinates) + live preview ids
  const [marquee, setMarquee] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
  } | null>(null);
  const [marqueePreviewIds, setMarqueePreviewIds] = useState<string[]>([]);

  // Optimistic local state while dragging nodes or groups / resizing groups
  const [localNodes, setLocalNodes] = useState<CanvasNode[] | null>(null);
  const [localGroups, setLocalGroups] = useState<CanvasGroup[] | null>(null);
  const [resizingGroupId, setResizingGroupId] = useState<string | null>(null);
  const [expandedScoreCards, setExpandedScoreCards] = useState<Set<string>>(new Set());
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);

  // Reference image local style hotspot hover/click & per-card visibility state
  const [hoveredStyleTagKey, setHoveredStyleTagKey] = useState<string | null>(null);
  const [pinnedStyleTagKey, setPinnedStyleTagKey] = useState<string | null>(null);
  const [hiddenHotspotRefIds, setHiddenHotspotRefIds] = useState<Set<string>>(new Set());

  // Inline double-click text editing on canvas cards (for fast typing & Ctrl+C / Ctrl+V)
  const [inlineEdit, setInlineEdit] = useState<{
    cardType: string;
    entityId: string;
    field: string;
    value: string;
    initialValue: string;
    multiline: boolean;
  } | null>(null);

  // Figma-style in-place comment state
  const [draftPin, setDraftPin] = useState<DraftPin | null>(null);
  const [draftCommentText, setDraftCommentText] = useState("");
  const [draftVisibility, setDraftVisibility] = useState<Visibility>("shared");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [openCommentId, setOpenCommentId] = useState<string | null>(null);
  const [hoveredCommentId, setHoveredCommentId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");

  const nodes = localNodes ?? canvasVersion?.nodes ?? [];
  const groups = localGroups ?? canvasVersion?.groups ?? [];
  const edges = canvasVersion?.edges ?? [];
  const isReadOnlyCanvas = canvasVersion?.status === "frozen" || userRole === "client";
  const effectiveTool = spacePressed ? "hand" : toolMode;

  // P0 (#25): In Stage 2, only display options participating in the active review round!
  const activeRoundOptionIds = useMemo(() => {
    if (stage !== "stage2" || !activeReview) return null;
    return new Set(activeReview.optionSnapshots.map((s) => s.optionId));
  }, [stage, activeReview]);

  const renderedNodes = useMemo(() => {
    if (!activeRoundOptionIds) return nodes;
    return nodes.filter(
      (n) => n.cardType !== "option" || activeRoundOptionIds.has(n.entityId)
    );
  }, [nodes, activeRoundOptionIds]);

  const renderedNodeIdSet = useMemo(
    () => new Set(renderedNodes.map((n) => n.id)),
    [renderedNodes]
  );

  const renderedEdges = useMemo(
    () =>
      edges.filter(
        (e) => renderedNodeIdSet.has(e.sourceNodeId) && renderedNodeIdSet.has(e.targetNodeId)
      ),
    [edges, renderedNodeIdSet]
  );

  const canInlineEditCards =
    !isReadOnlyCanvas && (userRole === "designer" || userRole === "lead");

  const inlineEditRef = useRef(inlineEdit);
  inlineEditRef.current = inlineEdit;

  const commitInlineEdit = useCallback(() => {
    const curr = inlineEditRef.current;
    if (!curr) return;
    inlineEditRef.current = null;
    setInlineEdit(null);
    const trimmed = curr.value.trim();
    if (canInlineEditCards && trimmed && trimmed !== curr.initialValue.trim()) {
      onQuickAction("update_card_inline", {
        cardType: curr.cardType,
        entityId: curr.entityId,
        field: curr.field,
        value: trimmed,
      });
    }
  }, [canInlineEditCards, onQuickAction]);

  const renderEditableText = (opts: {
    cardType: string;
    entityId: string;
    field: string;
    value: string;
    className: string;
    multiline?: boolean;
    rows?: number;
  }) => {
    const isEditing =
      inlineEdit?.cardType === opts.cardType &&
      inlineEdit?.entityId === opts.entityId &&
      inlineEdit?.field === opts.field;

    if (isEditing) {
      const commonProps = {
        autoFocus: true,
        readOnly: !canInlineEditCards,
        value: inlineEdit.value,
        "data-no-drag": "true",
        onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
          if (!canInlineEditCards) e.currentTarget.select();
        },
        onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
        onClick: (e: React.MouseEvent) => e.stopPropagation(),
        onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
          setInlineEdit((prev) => (prev ? { ...prev, value: e.target.value } : null)),
        onBlur: () => commitInlineEdit(),
        onKeyDown: (e: React.KeyboardEvent) => {
          e.stopPropagation();
          if (e.key === "Escape") {
            setInlineEdit(null);
            return;
          }
          if (!opts.multiline && e.key === "Enter") {
            e.preventDefault();
            commitInlineEdit();
            return;
          }
          if (opts.multiline && (e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            commitInlineEdit();
          }
        },
      };

      if (opts.multiline) {
        return (
          <textarea
            {...commonProps}
            rows={opts.rows || 3}
            className={`w-full select-text rounded-md border border-[#285C50] bg-white px-1.5 py-1 text-[11px] leading-relaxed text-[#25302C] outline-none ring-2 ring-[#285C50]/20 ${opts.className}`}
          />
        );
      }
      return (
        <input
          {...commonProps}
          className={`w-full select-text rounded border border-[#285C50] bg-white px-1.5 py-0.5 text-[#25302C] outline-none ring-2 ring-[#285C50]/20 ${opts.className}`}
        />
      );
    }

    return (
      <div
        onDoubleClick={(e) => {
          if (effectiveTool === "comment") return;
          e.stopPropagation();
          setInlineEdit({
            cardType: opts.cardType,
            entityId: opts.entityId,
            field: opts.field,
            value: opts.value,
            initialValue: opts.value,
            multiline: Boolean(opts.multiline),
          });
        }}
        title={canInlineEditCards ? "双击直接编辑或复制内容" : "双击选中以便复制"}
        className={`cursor-text rounded px-0.5 -mx-0.5 transition hover:bg-[#285C50]/6 ${opts.className}`}
      >
        {opts.value}
      </div>
    );
  };

  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const groupsRef = useRef(groups);
  const selectedIdsRef = useRef(selectedNodeIds);
  nodesRef.current = nodes;
  edgesRef.current = edges;
  groupsRef.current = groups;
  selectedIdsRef.current = selectedNodeIds;

  // Score snapshot lookup for Stage 2 score cards
  const activeScoreSnapshot = useMemo(() => {
    if (!activeReview) return undefined;
    return activeReview.scoreResultSnapshots.find(
      (s) => s.id === activeReview.activeScoreResultSnapshotId
    );
  }, [activeReview]);

  const scoreByOptionId = useMemo(() => {
    const map = new Map<string, OptionScoreResult>();
    if (activeScoreSnapshot) {
      for (const r of activeScoreSnapshot.results) {
        map.set(r.optionId, r);
      }
    }
    return map;
  }, [activeScoreSnapshot]);

  const renderedNodesRef = useRef(renderedNodes);
  renderedNodesRef.current = renderedNodes;

  const selectedNodes = useMemo(
    () => renderedNodes.filter((n) => selectedNodeIds.includes(n.id)),
    [renderedNodes, selectedNodeIds]
  );
  const selectedKeywords = selectedNodes.filter((n) => n.cardType === "keyword");
  const selectedElements = selectedNodes.filter((n) => n.cardType === "element");
  const selectedConcepts = selectedNodes.filter((n) => n.cardType === "concept");
  const selectedOptions = selectedNodes.filter((n) => n.cardType === "option");

  // Filtered comments visible on this stage's canvas (synchronized with right sidebar!)
  const visibleComments = useMemo(
    () =>
      filterCommentsForView(project.comments, {
        stage,
        reviewSessionId: activeReview?.id,
        userRole,
        filters: commentFilters,
        selectedNodeIds,
        selectedOptionIds: selectedOptions.map((o) => o.entityId),
      }),
    [
      project.comments,
      stage,
      activeReview?.id,
      userRole,
      commentFilters,
      selectedNodeIds,
      selectedOptions,
    ]
  );

  // Convert screen (clientX, clientY) to world coordinates
  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - panRef.current.x) / zoomRef.current,
      y: (clientY - rect.top - panRef.current.y) / zoomRef.current,
    };
  }, []);

  // Figma Zoom-to-Fit (Shift + 1): computes exact bounding box of all groups & nodes
  const fitToView = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const allNodes = nodesRef.current;
    const allGroups = groupsRef.current;
    if (allNodes.length === 0 && allGroups.length === 0) {
      setZoom(0.85);
      setPan({ x: 40, y: 40 });
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const g of allGroups) {
      minX = Math.min(minX, g.x);
      minY = Math.min(minY, g.y);
      maxX = Math.max(maxX, g.x + g.w);
      maxY = Math.max(maxY, g.y + g.h);
    }
    for (const n of allNodes) {
      const domEl = nodeElemMap.current.get(n.id);
      const nw = domEl?.offsetWidth || n.w || 280;
      const nh = domEl?.offsetHeight || 220;
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + nw);
      maxY = Math.max(maxY, n.y + nh);
    }

    const padding = 36;
    const contentW = Math.max(200, maxX - minX);
    const contentH = Math.max(200, maxY - minY);
    const availW = Math.max(200, rect.width - padding * 2);
    const availH = Math.max(200, rect.height - padding * 2 - 44);
    const nextZoom = Math.max(0.4, Math.min(1.1, Math.min(availW / contentW, availH / contentH)));
    const nextX = (rect.width - contentW * nextZoom) / 2 - minX * nextZoom;
    const nextY = (rect.height - 44 - contentH * nextZoom) / 2 - minY * nextZoom;

    setZoom(Math.round(nextZoom * 100) / 100);
    setPan({ x: Math.round(nextX), y: Math.round(nextY) });
  }, []);

  // Re-fit smoothly & reset undo/redo when switching canvas version or stage
  useEffect(() => {
    const timer = setTimeout(() => {
      fitToView();
    }, 40);
    setDraftPin(null);
    setOpenCommentId(null);
    setPendingDeleteConfirm(null);
    setUndoStack([]);
    setRedoStack([]);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, canvasVersion?.id]);

  // Clear delete confirmation when selection changes
  useEffect(() => {
    setPendingDeleteConfirm(null);
  }, [selectedNodeIds]);

  // Helper: record current layout snapshot (nodes + edges + groups) onto Undo stack before applying a canvas edit
  const commitCanvasChange = useCallback(
    (next: { nodes?: CanvasNode[]; edges?: CanvasEdge[]; groups?: CanvasGroup[] }) => {
      const currentSnapshot = {
        nodes: structuredClone(canvasVersion?.nodes ?? nodesRef.current),
        edges: structuredClone(canvasVersion?.edges ?? edgesRef.current),
        groups: structuredClone(canvasVersion?.groups ?? groupsRef.current),
      };
      setUndoStack((prev) => [...prev.slice(-39), currentSnapshot]);
      setRedoStack([]);
      onSaveCanvas(next);
    },
    [canvasVersion?.nodes, canvasVersion?.edges, canvasVersion?.groups, onSaveCanvas]
  );

  // Execute actual deletion of selected cards & connected edges (restorable via Ctrl+Z!)
  const executeDeleteNodes = useCallback(
    (idsToDelete: string[]) => {
      if (isReadOnlyCanvas || idsToDelete.length === 0) return;
      const deleteSet = new Set(idsToDelete);
      const nextNodes = (canvasVersion?.nodes ?? nodesRef.current).filter(
        (n) => !deleteSet.has(n.id)
      );
      const nextEdges = (canvasVersion?.edges ?? edgesRef.current).filter(
        (e) => !deleteSet.has(e.sourceNodeId) && !deleteSet.has(e.targetNodeId)
      );
      commitCanvasChange({ nodes: nextNodes, edges: nextEdges });
      onSelectNodes([]);
      setPendingDeleteConfirm(null);
      onNotify?.(`已从画布移除 ${idsToDelete.length} 张卡片（可按 Ctrl+Z 撤销恢复）`);
    },
    [
      canvasVersion?.edges,
      canvasVersion?.nodes,
      commitCanvasChange,
      isReadOnlyCanvas,
      onNotify,
      onSelectNodes,
    ]
  );

  // Request deletion with PRD 4.3 safety checks (frozen snapshot block + downstream impact warning)
  const requestDeleteSelected = useCallback(() => {
    if (isReadOnlyCanvas) {
      onNotify?.("当前画布为只读状态，不可删除卡片");
      return;
    }
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;

    const targets = nodesRef.current.filter((n) => ids.includes(n.id));
    if (targets.length === 0) return;

    // 1. PRD 4.3: Cannot delete snapshots actively locked in a frozen/closed review session
    if (stage === "stage2" && activeReview?.status === "closed") {
      onNotify?.("已冻结评审轮次依赖的历史快照不可删除");
      return;
    }

    const lockedStage2Opt =
      stage === "stage2" &&
      targets.some(
        (t) =>
          t.cardType === "option" &&
          project.reviewSessions.some(
            (rev) =>
              rev.status === "closed" &&
              rev.optionSnapshots.some((s) => s.optionId === t.entityId)
          )
      );
    if (lockedStage2Opt) {
      onNotify?.("所选方案已被冻结评审历史快照引用，不可直接删除（如需退出本轮请使用撤回功能）");
      return;
    }

    // 2. Check downstream references (outgoing edges or core confirmed entities)
    const idSet = new Set(ids);
    const downstreamEdges = edgesRef.current.filter(
      (e) => idSet.has(e.sourceNodeId) && !idSet.has(e.targetNodeId)
    );
    const hasCoreBrief = targets.some((t) => t.cardType === "brief");
    const hasApprovedConcept = targets.some(
      (t) =>
        t.cardType === "concept" &&
        project.concepts.find((c) => c.id === t.entityId)?.status === "approved"
    );

    if (downstreamEdges.length > 0 || hasCoreBrief || hasApprovedConcept) {
      const reasons: string[] = [];
      if (hasCoreBrief) reasons.push("包含项目 Brief 基线卡");
      if (hasApprovedConcept) reasons.push("包含已通过内部评审的概念卡");
      if (downstreamEdges.length > 0)
        reasons.push(`存在 ${downstreamEdges.length} 条下游关联连线`);
      setPendingDeleteConfirm({
        nodeIds: ids,
        reason: `${reasons.join("、")}，移除画布卡片将同时解除相关连线（原始数据保留，可 Ctrl+Z 恢复）。`,
      });
      return;
    }

    executeDeleteNodes(ids);
  }, [
    activeReview?.status,
    executeDeleteNodes,
    isReadOnlyCanvas,
    onNotify,
    project.concepts,
    project.reviewSessions,
    stage,
  ]);

  const handleUndo = useCallback(() => {
    if (isReadOnlyCanvas) return;
    const stack = undoStackRef.current;
    if (stack.length === 0) {
      onNotify?.("没有可撤销的画布操作");
      return;
    }
    const prevSnap = stack[stack.length - 1];
    const currSnap = {
      nodes: structuredClone(canvasVersion?.nodes ?? nodesRef.current),
      edges: structuredClone(canvasVersion?.edges ?? edgesRef.current),
      groups: structuredClone(canvasVersion?.groups ?? groupsRef.current),
    };
    setUndoStack(stack.slice(0, -1));
    setRedoStack((r) => [...r.slice(-39), currSnap]);
    onSaveCanvas({
      nodes: prevSnap.nodes,
      edges: prevSnap.edges,
      groups: prevSnap.groups,
    });
    onNotify?.("已撤销上一步画布操作 (Ctrl+Z)");
  }, [
    canvasVersion?.edges,
    canvasVersion?.groups,
    canvasVersion?.nodes,
    isReadOnlyCanvas,
    onNotify,
    onSaveCanvas,
  ]);

  const handleRedo = useCallback(() => {
    if (isReadOnlyCanvas) return;
    const stack = redoStackRef.current;
    if (stack.length === 0) {
      onNotify?.("没有可重做的画布操作");
      return;
    }
    const nextSnap = stack[stack.length - 1];
    const currSnap = {
      nodes: structuredClone(canvasVersion?.nodes ?? nodesRef.current),
      edges: structuredClone(canvasVersion?.edges ?? edgesRef.current),
      groups: structuredClone(canvasVersion?.groups ?? groupsRef.current),
    };
    setRedoStack(stack.slice(0, -1));
    setUndoStack((u) => [...u.slice(-39), currSnap]);
    onSaveCanvas({
      nodes: nextSnap.nodes,
      edges: nextSnap.edges,
      groups: nextSnap.groups,
    });
    onNotify?.("已重做画布操作 (Ctrl+Shift+Z)");
  }, [
    canvasVersion?.edges,
    canvasVersion?.groups,
    canvasVersion?.nodes,
    isReadOnlyCanvas,
    onNotify,
    onSaveCanvas,
  ]);

  // Smooth pan to focused comment triggered from right sidebar
  useEffect(() => {
    if (!focusedCommentId) return;
    const cmt = project.comments.find((c) => c.id === focusedCommentId);
    if (!cmt) return;
    setOpenCommentId(cmt.id);

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    let worldX: number | null = null;
    let worldY: number | null = null;

    if (cmt.position?.space === "canvas") {
      worldX = cmt.position.x;
      worldY = cmt.position.y;
    } else if (cmt.targetNodeId) {
      const node = nodesRef.current.find((n) => n.id === cmt.targetNodeId);
      if (node) {
        worldX = node.x + (cmt.position?.space === "node_offset" ? cmt.position.x : node.w / 2);
        worldY = node.y + (cmt.position?.space === "node_offset" ? cmt.position.y : 100);
      }
    } else if (cmt.optionId) {
      const node = nodesRef.current.find(
        (n) => n.cardType === "option" && n.entityId === cmt.optionId
      );
      if (node) {
        worldX = node.x + node.w / 2;
        worldY = node.y + 130;
      }
    }

    if (worldX !== null && worldY !== null) {
      const targetZoom = Math.max(zoomRef.current, 0.85);
      setZoom(targetZoom);
      setPan({
        x: Math.round(rect.width / 2 - worldX * targetZoom),
        y: Math.round(rect.height / 2 - worldY * targetZoom),
      });
    }
    onClearFocusedComment?.();
  }, [focusedCommentId, project.comments, onClearFocusedComment]);

  // Native non-passive Wheel listener for Figma Zoom-to-Cursor & smooth Panning
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      // Allow scrolling inside in-place comment popovers
      if ((e.target as HTMLElement)?.closest("[data-comment-popover]")) {
        return;
      }
      e.preventDefault();

      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        const cursorX = e.clientX - rect.left;
        const cursorY = e.clientY - rect.top;
        const prevZoom = zoomRef.current;
        const factor = e.deltaY > 0 ? 0.91 : 1.09;
        const nextZoom = Math.max(0.25, Math.min(2.4, Math.round(prevZoom * factor * 1000) / 1000));
        const worldX = (cursorX - panRef.current.x) / prevZoom;
        const worldY = (cursorY - panRef.current.y) / prevZoom;
        const nextPanX = cursorX - worldX * nextZoom;
        const nextPanY = cursorY - worldY * nextZoom;

        setZoom(nextZoom);
        setPan({ x: nextPanX, y: nextPanY });
      } else {
        setPan((prev) => ({
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }));
      }
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Figma Keyboard Shortcuts (V, H, C, Space, Shift+C, Shift+1, Ctrl+0, Esc, Arrows)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;

      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (
        ((e.ctrlKey || e.metaKey) && key === "z" && e.shiftKey) ||
        ((e.ctrlKey || e.metaKey) && key === "y")
      ) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (key === "v" && !e.ctrlKey && !e.metaKey) {
        setToolMode("select");
        setDraftPin(null);
      } else if (key === "h" && !e.ctrlKey && !e.metaKey) {
        setToolMode("hand");
        setDraftPin(null);
      } else if (key === "c" && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        setToolMode("comment");
        setOpenCommentId(null);
      } else if (key === "c" && e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        onUpdateCommentFilters({ showPins: !commentFilters.showPins });
      } else if ((e.key === "!" || (e.code === "Digit1" && e.shiftKey)) && !e.ctrlKey) {
        e.preventDefault();
        fitToView();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "0") {
        e.preventDefault();
        setZoom(1);
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedIdsRef.current.length > 0 &&
        !isReadOnlyCanvas
      ) {
        e.preventDefault();
        requestDeleteSelected();
      } else if (e.key === "Escape") {
        if (pendingDeleteConfirm) {
          setPendingDeleteConfirm(null);
        } else if (draftPin) {
          setDraftPin(null);
        } else if (openCommentId) {
          setOpenCommentId(null);
        } else if (toolMode === "comment") {
          setToolMode("select");
        } else {
          onSelectNodes([]);
        }
      } else if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) &&
        selectedIdsRef.current.length > 0 &&
        !isReadOnlyCanvas
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 16 : 4;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const nextNodes = nodesRef.current.map((n) =>
          selectedIdsRef.current.includes(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n
        );
        commitCanvasChange({ nodes: nextNodes });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setSpacePressed(false);
      }
    };

    const onBlur = () => setSpacePressed(false);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [
    commentFilters.showPins,
    commitCanvasChange,
    draftPin,
    fitToView,
    handleRedo,
    handleUndo,
    isReadOnlyCanvas,
    onSelectNodes,
    onUpdateCommentFilters,
    openCommentId,
    pendingDeleteConfirm,
    requestDeleteSelected,
    toolMode,
  ]);

  // Global Pan starter (Space+Left, Hand+Left, or Middle-Mouse anywhere!)
  const beginCanvasPan = useCallback((startClientX: number, startClientY: number) => {
    const origX = panRef.current.x;
    const origY = panRef.current.y;
    setIsPanning(true);

    const onMove = (ev: PointerEvent) => {
      setPan({
        x: origX + (ev.clientX - startClientX),
        y: origY + (ev.clientY - startClientY),
      });
    };
    const onUp = () => {
      setIsPanning(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, []);

  // Measure real DOM hit-test for Figma Marquee Selection
  const computeMarqueeHits = useCallback(
    (startX: number, startY: number, currX: number, currY: number) => {
      const minX = Math.min(startX, currX);
      const maxX = Math.max(startX, currX);
      const minY = Math.min(startY, currY);
      const maxY = Math.max(startY, currY);
      return renderedNodesRef.current
        .filter((n) => {
          const domEl = nodeElemMap.current.get(n.id);
          const nw = domEl?.offsetWidth || n.w || 260;
          const nh = domEl?.offsetHeight || 180;
          return n.x + nw >= minX && n.x <= maxX && n.y + nh >= minY && n.y <= maxY;
        })
        .map((n) => n.id);
    },
    []
  );

  // Canvas background pointerDown
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("[data-comment-popover]")) return;
    if ((e.target as HTMLElement).closest("[data-comment-pin]")) return;
    if ((e.target as HTMLElement).closest("[data-floating-ui]")) return;

    setShowAddMenu(false);
    setShowZoomMenu(false);
    setShowFilterPopover(false);
    setPinnedStyleTagKey(null);

    // Middle mouse ALWAYS pans (even over cards!)
    if (e.button === 1) {
      e.preventDefault();
      beginCanvasPan(e.clientX, e.clientY);
      return;
    }

    if (e.button !== 0) return;

    // Hand tool or Spacebar ALWAYS pans (even over cards!)
    if (effectiveTool === "hand") {
      e.preventDefault();
      beginCanvasPan(e.clientX, e.clientY);
      return;
    }

    // Comment mode: clicking blank canvas drops a world-coordinate pin
    if (effectiveTool === "comment") {
      if ((e.target as HTMLElement).closest("[data-canvas-node]")) return;
      if (stage === "stage2" && activeReview?.status === "closed") return;
      const world = screenToWorld(e.clientX, e.clientY);
      setOpenCommentId(null);
      setDraftCommentText("");
      setDraftVisibility(stage === "stage1" ? "internal" : "shared");
      setDraftPin({
        space: "canvas",
        x: Math.round(world.x),
        y: Math.round(world.y),
        targetType: "canvas_pin",
        targetLabel: stage === "stage1" ? "阶段一画布标注" : "阶段二画布标注",
      });
      return;
    }

    // Select mode on blank background: Figma Marquee Selection!
    if ((e.target as HTMLElement).closest("[data-canvas-node]")) return;
    if ((e.target as HTMLElement).closest("[data-group-header]")) return;
    if ((e.target as HTMLElement).closest("[data-group-resize]")) return;

    setOpenCommentId(null);
    setDraftPin(null);

    const startWorld = screenToWorld(e.clientX, e.clientY);
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    let moved = false;
    let latestHits: string[] = [];

    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 4) {
        return;
      }
      moved = true;
      const currWorld = screenToWorld(ev.clientX, ev.clientY);
      setMarquee({
        startX: startWorld.x,
        startY: startWorld.y,
        currX: currWorld.x,
        currY: currWorld.y,
      });
      latestHits = computeMarqueeHits(startWorld.x, startWorld.y, currWorld.x, currWorld.y);
      setMarqueePreviewIds(latestHits);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (moved) {
        if (ev.shiftKey) {
          const merged = Array.from(new Set([...selectedIdsRef.current, ...latestHits]));
          onSelectNodes(merged);
        } else {
          onSelectNodes(latestHits);
        }
      } else {
        onSelectNodes([]);
      }
      setMarquee(null);
      setMarqueePreviewIds([]);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Start dragging a Card (with 4px threshold + window listeners + interactive child guard!)
  const handleNodePointerDown = (e: React.PointerEvent, node: CanvasNode, cardLabel: string) => {
    // Middle mouse or Hand tool passes through to canvas pan!
    if (e.button === 1 || effectiveTool === "hand") {
      e.preventDefault();
      e.stopPropagation();
      beginCanvasPan(e.clientX, e.clientY);
      return;
    }
    if (e.button !== 0) return;

    // Ignore clicks on buttons/inputs/links/popovers inside cards so buttons work cleanly without dragging
    const targetEl = e.target as HTMLElement;
    if (
      targetEl.closest("[data-comment-pin]") ||
      targetEl.closest("[data-comment-popover]")
    ) {
      return;
    }

    // Comment Mode (C): drop an in-place pin right on this card (or on its image)!
    if (effectiveTool === "comment") {
      e.stopPropagation();
      if (stage === "stage2" && activeReview?.status === "closed") return;

      // Check if clicked inside an annotatable packaging image (Option or Reference)
      const imgHost = targetEl.closest("[data-annotatable-image]") as HTMLElement | null;
      if (imgHost) {
        const rect = imgHost.getBoundingClientRect();
        const pctX = Math.max(2, Math.min(98, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
        const pctY = Math.max(2, Math.min(98, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
        const optId = imgHost.dataset.optionId;
        const optVerId = imgHost.dataset.optionVersionId;

        setOpenCommentId(null);
        setDraftCommentText("");
        setDraftVisibility(stage === "stage1" ? "internal" : "shared");
        setDraftPin({
          space: "image_percent",
          x: pctX,
          y: pctY,
          targetType: optId ? "option_region" : "node_pin",
          targetNodeId: node.id,
          targetEntityId: node.entityId,
          targetCardType: node.cardType,
          targetLabel: `${cardLabel} · 局部 (${pctX}%, ${pctY}%)`,
          optionId: optId || undefined,
          optionVersionId: optVerId || undefined,
        });
        return;
      }

      // Otherwise anchor pin to this card's local offset (moves with card!)
      const world = screenToWorld(e.clientX, e.clientY);
      const offsetX = Math.max(12, Math.round(world.x - node.x));
      const offsetY = Math.max(12, Math.round(world.y - node.y));
      setOpenCommentId(null);
      setDraftCommentText("");
      setDraftVisibility(stage === "stage1" ? "internal" : "shared");
      setDraftPin({
        space: "node_offset",
        x: offsetX,
        y: offsetY,
        targetType: "node_pin",
        targetNodeId: node.id,
        targetEntityId: node.entityId,
        targetCardType: node.cardType,
        targetLabel: cardLabel,
        optionId: node.cardType === "option" ? node.entityId : undefined,
        optionVersionId:
          node.cardType === "option"
            ? project.options.find((o) => o.id === node.entityId)?.currentVersionId
            : undefined,
      });
      return;
    }

    if (targetEl.closest("button, input, textarea, select, a, [data-no-drag]")) {
      return;
    }

    e.stopPropagation();

    const alreadySelected = selectedIdsRef.current.includes(node.id);
    let nextSelected = selectedIdsRef.current;
    if (e.shiftKey) {
      nextSelected = alreadySelected
        ? selectedIdsRef.current.filter((id) => id !== node.id)
        : [...selectedIdsRef.current, node.id];
      onSelectNodes(nextSelected);
    } else if (!alreadySelected) {
      nextSelected = [node.id];
      onSelectNodes(nextSelected);
    }

    if (isReadOnlyCanvas) return;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const moveIds = nextSelected.includes(node.id) ? nextSelected : [node.id];
    const origPositions = new Map<string, { x: number; y: number }>();
    for (const id of moveIds) {
      const target = nodesRef.current.find((n) => n.id === id);
      if (target) origPositions.set(id, { x: target.x, y: target.y });
    }

    let didDrag = false;
    let latestNodes: CanvasNode[] | null = null;

    const onMove = (ev: PointerEvent) => {
      if (!didDrag && Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 4) {
        return;
      }
      didDrag = true;
      const dx = (ev.clientX - startClientX) / zoomRef.current;
      const dy = (ev.clientY - startClientY) / zoomRef.current;
      latestNodes = (canvasVersion?.nodes ?? []).map((n) => {
        const orig = origPositions.get(n.id);
        if (!orig) return n;
        return { ...n, x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) };
      });
      setLocalNodes(latestNodes);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (didDrag && latestNodes) {
        commitCanvasChange({ nodes: latestNodes });
      }
      setLocalNodes(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Drag Figma Section / Group header to move the entire group + all child cards together!
  const handleGroupHeaderPointerDown = (e: React.PointerEvent, grp: CanvasGroup) => {
    if (e.button === 1 || effectiveTool === "hand") {
      e.preventDefault();
      e.stopPropagation();
      beginCanvasPan(e.clientX, e.clientY);
      return;
    }
    if (e.button !== 0 || effectiveTool !== "select" || isReadOnlyCanvas) return;
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origGroup = { x: grp.x, y: grp.y };

    // Match cards assigned to this groupId OR visually inside group bounds
    const childOrigPositions = new Map<string, { x: number; y: number }>();
    for (const n of nodesRef.current) {
      const inside =
        n.groupId === grp.id ||
        (n.x >= grp.x - 10 &&
          n.y >= grp.y - 10 &&
          n.x <= grp.x + grp.w &&
          n.y <= grp.y + grp.h);
      if (inside) {
        childOrigPositions.set(n.id, { x: n.x, y: n.y });
      }
    }

    let didDrag = false;
    let latestGroups: CanvasGroup[] | null = null;
    let latestNodes: CanvasNode[] | null = null;

    const onMove = (ev: PointerEvent) => {
      if (!didDrag && Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 4) {
        return;
      }
      didDrag = true;
      const dx = (ev.clientX - startClientX) / zoomRef.current;
      const dy = (ev.clientY - startClientY) / zoomRef.current;

      latestGroups = (canvasVersion?.groups ?? []).map((g) =>
        g.id === grp.id ? { ...g, x: Math.round(origGroup.x + dx), y: Math.round(origGroup.y + dy) } : g
      );
      latestNodes = (canvasVersion?.nodes ?? []).map((n) => {
        const orig = childOrigPositions.get(n.id);
        if (!orig) return n;
        return { ...n, x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) };
      });
      setLocalGroups(latestGroups);
      setLocalNodes(latestNodes);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (didDrag && latestGroups && latestNodes) {
        commitCanvasChange({ groups: latestGroups, nodes: latestNodes });
      }
      setLocalGroups(null);
      setLocalNodes(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Resize Figma Section / Group freely from any of 8 edges/corners (saved & Ctrl+Z undoable!)
  const handleGroupResizePointerDown = (
    e: React.PointerEvent,
    grp: CanvasGroup,
    dir: "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw"
  ) => {
    if (e.button === 1 || effectiveTool === "hand") {
      e.preventDefault();
      e.stopPropagation();
      beginCanvasPan(e.clientX, e.clientY);
      return;
    }
    if (e.button !== 0 || effectiveTool !== "select" || isReadOnlyCanvas) return;
    e.preventDefault();
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const orig = { x: grp.x, y: grp.y, w: grp.w, h: grp.h };
    const MIN_W = 240;
    const MIN_H = 180;

    let didResize = false;
    let latestGroups: CanvasGroup[] | null = null;
    setResizingGroupId(grp.id);

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startClientX) / zoomRef.current;
      const dy = (ev.clientY - startClientY) / zoomRef.current;
      if (!didResize && Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 2) {
        return;
      }
      didResize = true;

      let nextX = orig.x;
      let nextY = orig.y;
      let nextW = orig.w;
      let nextH = orig.h;

      if (dir.includes("e")) {
        nextW = Math.max(MIN_W, Math.round(orig.w + dx));
      }
      if (dir.includes("s")) {
        nextH = Math.max(MIN_H, Math.round(orig.h + dy));
      }
      if (dir.includes("w")) {
        const proposedW = Math.max(MIN_W, Math.round(orig.w - dx));
        nextX = Math.round(orig.x + (orig.w - proposedW));
        nextW = proposedW;
      }
      if (dir.includes("n")) {
        const proposedH = Math.max(MIN_H, Math.round(orig.h - dy));
        nextY = Math.round(orig.y + (orig.h - proposedH));
        nextH = proposedH;
      }

      latestGroups = (canvasVersion?.groups ?? []).map((g) =>
        g.id === grp.id ? { ...g, x: nextX, y: nextY, w: nextW, h: nextH } : g
      );
      setLocalGroups(latestGroups);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setResizingGroupId(null);
      if (didResize && latestGroups) {
        commitCanvasChange({ groups: latestGroups });
      }
      setLocalGroups(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const submitDraftPin = async () => {
    if (!draftPin || !draftCommentText.trim() || submittingComment) return;
    setSubmittingComment(true);
    try {
      const ok = await onCreateComment({
        stage,
        reviewSessionId: stage === "stage2" ? activeReview?.id : undefined,
        optionId: draftPin.optionId,
        optionVersionId: draftPin.optionVersionId,
        targetNodeId: draftPin.targetNodeId,
        targetEntityId: draftPin.targetEntityId,
        targetCardType: draftPin.targetCardType,
        targetLabel: draftPin.targetLabel,
        targetType: draftPin.targetType,
        position: { x: draftPin.x, y: draftPin.y, space: draftPin.space },
        content: draftCommentText.trim(),
        visibility: stage === "stage1" ? "internal" : userRole === "client" ? "shared" : draftVisibility,
      });
      if (ok) {
        setDraftPin(null);
        setDraftCommentText("");
        setToolMode("select");
      }
    } finally {
      setSubmittingComment(false);
    }
  };

  const toggleScoreCard = (optionId: string) => {
    setExpandedScoreCards((prev) => {
      const next = new Set(prev);
      if (next.has(optionId)) next.delete(optionId);
      else next.add(optionId);
      return next;
    });
  };

  // Helper: resolve a pin's world coordinates & compute viewport-clamped popover offset (fixes #27 right-edge clipping!)
  const getPinWorldPos = (pin: {
    space?: "image_percent" | "node_offset" | "canvas";
    x: number;
    y: number;
    targetNodeId?: string;
    optionId?: string;
  }) => {
    if (pin.space === "canvas") {
      return { x: pin.x, y: pin.y };
    }
    const node =
      (pin.targetNodeId ? nodes.find((n) => n.id === pin.targetNodeId) : undefined) ||
      (pin.optionId
        ? nodes.find((n) => n.cardType === "option" && n.entityId === pin.optionId)
        : undefined);
    if (!node) return { x: pin.x, y: pin.y };
    if (pin.space === "node_offset") {
      return { x: node.x + pin.x, y: node.y + pin.y };
    }
    // image_percent inside card (header ~36px, image height ~240px in Stage 2, 208px in Stage 1)
    const imgH = stage === "stage2" ? 240 : 208;
    return {
      x: node.x + (pin.x / 100) * node.w,
      y: node.y + 36 + (pin.y / 100) * imgH,
    };
  };

  const getClampedPopoverStyle = (
    worldPos: { x: number; y: number },
    popW: number,
    popH: number,
    invScale: number
  ): React.CSSProperties => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { left: 36, top: 0 };
    const effScale = Math.max(0.1, zoom * invScale);
    const pinScreenX = pan.x + worldPos.x * zoom;
    const pinScreenY = pan.y + worldPos.y * zoom;

    // Default: open to the right of the pin
    let localLeft = 36;
    const rightEdgeIfRight = pinScreenX + (localLeft - 4 + popW) * effScale;
    if (rightEdgeIfRight > rect.width - 12) {
      // Flip to the left of the pin
      localLeft = -(popW + 8);
      const leftEdgeIfLeft = pinScreenX + (localLeft - 4) * effScale;
      if (leftEdgeIfLeft < 12) {
        const clampedScreenLeft = Math.max(
          12,
          Math.min(rect.width - 12 - popW * effScale, leftEdgeIfLeft)
        );
        localLeft = Math.round((clampedScreenLeft - pinScreenX) / effScale + 4);
      }
    }

    // Clamp vertical position so popover stays clear of top edge & bottom floating dock
    const defaultScreenTop = pinScreenY - 32 * effScale;
    const maxScreenTop = Math.max(12, rect.height - 64 - popH * effScale);
    const clampedScreenTop = Math.max(12, Math.min(maxScreenTop, defaultScreenTop));
    const localTop = Math.round((clampedScreenTop - defaultScreenTop) / effScale);

    return { left: localLeft, top: localTop };
  };

  // Reusable Figma-style Teardrop Comment Pin + In-Place Popover Thread
  const renderTeardropPin = (cmt: CommentItem, stylePos: React.CSSProperties) => {
    const roleStyle = ROLE_PIN_STYLE[cmt.authorRole] || ROLE_PIN_STYLE.designer;
    const isOpen = openCommentId === cmt.id;
    const isHovered = hoveredCommentId === cmt.id;
    const isResolved = cmt.status === "resolved";
    const initial = cmt.authorName.trim().charAt(0) || "?";
    const invScale = Math.max(0.7, Math.min(1.45, 1 / zoom));
    const pinWorld = cmt.position
      ? getPinWorldPos({
          space: cmt.position.space || "image_percent",
          x: cmt.position.x,
          y: cmt.position.y,
          targetNodeId: cmt.targetNodeId,
          optionId: cmt.optionId,
        })
      : { x: 0, y: 0 };
    const hoverPosStyle = isHovered && !isOpen
      ? getClampedPopoverStyle(pinWorld, 224, 96, invScale)
      : undefined;
    const openPosStyle = isOpen
      ? getClampedPopoverStyle(pinWorld, 308, 300, invScale)
      : undefined;

    return (
      <div
        key={cmt.id}
        data-comment-pin="true"
        style={{
          ...stylePos,
          transform: `translate(-4px, -100%) scale(${invScale})`,
          transformOrigin: "4px 100%",
          zIndex: isOpen ? 60 : isHovered ? 50 : 35,
        }}
        className="absolute"
        onMouseEnter={() => setHoveredCommentId(cmt.id)}
        onMouseLeave={() => setHoveredCommentId((prev) => (prev === cmt.id ? null : prev))}
      >
        {/* Figma Teardrop Pin Marker */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setDraftPin(null);
            setOpenCommentId(isOpen ? null : cmt.id);
            setReplyText("");
          }}
          className={`relative flex h-8 w-8 items-center justify-center rounded-full rounded-bl-xs border-2 border-white shadow-md transition hover:scale-110 ${
            isOpen ? "ring-2 ring-[#25302C] scale-110" : ""
          } ${isResolved ? "opacity-55 grayscale-[30%]" : ""}`}
          style={{ backgroundColor: roleStyle.bg }}
          title={`${cmt.authorName}：${cmt.content}`}
        >
          <span className="text-[11px] font-bold text-white">{initial}</span>
          {cmt.visibility === "internal" && (
            <span
              className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white bg-amber-500 text-white"
              title="仅内部可见"
            >
              <Lock className="h-2 w-2" />
            </span>
          )}
          {cmt.replies.length > 0 && cmt.visibility !== "internal" && (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-white bg-[#25302C] px-1 text-[9px] font-bold text-white">
              {cmt.replies.length}
            </span>
          )}
        </button>

        {/* Figma Hover Mini-Preview */}
        {isHovered && !isOpen && (
          <div
            style={hoverPosStyle}
            className="pointer-events-none absolute w-56 rounded-xl border border-[#DFDBD2] bg-white p-2.5 shadow-xl"
          >
            <div className="flex items-center justify-between gap-1 text-[10.5px]">
              <span className="font-bold text-[#25302C]">{cmt.authorName}</span>
              <span className={`rounded px-1 py-0.2 text-[9.5px] font-medium ${roleStyle.badgeBg} ${roleStyle.badgeText}`}>
                {roleStyle.label}
              </span>
            </div>
            <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#464C49]">
              {cmt.content}
            </p>
            <div className="mt-1 text-[9.5px] text-[#858B87]">点击展开气泡回复与处理</div>
          </div>
        )}

        {/* Figma In-Place Expanded Comment Thread Popover */}
        {isOpen && (
          <div
            data-comment-popover="true"
            style={openPosStyle}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute w-[308px] rounded-2xl border border-[#D8D3C8] bg-white shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#EFECE4] px-3 py-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                  style={{ backgroundColor: roleStyle.bg }}
                >
                  {initial}
                </span>
                <span className="truncate text-[11.5px] font-bold text-[#25302C]">
                  {cmt.authorName.replace(/[（(][^）)]*[）)]/g, "").trim() || cmt.authorName}
                </span>
                <span className={`shrink-0 rounded px-1 py-0.2 text-[9px] font-medium ${roleStyle.badgeBg} ${roleStyle.badgeText}`}>
                  {roleStyle.label}
                </span>
                {cmt.visibility === "internal" && (
                  <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-900">
                    仅内部
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onToggleResolveComment(
                      cmt.id,
                      isResolved ? "unresolved" : "resolved"
                    )
                  }
                  className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                    isResolved
                      ? "bg-stone-100 text-stone-700 hover:bg-stone-200"
                      : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  }`}
                  title={isResolved ? "重新打开此评论" : "标为已解决"}
                >
                  {isResolved ? (
                    <>
                      <RotateCcw className="h-3 w-3" /> 重开
                    </>
                  ) : (
                    <>
                      <Check className="h-3 w-3" /> 标为已解决
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setOpenCommentId(null)}
                  className="rounded p-0.5 text-[#757B77] hover:bg-[#F3F1EC]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Body & Replies */}
            <div className="max-h-56 space-y-2 overflow-y-auto p-3 text-xs">
              {cmt.targetLabel && (
                <div className="text-[10px] font-medium text-[#757B77]">
                  锚点：{cmt.targetLabel}
                </div>
              )}
              <p className="text-[11.5px] leading-relaxed text-[#25302C]">{cmt.content}</p>

              {cmt.replies.length > 0 && (
                <div className="space-y-1.5 border-t border-[#F1EEE7] pt-2">
                  {cmt.replies.map((r) => {
                    const rStyle = ROLE_PIN_STYLE[r.authorRole] || ROLE_PIN_STYLE.designer;
                    return (
                      <div key={r.id} className="rounded-lg bg-[#FAF9F6] p-2 text-[11px]">
                        <div className="flex items-center gap-1">
                          <span className="font-semibold text-[#25302C]">
                            {r.authorName.replace(/[（(][^）)]*[）)]/g, "").trim() || r.authorName}
                          </span>
                          <span className={`rounded px-1 text-[9px] ${rStyle.badgeBg} ${rStyle.badgeText}`}>
                            {rStyle.label}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[#454B48]">{r.content}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Quick Reply & Stage 2 Opinion Conversion */}
            <div className="space-y-2 border-t border-[#EFECE4] bg-[#F3F2EE]/75 p-2.5 rounded-b-2xl">
              <div className="flex gap-1.5">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === "Enter" && replyText.trim()) {
                      await onReplyComment(cmt.id, replyText.trim());
                      setReplyText("");
                    }
                  }}
                  placeholder="回复…"
                  className="flex-1 rounded-lg border border-[#DAD5C9] bg-white px-2.5 py-1 text-[11px] outline-none focus:border-[#285C50]"
                />
                <button
                  type="button"
                  disabled={!replyText.trim()}
                  onClick={async () => {
                    if (!replyText.trim()) return;
                    await onReplyComment(cmt.id, replyText.trim());
                    setReplyText("");
                  }}
                  className="rounded-lg bg-[#285C50] px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-45"
                >
                  回复
                </button>
              </div>

              {stage === "stage2" && userRole !== "client" && (
                <div className="flex flex-wrap gap-1 text-[10px]">
                  <button
                    type="button"
                    onClick={() => {
                      onConvertComment("task", cmt);
                      setOpenCommentId(null);
                    }}
                    className="rounded bg-[#EDF5F1] px-2 py-0.5 font-medium text-[#285C50] hover:bg-[#DCECE4]"
                  >
                    转任务
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onConvertComment("rule", cmt);
                      setOpenCommentId(null);
                    }}
                    className="rounded bg-indigo-50 px-2 py-0.5 font-medium text-indigo-800 hover:bg-indigo-100"
                  >
                    转规则
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onConvertComment("verify", cmt);
                      setOpenCommentId(null);
                    }}
                    className="rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-800 hover:bg-amber-100"
                  >
                    待验证
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  // In-place Draft Composer Popover right next to the newly dropped pin!
  const getSampleCommentForDraftPin = () => {
    if (isShuangxiWalkthroughProject(project)) {
      const targetOpt = draftPin?.optionId
        ? project.options.find((o) => o.id === draftPin.optionId)
        : undefined;
      return getShuangxiSampleComment({
        stage,
        userRole,
        visibility: userRole === "client" ? "shared" : draftVisibility,
        option: targetOpt,
        optionCode: targetOpt?.code,
        optionName: targetOpt?.name || draftPin?.targetLabel,
      });
    }
    return stage === "stage1"
      ? "这里的视觉留白与主色调比例不错，建议在正式打样前补充明确腰封字号与环保棉纸克重。"
      : "整体清透质感很好！建议下一版放大腰封上的品名与「3分钟冰萃·0糖」卖点胶囊，并明确单材质可回收内托结构。";
  };

  const renderDraftComposer = (stylePos: React.CSSProperties) => {
    if (!draftPin) return null;
    const roleStyle = ROLE_PIN_STYLE[userRole] || ROLE_PIN_STYLE.designer;
    const invScale = Math.max(0.75, Math.min(1.4, 1 / zoom));
    const draftWorld = getPinWorldPos({
      space: draftPin.space,
      x: draftPin.x,
      y: draftPin.y,
      targetNodeId: draftPin.targetNodeId,
      optionId: draftPin.optionId,
    });
    const draftPopoverStyle = getClampedPopoverStyle(draftWorld, 304, 215, invScale);

    return (
      <div
        data-comment-popover="true"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        style={{
          ...stylePos,
          transform: `translate(-4px, -100%) scale(${invScale})`,
          transformOrigin: "4px 100%",
          zIndex: 70,
        }}
        className="absolute"
      >
        {/* Fresh Teardrop Anchor */}
        <div
          className="flex h-8 w-8 items-center justify-center rounded-full rounded-bl-xs border-2 border-white shadow-lg ring-2 ring-[#25302C]/30"
          style={{ backgroundColor: roleStyle.bg }}
        >
          <MessageCircle className="h-3.5 w-3.5 text-white" />
        </div>

        {/* Popover Input Card — viewport-clamped so right-edge pins open cleanly to the left! */}
        <div
          style={draftPopoverStyle}
          className="absolute w-[304px] rounded-2xl border border-[#285C50] bg-white p-3 shadow-2xl"
        >
          <div className="mb-1.5 flex items-center justify-between gap-1.5">
            <span className="truncate text-[10.5px] font-semibold text-[#285C50]">
              新评论 · {draftPin.targetLabel}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setDraftCommentText(getSampleCommentForDraftPin())}
                title="填入当前案例示例评论，需手动点击发布"
                className="inline-flex items-center gap-0.5 rounded-md border border-[#B9D2C1] bg-[#EDF5F1] px-1.5 py-0.5 text-[10px] font-medium text-[#285C50] hover:bg-[#DCECE4]"
              >
                <Sparkles className="h-2.5 w-2.5" />
                使用示例
              </button>
              <button
                type="button"
                onClick={() => setDraftPin(null)}
                aria-label="关闭评论框"
                className="rounded p-0.5 text-[#757B77] hover:bg-[#F3F1EC]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <textarea
            autoFocus
            rows={3}
            value={draftCommentText}
            onChange={(e) => setDraftCommentText(e.target.value)}
            onKeyDown={(e) => {
              if (e.altKey && e.key.toLowerCase() === "f") {
                e.preventDefault();
                setDraftCommentText(getSampleCommentForDraftPin());
                return;
              }
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                submitDraftPin();
              }
            }}
            placeholder="输入评论或标注意见…"
            className="w-full rounded-lg border border-[#DAD5C9] bg-[#FAF9F6] p-2 text-[11.5px] text-[#25302C] outline-none focus:border-[#285C50] focus:bg-white"
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            {stage === "stage1" ? (
              <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                <Lock className="h-2.5 w-2.5" /> 仅内部团队可见
              </span>
            ) : userRole === "client" ? (
              <span className="text-[10px] text-[#6B706C]">客户和团队可见</span>
            ) : (
              <select
                value={draftVisibility}
                onChange={(e) => setDraftVisibility(e.target.value as Visibility)}
                className="rounded border border-[#DAD5C9] bg-white px-1.5 py-0.5 text-[10.5px]"
              >
                <option value="shared">客户和团队可见</option>
                <option value="internal">仅内部团队可见</option>
              </select>
            )}
            <button
              type="button"
              disabled={submittingComment || !draftCommentText.trim()}
              onClick={submitDraftPin}
              className="inline-flex items-center gap-1 rounded-lg bg-[#285C50] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#1F4A40] disabled:opacity-45"
            >
              <Send className="h-3 w-3" />
              发布
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Get human label for any card node
  const getNodeLabel = (node: CanvasNode): string => {
    if (node.cardType === "brief") return "Brief 卡";
    if (node.cardType === "material")
      return project.materials.find((m) => m.id === node.entityId)?.title.slice(0, 14) || "资料卡";
    if (node.cardType === "keyword")
      return `关键词 · ${project.keywords.find((k) => k.id === node.entityId)?.text || ""}`;
    if (node.cardType === "concept")
      return `概念 · ${project.concepts.find((c) => c.id === node.entityId)?.title.slice(0, 12) || ""}`;
    if (node.cardType === "reference")
      return project.references.find((r) => r.id === node.entityId)?.title.slice(0, 14) || "参考图";
    if (node.cardType === "element")
      return `元素 · ${project.elements.find((e) => e.id === node.entityId)?.label || ""}`;
    if (node.cardType === "direction") return "设计方向卡";
    if (node.cardType === "task") return "创作任务卡";
    if (node.cardType === "rule") return "项目设计规则";
    if (node.cardType === "option") {
      const o = project.options.find((x) => x.id === node.entityId);
      return o ? `方案 ${o.code} · ${o.name}` : "候选方案";
    }
    return node.cardType;
  };

  const renderCardContent = (node: CanvasNode) => {
    const isSelected =
      selectedNodeIds.includes(node.id) || marqueePreviewIds.includes(node.id);
    const ring = isSelected
      ? "ring-2 ring-[#2563EB] border-[#2563EB]"
      : "border-[#E3DFD6] hover:border-[#AEB9B3]";

    // ---- BRIEF CARD ----
    if (node.cardType === "brief") {
      // In Stage 2, always show the latest active Brief version (so recognized Brief V2+ is never stale!)
      const bv =
        (stage === "stage2"
          ? project.briefVersions.find((b) => b.id === project.activeBriefVersionId)
          : undefined) ||
        project.briefVersions.find((b) => b.id === node.entityId) ||
        project.briefVersions.find((b) => b.id === project.activeBriefVersionId);
      if (!bv) return null;

      const spec = bv.visualSpec;
      const fields = spec?.fields;

      if (stage === "stage2" || node.collapsed) {
        return (
          <div
            className={`overflow-hidden rounded-xl border bg-[#525654] text-white shadow-xs transition ${
              isSelected ? "ring-2 ring-[#2563EB] border-[#2563EB]" : "border-[#434745] hover:border-[#8AB4A3]"
            }`}
          >
            <div className="flex items-stretch gap-2.5 p-2.5">
              {spec?.whiteModelImageUrl && (
                <div className="h-[88px] w-[68px] shrink-0 overflow-hidden rounded-md bg-white p-0.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={spec.whiteModelImageUrl}
                    alt="盒型白模"
                    className="h-full w-full object-contain"
                    draggable={false}
                  />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-light tracking-wide text-white">brief 卡</span>
                  <span className="rounded bg-white/15 px-1.5 py-0.5 text-[9.5px] font-medium text-white/90">
                    V{bv.versionNumber}
                  </span>
                </div>
                <div className="mt-1.5 space-y-0.5 text-[10.5px] text-white/85">
                  <div className="truncate">品类：{fields?.category || "待补录"}</div>
                  <div className="truncate">尺寸：{fields?.dimensions || "待补录"}</div>
                  <div className="truncate">价格带：{fields?.priceBand || "待补录"}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onQuickAction("open_brief_detail", { briefVersionId: bv.id })}
                  className="mt-1.5 text-[10px] font-medium text-[#AEE0CD] hover:underline"
                >
                  点击展开完整图文 Brief 与约束明细 →
                </button>
              </div>
            </div>
          </div>
        );
      }

      return (
        <div
          className={`overflow-hidden rounded-xl border-2 bg-[#585C5A] p-2.5 text-white shadow-sm transition ${
            isSelected
              ? "ring-2 ring-[#2563EB] border-[#93C5FD]"
              : "border-[#6C716E] hover:border-[#9AB5A9]"
          }`}
        >
          <div className="grid grid-cols-[152px_1fr_174px] gap-2.5">
            <div className="flex flex-col overflow-hidden rounded-md bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={spec?.whiteModelImageUrl || "/demo/brief-white-model.svg"}
                alt="盒型白模"
                className="h-[258px] w-full object-contain p-1"
                draggable={false}
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="overflow-hidden rounded-md bg-white p-2 text-[#25302C]">
                <div className="flex items-center gap-1 border border-[#E6E3DC] px-2 py-0.5 text-[11px] font-semibold text-[#2A302D]">
                  <span>{spec?.noticeTitle || "注意事项"}</span>
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                </div>
                <p className="mt-1 line-clamp-2 text-[10px] font-medium leading-snug text-[#BE2E67]">
                  {spec?.noticeSummary || "点击展开补充核心注意事项与合规规范"}
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={spec?.noticeImageUrl || "/demo/brief-notice-guide.svg"}
                  alt="注意事项示意"
                  className="mt-1 h-[74px] w-full object-contain"
                  draggable={false}
                />
              </div>

              <div className="flex-1 overflow-hidden rounded-md bg-white p-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={spec?.designElementsImageUrl || "/demo/brief-design-elements.svg"}
                  alt={spec?.designElementsTitle || "设计元素"}
                  className="h-[104px] w-full object-contain"
                  draggable={false}
                />
              </div>
            </div>

            <div className="flex flex-col justify-between px-1 py-0.5">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[20px] font-light tracking-wider text-white">brief 卡</span>
                  {bv.versionNumber > 1 && (
                    <span className="rounded bg-white/15 px-1.5 py-0.5 text-[9.5px] text-white/90">
                      V{bv.versionNumber}
                    </span>
                  )}
                </div>

                <div className="mt-3 space-y-1.5 text-[10.5px] leading-snug text-white/90">
                  <div>
                    <span className="text-white/65">品类：</span>
                    <span>{fields?.category || ""}</span>
                  </div>
                  <div>
                    <span className="text-white/65">人群：</span>
                    <span>{fields?.audience || ""}</span>
                  </div>
                  <div>
                    <span className="text-white/65">价格带：</span>
                    <span>{fields?.priceBand || ""}</span>
                  </div>
                  <div>
                    <span className="text-white/65">竞品对标：</span>
                    <span>{fields?.competitorBenchmark || ""}</span>
                  </div>
                  <div>
                    <span className="text-white/65">必要元素：</span>
                    <span>{fields?.mandatoryElements || ""}</span>
                  </div>
                  <div className="pt-2">
                    <span className="text-white/65">包装尺寸：</span>
                    <span>{fields?.dimensions || ""}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectNodes([node.id]);
                  onQuickAction("open_brief_detail", { briefVersionId: bv.id });
                }}
                className={`mt-2 w-full rounded-md px-2 py-1.5 text-center text-[10.5px] font-semibold text-white transition ${
                  bv.items.length === 0
                    ? "border border-[#5BB396] bg-[#285C50] shadow-sm hover:bg-[#1F4A40]"
                    : "border border-white/25 bg-white/12 font-medium hover:bg-white/22"
                }`}
              >
                {bv.items.length === 0
                  ? "+ 输入客户需求 / 生成 Brief →"
                  : "展开约束明细（硬性/偏好）→"}
              </button>
            </div>
          </div>
        </div>
      );
    }

    // ---- MATERIAL CARD ----
    if (node.cardType === "material") {
      const mat = project.materials.find((m) => m.id === node.entityId);
      if (!mat) return null;
      return (
        <div className={`rounded-xl border bg-[#FFFEFA] p-3 shadow-xs transition ${ring}`}>
          <div className="mb-1 flex items-center justify-between gap-1.5">
            <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
              {mat.entry === "extension" ? "插件采集资料" : "页面助手资料"}
            </span>
            <span className="text-[10px] text-[#7A807C]">高亮 {mat.highlights.length} 项</span>
          </div>
          {renderEditableText({
            cardType: "material",
            entityId: mat.id,
            field: "title",
            value: mat.title,
            className: "line-clamp-1 text-xs font-semibold text-[#25302C]",
          })}
          {renderEditableText({
            cardType: "material",
            entityId: mat.id,
            field: "content",
            value: mat.content,
            multiline: true,
            rows: 3,
            className: "mt-1 line-clamp-3 text-[11px] leading-relaxed text-[#555B57]",
          })}
          <div className="mt-2 flex items-center justify-between text-[10px] text-[#7B817D]">
            <span className="max-w-[190px] truncate">{mat.sourceTitle}</span>
            {mat.isStale && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">
                Brief已更新
              </span>
            )}
          </div>
        </div>
      );
    }

    // ---- KEYWORD CARD ----
    if (node.cardType === "keyword") {
      const kw = project.keywords.find((k) => k.id === node.entityId);
      if (!kw) return null;
      const cat = KEYWORD_CAT_STYLE[kw.category] || KEYWORD_CAT_STYLE.custom;
      return (
        <div className={`rounded-lg border bg-[#FFFEFA] p-2.5 shadow-xs transition ${ring}`}>
          <div className="flex items-center justify-between gap-1">
            <span
              className={`rounded border px-1.5 py-0.5 text-[9.5px] font-medium ${cat.bg} ${cat.text} ${cat.border}`}
            >
              {cat.label}
            </span>
            {kw.isStale && <span className="text-[9.5px] font-semibold text-amber-700">待检查</span>}
          </div>
          {renderEditableText({
            cardType: "keyword",
            entityId: kw.id,
            field: "text",
            value: kw.text,
            className: "mt-1.5 text-xs font-semibold text-[#25302C]",
          })}
          <div className="mt-1 line-clamp-1 text-[10px] text-[#727874]">{kw.sourceTitle}</div>
        </div>
      );
    }

    // ---- CONCEPT CARD ----
    if (node.cardType === "concept") {
      const con = project.concepts.find((c) => c.id === node.entityId);
      if (!con) return null;
      const st = CONCEPT_STATUS_META[con.status] || CONCEPT_STATUS_META.draft;
      return (
        <div className={`rounded-xl border bg-[#FFFEFA] p-3 shadow-xs transition ${ring}`}>
          <div className="mb-1.5 flex items-center justify-between gap-1.5">
            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
              概念卡
            </span>
            <div className="flex items-center gap-1">
              {con.isStale && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-medium text-amber-800">
                  依据更新
                </span>
              )}
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${st.cls}`}>
                {st.label}
              </span>
            </div>
          </div>
          {renderEditableText({
            cardType: "concept",
            entityId: con.id,
            field: "title",
            value: con.title,
            className: "text-xs font-bold text-[#25302C]",
          })}
          {!node.collapsed && (
            <>
              {renderEditableText({
                cardType: "concept",
                entityId: con.id,
                field: "interpretation",
                value: con.interpretation,
                multiline: true,
                rows: 3,
                className: "mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-[#4E5551]",
              })}
              <div className="mt-2 flex items-center justify-between border-t border-[#F0EDE6] pt-1.5 text-[10px] text-[#727874]">
                <span>关联关键词 {con.sourceKeywordIds.length} 个</span>
                <span>依据 {con.briefVersionId.slice(-2).toUpperCase()}</span>
              </div>
            </>
          )}
        </div>
      );
    }

    // ---- REFERENCE IMAGE CARD (minimalist color-coded hotspot dots + hover/click reveal!) ----
    if (node.cardType === "reference") {
      const ref = project.references.find((r) => r.id === node.entityId);
      if (!ref) return null;
      const refImgComments = commentFilters.showPins
        ? visibleComments.filter(
            (c) => c.targetNodeId === node.id && c.position?.space === "image_percent"
          )
        : [];
      const hasDraftOnRefImg =
        draftPin?.targetNodeId === node.id && draftPin.space === "image_percent";
      const hotspotsVisible = !hiddenHotspotRefIds.has(ref.id);

      return (
        <div className={`overflow-visible rounded-xl border bg-[#FFFEFA] shadow-xs transition ${ring}`}>
          <div className="flex items-center justify-between rounded-t-xl border-b border-[#F1EEE7] px-3 py-1.5">
            <span className="text-[10.5px] font-semibold text-[#285C50]">
              参考图 · 风格与元素识别
            </span>
            <div className="flex items-center gap-1.5">
              {ref.localTags.length > 0 && (
                <button
                  type="button"
                  data-no-drag="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setHiddenHotspotRefIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(ref.id)) next.delete(ref.id);
                      else next.add(ref.id);
                      return next;
                    });
                  }}
                  className="inline-flex items-center gap-0.5 rounded bg-[#F4F2EC] px-1.5 py-0.5 text-[9.5px] text-[#555B57] hover:bg-[#E7E3D9]"
                  title={hotspotsVisible ? "隐藏局部热点圆点" : "显示局部热点圆点"}
                >
                  {hotspotsVisible ? (
                    <Eye className="h-2.5 w-2.5" />
                  ) : (
                    <EyeOff className="h-2.5 w-2.5" />
                  )}
                  热点
                </button>
              )}
              <span
                className={`rounded px-1.5 py-0.5 text-[9.5px] ${
                  ref.recognitionStatus === "ready"
                    ? "bg-emerald-50 text-emerald-700"
                    : ref.recognitionStatus === "failed"
                      ? "bg-rose-50 text-rose-700"
                      : "animate-pulse bg-sky-50 text-sky-700"
                }`}
              >
                {ref.recognitionStatus === "ready"
                  ? "已识别"
                  : ref.recognitionStatus === "failed"
                    ? "识别失败"
                    : "AI 识别中…"}
              </span>
            </div>
          </div>
          <div
            data-annotatable-image="true"
            className="relative h-40 w-full bg-[#F5F3EE]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={ref.imageUrl}
              alt={ref.title}
              className="h-full w-full object-cover"
              draggable={false}
            />
            {/* Minimalist Category-Colored Hotspot Dots (Hover or Click to reveal label + explanation!) */}
            {hotspotsVisible &&
              ref.localTags
                .filter((t) => !t.hidden)
                .map((tag) => {
                  const tagKey = `${ref.id}:${tag.id}`;
                  const catMeta = STYLE_TAG_CAT_META[tag.category] || STYLE_TAG_CAT_META.style;
                  const isPinned = pinnedStyleTagKey === tagKey;
                  const isExpanded = isPinned || hoveredStyleTagKey === tagKey;
                  const openLeft = tag.x > 58;

                  return (
                    <div
                      key={tag.id}
                      data-no-drag="true"
                      style={{
                        left: `${tag.x}%`,
                        top: `${tag.y}%`,
                        zIndex: isPinned ? 55 : isExpanded ? 45 : 20,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2"
                      onMouseEnter={() => setHoveredStyleTagKey(tagKey)}
                      onMouseLeave={() =>
                        setHoveredStyleTagKey((prev) => (prev === tagKey ? null : prev))
                      }
                    >
                      {/* Minimalist Unobtrusive Hotspot Dot */}
                      <button
                        type="button"
                        onClick={(e) => {
                          if (effectiveTool === "comment") return;
                          e.stopPropagation();
                          setPinnedStyleTagKey((prev) => (prev === tagKey ? null : tagKey));
                        }}
                        className={`relative flex h-4 w-4 items-center justify-center rounded-full border-2 border-white shadow-md transition duration-150 ${
                          isExpanded ? "scale-125 ring-4 ring-white/50" : "hover:scale-125"
                        }`}
                        style={{ backgroundColor: catMeta.dot }}
                        aria-label={`${catMeta.label}：${tag.label}`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-white/90" />
                      </button>

                      {/* Floating Popover Card on Hover / Click */}
                      {isExpanded && (
                        <div
                          data-no-drag="true"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          className={`absolute top-1/2 w-52 -translate-y-1/2 rounded-xl border border-[#DFDBD2] bg-white/98 p-2.5 shadow-xl backdrop-blur-sm ${
                            openLeft ? "right-6" : "left-6"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${catMeta.badgeBg} ${catMeta.badgeText}`}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: catMeta.dot }}
                              />
                              {catMeta.label} · {tag.role === "primary" ? "主风格" : "点缀"}
                            </span>
                            {tag.uncertain && (
                              <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-medium text-amber-800">
                                待确认
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[11.5px] font-bold text-[#25302C]">
                            {tag.label}
                          </div>
                          <p className="mt-0.5 text-[10.5px] leading-relaxed text-[#525855]">
                            {tag.explanation}
                          </p>
                          {isPinned && userRole !== "client" && (
                            <button
                              type="button"
                              onClick={() => {
                                onQuickAction("collect_element", {
                                  referenceId: ref.id,
                                  label: tag.label,
                                  category: tag.category,
                                  explanation: tag.explanation,
                                  region: { x: tag.x, y: tag.y },
                                });
                                setPinnedStyleTagKey(null);
                              }}
                              className="mt-2 w-full rounded-md bg-[#EDF5F1] py-1 text-[10px] font-semibold text-[#285C50] hover:bg-[#DCECE4]"
                            >
                              + 收藏为元素卡
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
            {refImgComments.map((cmt) =>
              renderTeardropPin(cmt, { left: `${cmt.position!.x}%`, top: `${cmt.position!.y}%` })
            )}
            {hasDraftOnRefImg &&
              renderDraftComposer({ left: `${draftPin.x}%`, top: `${draftPin.y}%` })}
          </div>
          <div className="p-2.5">
            <div className="line-clamp-1 text-xs font-semibold text-[#25302C]">{ref.title}</div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {ref.palette.slice(0, 4).map((hex) => (
                <span
                  key={hex}
                  className="h-3.5 w-3.5 rounded-full border border-black/10"
                  style={{ backgroundColor: hex }}
                  title={hex}
                />
              ))}
              {ref.overallStyles
                .filter((s) => !s.hidden)
                .slice(0, 2)
                .map((st) => (
                  <span
                    key={st.id}
                    className="rounded bg-[#F2F5F3] px-1.5 py-0.5 text-[10px] text-[#284D41]"
                  >
                    {st.role === "primary" ? "主风格" : "点缀"}: {st.label}
                  </span>
                ))}
            </div>
          </div>
        </div>
      );
    }

    // ---- ELEMENT CARD ----
    if (node.cardType === "element") {
      const el = project.elements.find((e) => e.id === node.entityId);
      if (!el) return null;
      return (
        <div className={`rounded-lg border bg-[#FFFEFA] p-2.5 shadow-xs transition ${ring}`}>
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={el.imageUrl}
              alt={el.label}
              className="h-9 w-9 shrink-0 rounded-md border border-[#E5E1D8] object-cover"
              draggable={false}
            />
            <div className="min-w-0 flex-1">
              <span className="rounded bg-teal-50 px-1 py-0.5 text-[9.5px] font-medium text-teal-800">
                元素卡 · {el.category}
              </span>
              {renderEditableText({
                cardType: "element",
                entityId: el.id,
                field: "label",
                value: el.label,
                className: "truncate text-xs font-semibold text-[#25302C]",
              })}
            </div>
          </div>
          {renderEditableText({
            cardType: "element",
            entityId: el.id,
            field: "explanation",
            value: el.explanation,
            multiline: true,
            rows: 2,
            className: "mt-1.5 line-clamp-2 text-[10.5px] text-[#5B625E]",
          })}
        </div>
      );
    }

    // ---- VISUAL DIRECTION CARD ----
    if (node.cardType === "direction") {
      const dir = project.visualDirections.find((d) => d.id === node.entityId);
      if (!dir) return null;
      return (
        <div className={`rounded-xl border bg-[#FFFEFA] p-3 shadow-xs transition ${ring}`}>
          <div className="mb-1 flex items-center justify-between">
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
              设计方向卡
            </span>
            <span className="text-[10px] text-[#6B706C]">元素 {dir.elementIds.length} 项</span>
          </div>
          {renderEditableText({
            cardType: "direction",
            entityId: dir.id,
            field: "title",
            value: dir.title,
            className: "text-xs font-bold text-[#25302C]",
          })}
          {renderEditableText({
            cardType: "direction",
            entityId: dir.id,
            field: "visualNotes",
            value: dir.visualNotes,
            multiline: true,
            rows: 2,
            className: "mt-1 line-clamp-2 text-[11px] text-[#4E5551]",
          })}
          {renderEditableText({
            cardType: "direction",
            entityId: dir.id,
            field: "materialCraft",
            value: dir.materialCraft,
            multiline: true,
            rows: 2,
            className: "mt-1 line-clamp-2 text-[10.5px] text-[#68706C]",
          })}
        </div>
      );
    }

    // ---- CREATIVE TASK CARD ----
    if (node.cardType === "task") {
      const task = project.creativeTasks.find((t) => t.id === node.entityId);
      if (!task) return null;
      return (
        <div className={`rounded-xl border bg-[#FFFEFA] p-3 shadow-xs transition ${ring}`}>
          <div className="mb-1 flex items-center justify-between">
            <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800">
              创作任务卡 · Prompt V{task.promptVersion}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigator.clipboard?.writeText(task.promptText);
                setCopiedTaskId(task.id);
                setTimeout(() => setCopiedTaskId(null), 1500);
              }}
              className="inline-flex items-center gap-0.5 rounded bg-[#F3F1EC] px-1.5 py-0.5 text-[10px] text-[#3B413E] hover:bg-[#E5E1D8]"
            >
              <Copy className="h-2.5 w-2.5" />
              {copiedTaskId === task.id ? "已复制" : "复制提示词"}
            </button>
          </div>
          {renderEditableText({
            cardType: "task",
            entityId: task.id,
            field: "title",
            value: task.title,
            className: "text-xs font-bold text-[#25302C]",
          })}
          {renderEditableText({
            cardType: "task",
            entityId: task.id,
            field: "promptText",
            value: task.promptText,
            multiline: true,
            rows: 3,
            className: "mt-1.5 line-clamp-3 rounded-md bg-[#FAF9F6] p-2 font-mono text-[10px] leading-relaxed text-[#4E5450]",
          })}
        </div>
      );
    }

    // ---- PROJECT DESIGN RULE CARD ----
    if (node.cardType === "rule") {
      const dr = project.designRules.find((r) => r.id === node.entityId);
      if (!dr) return null;
      return (
        <div className={`rounded-xl border bg-[#FFFEFA] p-3 shadow-xs transition ${ring}`}>
          <div className="mb-1 flex items-center justify-between">
            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
              项目设计规则
            </span>
            <span className="text-[10px] text-emerald-700">
              {dr.status === "confirmed" ? "生效中" : "草稿"}
            </span>
          </div>
          {renderEditableText({
            cardType: "rule",
            entityId: dr.id,
            field: "ruleContent",
            value: dr.ruleContent,
            multiline: true,
            rows: 3,
            className: "line-clamp-3 text-[11px] leading-relaxed text-[#2D3330]",
          })}
        </div>
      );
    }

    // ---- DESIGN OPTION CARD (Stage 1 + Stage 2 with Figma Image Pins & Attached Score Card!) ----
    if (node.cardType === "option") {
      const opt = project.options.find((o) => o.id === node.entityId);
      if (!opt) return null;
      const reviewSnap =
        stage === "stage2"
          ? activeReview?.optionSnapshots.find((s) => s.optionId === opt.id)
          : undefined;
      const displayVer =
        opt.versions.find((v) => v.id === (reviewSnap?.optionVersionId || opt.currentVersionId)) ||
        opt.versions[opt.versions.length - 1];

      const optionScore = stage === "stage2" ? scoreByOptionId.get(opt.id) : undefined;
      const isHighlighted = highlightedOptionId === opt.id;

      // Comments pinned directly to this option's packaging image (relative % coords!)
      const optionImagePins = commentFilters.showPins
        ? visibleComments.filter(
            (c) =>
              c.optionId === opt.id &&
              c.position &&
              (c.position.space === "image_percent" || c.targetType === "option_region")
          )
        : [];
      const hasDraftOnThisOptionImg =
        draftPin?.optionId === opt.id && draftPin.space === "image_percent";

      const isScoreExpanded = expandedScoreCards.has(opt.id);

      // Compute compact highlight / bottleneck summary for Direction 1 slim score card
      const scoredDims = optionScore
        ? activeRule?.criteria
            .map((crit) => {
              const cs = optionScore.criterionScores.find((x) => x.criterionId === crit.id);
              return cs && cs.score !== null && cs.status === "scored"
                ? { crit, score: cs.score }
                : null;
            })
            .filter(Boolean) as { crit: NonNullable<typeof activeRule>["criteria"][number]; score: number }[]
        : [];
      const topDim = scoredDims.length > 0
        ? [...scoredDims].sort((a, b) => b.score - a.score)[0]
        : null;
      const lowDim = scoredDims.length > 1
        ? [...scoredDims].sort((a, b) => a.score - b.score)[0]
        : null;

      return (
        <div className="space-y-2">
          <div
            className={`overflow-visible rounded-xl border bg-[#FFFEFA] shadow-xs transition ${
              isHighlighted ? "ring-2 ring-amber-500 border-amber-500" : ring
            } ${reviewSnap?.withdrawn ? "opacity-60" : ""}`}
          >
            <div className="flex items-center justify-between rounded-t-xl border-b border-[#F1EEE7] px-3 py-1.5">
              <div className="flex items-center gap-1.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#25302C] text-[10.5px] font-bold text-white">
                  {opt.code}
                </span>
                <div className="min-w-0 max-w-[160px]">
                  {renderEditableText({
                    cardType: "option",
                    entityId: opt.id,
                    field: "name",
                    value: opt.name,
                    className: "truncate text-xs font-bold text-[#25302C]",
                  })}
                </div>
              </div>
              <div className="flex items-center gap-1">
                {opt.versions.length > 1 && (
                  <>
                    <span className="rounded bg-[#F2F0EA] px-1.5 py-0.5 text-[10px] font-semibold text-[#3C423F]">
                      {displayVer?.label || "V1"}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenVersionCompare(opt.id);
                      }}
                      className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1.5 py-0.5 text-[9.5px] font-medium text-sky-800 hover:bg-sky-100"
                      title="新旧版本对比"
                    >
                      <GitCompare className="h-2.5 w-2.5" />
                      对比
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Packaging Image — Enlarged in Stage 2 (Direction 1) so design details shine! */}
            <div
              data-annotatable-image="true"
              data-option-id={opt.id}
              data-option-version-id={displayVer?.id}
              className={`relative w-full bg-[#FAF9F7] p-2 ${
                stage === "stage2" ? "h-60" : "h-52"
              } ${
                effectiveTool === "comment" ? "ring-2 ring-inset ring-[#285C50]/40" : ""
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={displayVer?.imageUrl || "/demo/option-a-v1.svg"}
                alt={opt.name}
                className="h-full w-full object-contain"
                draggable={false}
              />

              {/* Teardrop Pins anchored to relative % */}
              {optionImagePins.map((cmt) =>
                renderTeardropPin(cmt, { left: `${cmt.position!.x}%`, top: `${cmt.position!.y}%` })
              )}

              {/* In-place Draft Composer */}
              {hasDraftOnThisOptionImg &&
                renderDraftComposer({ left: `${draftPin.x}%`, top: `${draftPin.y}%` })}
            </div>

            {(stage === "stage1" ||
              reviewSnap?.withdrawn ||
              opt.status === "confirmed" ||
              optionImagePins.length > 0) && (
              <div className="flex items-center justify-between rounded-b-xl border-t border-[#F1EEE7] px-3 py-1.5 text-[10.5px]">
                <span className="truncate text-[#636965]">
                  {reviewSnap?.withdrawn
                    ? `已撤回：${reviewSnap.withdrawnReason || ""}`
                    : opt.status === "confirmed"
                      ? "已最终确认"
                      : stage === "stage1"
                        ? opt.status === "submitted"
                          ? "已送审阶段二"
                          : opt.shortlistNote || "初筛草稿"
                        : ""}
                </span>
                {optionImagePins.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenCommentId(optionImagePins[0].id);
                    }}
                    className="shrink-0 rounded bg-[#EDF5F1] px-1.5 py-0.5 text-[10px] font-medium text-[#285C50] hover:bg-[#DCECE4]"
                  >
                    {optionImagePins.length} 条图钉标注
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Direction 1 (#22/#23): Slim Score Summary Card on Canvas (expandable on demand!) */}
          {stage === "stage2" && activeReview && activeRule && (
            <div className="rounded-xl border border-[#DDD8CD] bg-[#FCFBF8] p-2.5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {optionScore ? (
                    optionScore.computed.rankEligible ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                        {optionScore.computed.displayScore} 分
                        {optionScore.computed.rank
                          ? ` · ${optionScore.computed.isTied ? "并列 " : ""}#${optionScore.computed.rank}`
                          : ""}
                      </span>
                    ) : (
                      <span
                        title={
                          optionScore.computed.evaluatedWeightCoverage > 0 &&
                          optionScore.computed.evaluatedWeightCoverage < 100
                            ? `已评权重小计 ${optionScore.computed.partialContribution}/${optionScore.computed.evaluatedWeightCoverage}（不作百分制总分，暂不排名）`
                            : "存在待验证项，暂不参与正式排名"
                        }
                        className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800"
                      >
                        {optionScore.computed.evaluatedWeightCoverage > 0 &&
                        optionScore.computed.evaluatedWeightCoverage < 100
                          ? `已评 ${optionScore.computed.partialContribution}/${optionScore.computed.evaluatedWeightCoverage} · 暂不排名`
                          : "暂不排名 · 待验证"}
                      </span>
                    )
                  ) : (
                    <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] text-stone-700">
                      待评分
                    </span>
                  )}
                  {optionScore && (
                    <span
                      className={`inline-flex items-center gap-0.5 text-[10px] font-medium ${
                        optionScore.computed.hardStatus === "pass"
                          ? "text-emerald-700"
                          : optionScore.computed.hardStatus === "fail"
                            ? "text-rose-700"
                            : "text-amber-700"
                      }`}
                    >
                      {optionScore.computed.hardStatus === "pass" ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" /> 硬性通过
                        </>
                      ) : optionScore.computed.hardStatus === "fail" ? (
                        <>
                          <ShieldAlert className="h-3 w-3" /> 硬性未过
                        </>
                      ) : (
                        <>
                          <Clock className="h-3 w-3" /> 硬性待验
                        </>
                      )}
                    </span>
                  )}
                </div>

                {optionScore && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleScoreCard(opt.id);
                    }}
                    className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium text-[#5B625E] hover:bg-[#ECE8DF]"
                  >
                    {isScoreExpanded ? "收起" : "分项"}
                    {isScoreExpanded ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                )}
              </div>

              {/* Compact 1-line summary when collapsed */}
              {!isScoreExpanded && optionScore && (
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[10.5px]">
                  {!optionScore.computed.rankEligible &&
                  optionScore.computed.ineligibilityReasons.length > 0 ? (
                    <span className="truncate text-amber-800">
                      {optionScore.computed.ineligibilityReasons[0]}
                    </span>
                  ) : topDim ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClickCriterion(opt.id, (lowDim || topDim).crit.id);
                      }}
                      className="truncate text-left text-[#555B57] hover:text-[#285C50]"
                      title="点击在右侧查看评分依据"
                    >
                      强项 {topDim.crit.name} {topDim.score}/5
                      {lowDim && lowDim.crit.id !== topDim.crit.id
                        ? ` · 弱项 ${lowDim.crit.name} ${lowDim.score}/5`
                        : ""}
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onQuestionOptionScore) {
                        onQuestionOptionScore(opt.id);
                      } else {
                        onClickCriterion(opt.id, activeRule.criteria[0]?.id || "");
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-0.5 font-medium text-[#285C50] hover:underline"
                  >
                    <MessageSquarePlus className="h-3 w-3" />
                    提意见
                  </button>
                </div>
              )}

              {/* Full 5-dimension drill-down on demand */}
              {isScoreExpanded && optionScore && (
                <div className="mt-2 space-y-1.5 border-t border-[#EFECE4] pt-2">
                  <div className="space-y-1">
                    {activeRule.criteria.map((crit) => {
                      const cs = optionScore.criterionScores.find((x) => x.criterionId === crit.id);
                      const isMissing = !cs || cs.score === null || cs.status !== "scored";
                      return (
                        <button
                          key={crit.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onClickCriterion(opt.id, crit.id);
                          }}
                          title={`点击在右侧查看「${crit.name}」评分依据`}
                          className="group flex w-full items-center justify-between gap-1.5 rounded-md px-1.5 py-1 text-left text-[11px] transition hover:bg-[#E7F0EC]"
                        >
                          <span className="w-[104px] shrink-0 truncate text-[#373D3A] group-hover:text-[#1F4A3D]">
                            {crit.name}
                          </span>
                          <div className="flex flex-1 items-center gap-1.5">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E8E4DA]">
                              {!isMissing && (
                                <div
                                  className="h-full rounded-full bg-[#285C50]"
                                  style={{ width: `${((cs.score ?? 0) / 5) * 100}%` }}
                                />
                              )}
                            </div>
                            <span
                              className={`w-10 text-right font-semibold ${
                                isMissing ? "text-amber-700" : "text-[#25302C]"
                              }`}
                            >
                              {isMissing ? "待验证" : `${cs.score}/5`}
                            </span>
                            <ChevronRight className="h-3 w-3 shrink-0 text-[#9CA39F] transition group-hover:translate-x-0.5 group-hover:text-[#285C50]" />
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {!optionScore.computed.rankEligible &&
                    optionScore.computed.ineligibilityReasons.length > 0 && (
                      <div className="rounded-md bg-amber-50 px-2 py-1 text-[10px] text-amber-800">
                        暂不排名：{optionScore.computed.ineligibilityReasons[0]}
                      </div>
                    )}

                  <div className="flex items-center justify-end border-t border-[#EFECE4] pt-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onQuestionOptionScore) {
                          onQuestionOptionScore(opt.id);
                        } else {
                          onClickCriterion(opt.id, activeRule.criteria[0]?.id || "");
                        }
                      }}
                      className="inline-flex items-center gap-0.5 font-medium text-[#285C50] hover:underline"
                    >
                      <MessageSquarePlus className="h-3 w-3" />
                      对评分提意见
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    return null;
  };

  // World-level canvas comments (space === "canvas")
  const canvasSpaceComments = commentFilters.showPins
    ? visibleComments.filter((c) => c.position?.space === "canvas")
    : [];

  const cursorClass =
    effectiveTool === "hand"
      ? isPanning
        ? "cursor-grabbing"
        : "cursor-grab"
      : effectiveTool === "comment"
        ? "cursor-crosshair"
        : "cursor-default";

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden">
      {/* Frozen history banner */}
      {canvasVersion?.status === "frozen" && (
        <div
          data-floating-ui="true"
          className="z-20 flex items-center justify-between border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900"
        >
          <span>当前正在查看历史只读画布「{canvasVersion.name}」，不可直接修改布局。</span>
          {userRole !== "client" && (
            <button
              type="button"
              onClick={() =>
                onQuickAction("create_canvas_version", {
                  stage,
                  fromCanvasId: canvasVersion.id,
                })
              }
              className="rounded-md bg-amber-700 px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-amber-800"
            >
              基于此历史创建新草稿
            </button>
          )}
        </div>
      )}

      {/* Top Centered Status / Contextual Action Bar (clean, single row, never collides!) */}
      {effectiveTool === "comment" ? (
        <div
          data-floating-ui="true"
          className="absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-[#285C50] bg-[#285C50] px-4 py-1.5 text-[11.5px] font-medium text-white shadow-lg"
        >
          <MessageCircle className="h-3.5 w-3.5" />
          <span>点击画面添加评论</span>
          <button
            type="button"
            onClick={() => {
              setToolMode("select");
              setDraftPin(null);
            }}
            className="ml-1 rounded-full bg-white/20 px-2 py-0.5 text-[10.5px] hover:bg-white/30"
          >
            退出标注
          </button>
        </div>
      ) : selectedNodes.length > 0 ? (
        <div
          data-floating-ui="true"
          className="absolute top-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-[#D8D3C8] bg-[#FFFEFA]/96 px-3.5 py-1.5 shadow-lg backdrop-blur-xs"
        >
          <span className="shrink-0 text-[11px] font-semibold text-[#25302C]">
            已选 {selectedNodes.length} 项
          </span>
          <div className="h-3.5 w-px shrink-0 bg-[#E3DFD6]" />

          {stage === "stage1" && selectedKeywords.length >= 1 && userRole !== "client" && (
            <button
              type="button"
              onClick={() =>
                onQuickAction("open_combine_concept", {
                  keywordIds: selectedKeywords.map((k) => k.entityId),
                })
              }
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#285C50] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1F4A40]"
            >
              <Sparkles className="h-3 w-3" />
              用所选词创建概念
            </button>
          )}

          {stage === "stage1" && selectedConcepts.length >= 1 && userRole !== "client" && (
            <button
              type="button"
              onClick={() =>
                onQuickAction("open_internal_review", {
                  conceptIds: selectedConcepts.map((c) => c.entityId),
                })
              }
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-amber-800"
            >
              <Layers className="h-3 w-3" />
              发起内部概念评审
            </button>
          )}

          {stage === "stage1" && selectedElements.length >= 1 && userRole !== "client" && (
            <button
              type="button"
              onClick={() =>
                onQuickAction("open_combine_direction", {
                  elementIds: selectedElements.map((el) => el.entityId),
                })
              }
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#285C50] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1F4A40]"
            >
              <Plus className="h-3 w-3" />
              组合为设计方向
            </button>
          )}

          {stage === "stage1" && selectedOptions.length >= 1 && userRole !== "client" && (
            <button
              type="button"
              onClick={() =>
                onQuickAction("open_stage2_handoff", {
                  optionIds: selectedOptions.map((o) => o.entityId),
                })
              }
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#27496D] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1D3752]"
            >
              <Send className="h-3 w-3" />
              提交 {selectedOptions.length} 套方案评审
            </button>
          )}

          {stage === "stage2" && selectedOptions.length >= 1 && userRole !== "client" && (
            <button
              type="button"
              onClick={() =>
                onQuickAction("start_smart_review", {
                  optionIds: selectedOptions.map((o) => o.entityId),
                })
              }
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#285C50] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1F4A40]"
            >
              <Scale className="h-3 w-3" />
              为所选 {selectedOptions.length} 套发起新一轮评审
            </button>
          )}

          {!isReadOnlyCanvas && (
            <>
              <div className="h-3.5 w-px shrink-0 bg-[#E3DFD6]" />
              <button
                type="button"
                onClick={requestDeleteSelected}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                title="移除选中卡片 (Delete / Backspace，支持 Ctrl+Z 撤销)"
              >
                <Trash2 className="h-3 w-3" />
                删除
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onSelectNodes([])}
            className="shrink-0 whitespace-nowrap text-[11px] text-[#6B706C] hover:text-[#25302C]"
          >
            取消
          </button>
        </div>
      ) : null}

      {/* PRD 4.3 Downstream Impact Confirmation Bar when deleting referenced cards */}
      {pendingDeleteConfirm && (
        <div
          data-floating-ui="true"
          className="absolute top-14 left-1/2 z-40 flex max-w-lg -translate-x-1/2 items-center gap-2.5 rounded-2xl border border-rose-300 bg-rose-50/98 px-4 py-2 text-xs text-rose-900 shadow-xl backdrop-blur-xs"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          <span className="leading-snug">{pendingDeleteConfirm.reason}</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => executeDeleteNodes(pendingDeleteConfirm.nodeIds)}
              className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
            >
              确认移除
            </button>
            <button
              type="button"
              onClick={() => setPendingDeleteConfirm(null)}
              className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-800 hover:bg-rose-50"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* INFINITE FIGMA DOT-GRID CANVAS SURFACE */}
      <div
        ref={containerRef}
        onPointerDown={handleCanvasPointerDown}
        onAuxClick={(e) => e.button === 1 && e.preventDefault()}
        style={{
          backgroundColor: "#F3F2EE",
          backgroundImage: `radial-gradient(#CFCAC0 ${Math.max(0.9, 1.15 * zoom)}px, transparent 1px)`,
          backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
        className={`relative flex-1 select-none overflow-hidden ${cursorClass}`}
      >
        {/* World Origin Layer (truly infinite — no fixed clipping bounds!) */}
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "0 0",
          }}
          className="relative h-0 w-0 overflow-visible"
        >
          {/* Draggable & 8-Direction Resizable Figma Sections / Groups */}
          {groups.map((grp) => {
            const canResize = !isReadOnlyCanvas && effectiveTool === "select";
            const isResizingThis = resizingGroupId === grp.id;
            return (
              <div
                key={grp.id}
                style={{
                  left: grp.x,
                  top: grp.y,
                  width: grp.w,
                  height: grp.h,
                  backgroundColor: grp.color,
                }}
                className={`pointer-events-none absolute rounded-2xl border transition-colors ${
                  isResizingThis
                    ? "border-2 border-[#2563EB] shadow-md"
                    : "border-[#DDD8CE]"
                }`}
              >
                <div
                  data-group-header="true"
                  onPointerDown={(e) => handleGroupHeaderPointerDown(e, grp)}
                  className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-tl-2xl rounded-br-xl px-3.5 py-1.5 text-xs font-semibold tracking-wide text-[#505753] transition hover:bg-black/5 ${
                    canResize ? "cursor-grab active:cursor-grabbing" : ""
                  }`}
                  title={canResize ? "拖拽标题移动分组；拖拽四周边缘或四角可自由拉大缩小" : undefined}
                >
                  {stage === "stage2" &&
                  activeReview &&
                  (grp.id === "grp_s2_cand" || grp.title.includes("候选方案"))
                    ? `${activeReview.code.replace(/^R(\d+)$/i, "第 $1 轮")}参评方案（${activeReview.optionSnapshots.length}）`
                    : grp.title}
                </div>

                {/* Walkthrough-ONLY quick sample import helpers (STRICTLY hidden in real/custom/legacy projects!) */}
                {isShuangxiWalkthroughProject(project) &&
                  stage === "stage1" &&
                  userRole !== "client" &&
                  !isReadOnlyCanvas && (() => {
                    if (grp.id === "grp_brief" && project.materials.length === 0) {
                      return (
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onQuickAction("quick_import_sample_material");
                          }}
                          className="pointer-events-auto absolute top-2.5 right-3 inline-flex items-center gap-1 rounded-lg border border-[#B9D2C1] bg-[#FFFEFA]/95 px-2.5 py-1 text-[11px] font-medium text-[#285C50] shadow-2xs transition hover:border-[#285C50] hover:bg-[#EDF5F1]"
                          title="仅演示项目可见：一键导入品牌元素观察与纸面表现假设"
                        >
                          <Sparkles className="h-3 w-3" />
                          一键导入调研示例
                        </button>
                      );
                    }
                    if (grp.id === "grp_concept" && project.concepts.length === 0) {
                      return (
                        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickAction("quick_import_sample_concept");
                            }}
                            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-[#B9D2C1] bg-[#FFFEFA]/95 px-3.5 py-2 text-xs font-semibold text-[#285C50] shadow-xs transition hover:border-[#285C50] hover:bg-[#EDF5F1]"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            一键导入概念示例
                          </button>
                          <span className="mt-1.5 text-[10.5px] text-[#7A807C]">
                            生成「一枚囍字，三种纸上春意」概念卡并发起内部评审
                          </span>
                        </div>
                      );
                    }
                    if (grp.id === "grp_visual" && project.references.length === 0) {
                      return (
                        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickAction("quick_import_sample_reference");
                            }}
                            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-[#B9D2C1] bg-[#FFFEFA]/95 px-3.5 py-2 text-xs font-semibold text-[#285C50] shadow-xs transition hover:border-[#285C50] hover:bg-[#EDF5F1]"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            一键导入 4 份视觉参考
                          </button>
                          <span className="mt-1.5 text-[10.5px] text-[#7A807C]">
                            导入 01 囍字及春窗 / 叠绢 / 玉兰纸面参考并分析元素
                          </span>
                        </div>
                      );
                    }
                    if (grp.id === "grp_options" && project.options.length === 0) {
                      return (
                        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickAction("quick_import_sample_options");
                            }}
                            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-[#B9D2C1] bg-[#FFFEFA]/95 px-4 py-2 text-xs font-semibold text-[#285C50] shadow-xs transition hover:border-[#285C50] hover:bg-[#EDF5F1]"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            一键导入 A/B/C 三套首轮方案
                          </button>
                          <span className="mt-1.5 text-[10.5px] text-[#7A807C]">
                            导入 A 春窗 / B 叠绢 / C 玉兰首轮 V1 方案，可直接框选提交至阶段二评审
                          </span>
                        </div>
                      );
                    }
                    return null;
                  })()}

                {/* Live Figma W × H dimension badge while resizing */}
                {isResizingThis && (
                  <div className="pointer-events-none absolute right-3 bottom-3 rounded-md bg-[#2563EB] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-white shadow-sm">
                    {grp.w} × {grp.h}
                  </div>
                )}

                {/* 8 Resize Handles (4 edges + 4 corners) */}
                {canResize && (
                  <>
                    {/* Top / Bottom / Left / Right edges */}
                    <div
                      data-group-resize="n"
                      onPointerDown={(e) => handleGroupResizePointerDown(e, grp, "n")}
                      className="pointer-events-auto absolute -top-1.5 right-3 left-3 h-3 cursor-ns-resize rounded-full hover:bg-[#2563EB]/25"
                    />
                    <div
                      data-group-resize="s"
                      onPointerDown={(e) => handleGroupResizePointerDown(e, grp, "s")}
                      className="pointer-events-auto absolute right-3 -bottom-1.5 left-3 h-3 cursor-ns-resize rounded-full hover:bg-[#2563EB]/25"
                    />
                    <div
                      data-group-resize="w"
                      onPointerDown={(e) => handleGroupResizePointerDown(e, grp, "w")}
                      className="pointer-events-auto absolute top-3 bottom-3 -left-1.5 w-3 cursor-ew-resize rounded-full hover:bg-[#2563EB]/25"
                    />
                    <div
                      data-group-resize="e"
                      onPointerDown={(e) => handleGroupResizePointerDown(e, grp, "e")}
                      className="pointer-events-auto absolute top-3 -right-1.5 bottom-3 w-3 cursor-ew-resize rounded-full hover:bg-[#2563EB]/25"
                    />

                    {/* 4 Corners */}
                    <div
                      data-group-resize="nw"
                      onPointerDown={(e) => handleGroupResizePointerDown(e, grp, "nw")}
                      className="pointer-events-auto absolute -top-2 -left-2 h-4 w-4 cursor-nwse-resize rounded-full hover:bg-[#2563EB]/40"
                    />
                    <div
                      data-group-resize="ne"
                      onPointerDown={(e) => handleGroupResizePointerDown(e, grp, "ne")}
                      className="pointer-events-auto absolute -top-2 -right-2 h-4 w-4 cursor-nesw-resize rounded-full hover:bg-[#2563EB]/40"
                    />
                    <div
                      data-group-resize="sw"
                      onPointerDown={(e) => handleGroupResizePointerDown(e, grp, "sw")}
                      className="pointer-events-auto absolute -bottom-2 -left-2 h-4 w-4 cursor-nesw-resize rounded-full hover:bg-[#2563EB]/40"
                    />
                    <div
                      data-group-resize="se"
                      onPointerDown={(e) => handleGroupResizePointerDown(e, grp, "se")}
                      title="拖拽缩放此分组区域大小"
                      className="pointer-events-auto group/se absolute -right-1.5 -bottom-1.5 flex h-5 w-5 cursor-nwse-resize items-center justify-center rounded-br-2xl hover:bg-[#2563EB]/25"
                    >
                      <svg
                        width="10"
                        height="10"
                        viewBox="0 0 10 10"
                        className="text-[#9E998E] transition group-hover/se:text-[#2563EB]"
                      >
                        <path
                          d="M9 1L1 9M9 5L5 9"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {/* Explicit Business Lineage SVG Edges */}
          <svg
            width="1"
            height="1"
            className="pointer-events-none absolute top-0 left-0 overflow-visible"
          >
            <defs>
              <marker
                id="arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 8 5 L 0 9 z" fill="#9FA8A3" />
              </marker>
            </defs>
            {renderedEdges.map((edge) => {
              const src = renderedNodes.find((n) => n.id === edge.sourceNodeId);
              const dst = renderedNodes.find((n) => n.id === edge.targetNodeId);
              if (!src || !dst) return null;
              const x1 = src.x + src.w;
              const y1 = src.y + 52;
              const x2 = dst.x;
              const y2 = dst.y + 52;
              const mx = (x1 + x2) / 2;
              const d = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
              return (
                <g key={edge.id}>
                  <path
                    d={d}
                    fill="none"
                    stroke="#A6AFA9"
                    strokeWidth="1.6"
                    strokeDasharray="4 3"
                    markerEnd="url(#arrow)"
                  />
                  {edge.relationLabel && (
                    <text
                      x={mx}
                      y={(y1 + y2) / 2 - 5}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#727A75"
                    >
                      {edge.relationLabel}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Canvas Cards + Node-Offset Comment Pins (travel with card!) */}
          {renderedNodes.map((node) => {
            const label = getNodeLabel(node);
            const nodeOffsetPins = commentFilters.showPins
              ? visibleComments.filter(
                  (c) => c.targetNodeId === node.id && c.position?.space === "node_offset"
                )
              : [];
            const hasDraftOnNode =
              draftPin?.targetNodeId === node.id && draftPin.space === "node_offset";

            return (
              <div
                key={node.id}
                ref={(el) => {
                  if (el) nodeElemMap.current.set(node.id, el);
                  else nodeElemMap.current.delete(node.id);
                }}
                data-canvas-node="true"
                onPointerDown={(e) => handleNodePointerDown(e, node, label)}
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.w,
                }}
                className="absolute"
              >
                {renderCardContent(node)}

                {/* Node-attached Figma Teardrop Comment Pins */}
                {nodeOffsetPins.map((cmt) =>
                  renderTeardropPin(cmt, { left: cmt.position!.x, top: cmt.position!.y })
                )}
                {hasDraftOnNode &&
                  renderDraftComposer({ left: draftPin.x, top: draftPin.y })}
              </div>
            );
          })}

          {/* World-Space Canvas Comment Pins */}
          {canvasSpaceComments.map((cmt) =>
            renderTeardropPin(cmt, { left: cmt.position!.x, top: cmt.position!.y })
          )}
          {draftPin?.space === "canvas" &&
            renderDraftComposer({ left: draftPin.x, top: draftPin.y })}

          {/* Figma Crisp Blue Marquee Selection Box */}
          {marquee && (
            <div
              style={{
                left: Math.min(marquee.startX, marquee.currX),
                top: Math.min(marquee.startY, marquee.currY),
                width: Math.abs(marquee.currX - marquee.startX),
                height: Math.abs(marquee.currY - marquee.startY),
              }}
              className="pointer-events-none absolute border border-[#2563EB] bg-[#2563EB]/10"
            />
          )}
        </div>
      </div>

      {/* ==================== ON-CANVAS FIGMA COMMENT FILTER PILL & POPOVER (TOP-RIGHT) ==================== */}
      {(() => {
        const hasActiveFilter =
          !commentFilters.showPins ||
          commentFilters.showResolved ||
          commentFilters.role !== "all" ||
          commentFilters.visibility !== "all" ||
          commentFilters.scope !== "all" ||
          commentFilters.sort !== "newest";
        const activeFilterLabels: string[] = [];
        if (!commentFilters.showPins) activeFilterLabels.push("图钉已隐藏");
        if (commentFilters.role !== "all") {
          activeFilterLabels.push(ROLE_PIN_STYLE[commentFilters.role].label);
        }
        if (commentFilters.visibility === "shared") activeFilterLabels.push("仅共享");
        if (commentFilters.visibility === "internal") activeFilterLabels.push("仅内部");
        if (commentFilters.showResolved) activeFilterLabels.push("含已解决");
        if (commentFilters.scope === "selected") activeFilterLabels.push("仅选中对象");

        return (
          <div
            data-floating-ui="true"
            className="absolute top-3 right-3 z-30 flex flex-col items-end gap-1.5"
          >
            <div className="flex items-center gap-1.5">
              {hasActiveFilter && (
                <div className="flex items-center gap-1.5 rounded-full border border-[#285C50]/30 bg-[#EDF5F1]/95 px-2.5 py-1 text-[11px] font-medium text-[#214B3E] shadow-sm backdrop-blur-xs">
                  <span>筛选：{activeFilterLabels.join(" · ") || "自定义"}</span>
                  <button
                    type="button"
                    onClick={() => onUpdateCommentFilters(DEFAULT_COMMENT_FILTERS)}
                    className="rounded bg-white/80 px-1.5 py-0.2 text-[10px] text-[#285C50] hover:bg-white"
                  >
                    重置
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowFilterPopover((v) => !v);
                  setShowAddMenu(false);
                  setShowZoomMenu(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold shadow-sm backdrop-blur-xs transition ${
                  showFilterPopover || hasActiveFilter
                    ? "border-[#285C50] bg-[#285C50] text-white"
                    : "border-[#DAD5C9] bg-[#FFFEFA]/95 text-[#2B312E] hover:border-[#285C50]"
                }`}
                title="画布评论筛选（实时过滤画布水滴图钉与右侧讨论）"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>筛选评论</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                    showFilterPopover || hasActiveFilter
                      ? "bg-white/20 text-white"
                      : "bg-[#F0EDE6] text-[#4C524E]"
                  }`}
                >
                  {visibleComments.length} 条
                </span>
              </button>
            </div>

            {showFilterPopover && (
              <div className="w-[300px] space-y-3 rounded-2xl border border-[#DAD5C9] bg-white/98 p-3.5 text-xs shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-[#EFECE4] pb-2">
                  <span className="font-bold text-[#25302C]">
                    筛选评论 · 当前 {visibleComments.length} 条
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowFilterPopover(false)}
                    className="rounded p-0.5 text-[#757B77] hover:bg-[#F3F1EC]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* 1. Pin Visibility & Resolved Status */}
                <div className="space-y-1.5">
                  <label className="flex cursor-pointer items-center justify-between rounded-lg bg-[#F3F2EE]/75 px-2.5 py-1.5 text-[11.5px]">
                    <span className="font-medium text-[#25302C]">显示画布图钉</span>
                    <input
                      type="checkbox"
                      checked={commentFilters.showPins}
                      onChange={(e) =>
                        onUpdateCommentFilters({ showPins: e.target.checked })
                      }
                      className="accent-[#285C50]"
                    />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between rounded-lg bg-[#F3F2EE]/75 px-2.5 py-1.5 text-[11.5px]">
                    <span className="font-medium text-[#25302C]">含已解决评论</span>
                    <input
                      type="checkbox"
                      checked={commentFilters.showResolved}
                      onChange={(e) =>
                        onUpdateCommentFilters({ showResolved: e.target.checked })
                      }
                      className="accent-[#285C50]"
                    />
                  </label>
                </div>

                {/* 2. Role Tag Filter (keeping our exact confirmed role pills + role color dots!) */}
                <div>
                  <div className="mb-1.5 text-[10.5px] font-semibold text-[#5A615D]">
                    按角色标签筛选
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(["all", "designer", "lead", "marketer", "client"] as const).map((r) => {
                      const active = commentFilters.role === r;
                      const dotColor = r === "all" ? undefined : ROLE_PIN_STYLE[r].bg;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => onUpdateCommentFilters({ role: r })}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                            active
                              ? "bg-[#285C50] text-white"
                              : "border border-[#E2DDD4] bg-white text-[#4C524E] hover:border-[#285C50]"
                          }`}
                        >
                          {dotColor && (
                            <span
                              className="h-2 w-2 rounded-full border border-white/80"
                              style={{ backgroundColor: dotColor }}
                            />
                          )}
                          {r === "all" ? "全部角色" : ROLE_PIN_STYLE[r].label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Visibility Filter (non-client only) */}
                {userRole !== "client" && (
                  <div>
                    <div className="mb-1.5 text-[10.5px] font-semibold text-[#5A615D]">
                      按可见范围筛选
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: "all", label: "全部可见" },
                          { id: "shared", label: "客户可见" },
                          { id: "internal", label: "仅内部" },
                        ] as const
                      ).map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => onUpdateCommentFilters({ visibility: v.id })}
                          className={`rounded-lg py-1 text-[11px] font-medium transition ${
                            commentFilters.visibility === v.id
                              ? "bg-[#25302C] text-white"
                              : "border border-[#E2DDD4] bg-[#FAF9F6] text-[#4C524E] hover:border-[#25302C]"
                          }`}
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 4. Scope & Sort */}
                <div className="grid grid-cols-2 gap-2 border-t border-[#EFECE4] pt-2.5">
                  <div>
                    <div className="mb-1 text-[10px] font-semibold text-[#6B706C]">范围</div>
                    <select
                      value={commentFilters.scope}
                      onChange={(e) =>
                        onUpdateCommentFilters({
                          scope: e.target.value as CommentFilterState["scope"],
                        })
                      }
                      className="w-full rounded-lg border border-[#DAD5C9] bg-[#FAF9F6] px-2 py-1 text-[11px]"
                    >
                      <option value="all">当前画布全部</option>
                      <option value="selected">仅当前选中对象</option>
                    </select>
                  </div>
                  <div>
                    <div className="mb-1 text-[10px] font-semibold text-[#6B706C]">排序</div>
                    <select
                      value={commentFilters.sort}
                      onChange={(e) =>
                        onUpdateCommentFilters({
                          sort: e.target.value as CommentFilterState["sort"],
                        })
                      }
                      className="w-full rounded-lg border border-[#DAD5C9] bg-[#FAF9F6] px-2 py-1 text-[11px]"
                    >
                      <option value="newest">最新回复优先</option>
                      <option value="oldest">最早创建优先</option>
                    </select>
                  </div>
                </div>

                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={() => onUpdateCommentFilters(DEFAULT_COMMENT_FILTERS)}
                    className="w-full rounded-lg border border-[#DAD5C9] py-1.5 text-[11px] font-medium text-[#4C524E] hover:bg-[#F5F3EE]"
                  >
                    恢复默认筛选
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* ==================== FIGMA-STYLE BOTTOM CENTERED FLOATING DOCK ==================== */}
      <div
        data-floating-ui="true"
        className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-2xl border border-[#DAD5C9] bg-[#FFFEFA]/96 p-1.5 shadow-xl backdrop-blur-md"
      >
        {/* 0. Undo / Redo (Ctrl+Z / Ctrl+Shift+Z) */}
        {!isReadOnlyCanvas && (
          <>
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className="rounded-xl p-1.5 text-[#474D4A] transition hover:bg-[#F3F1EC] disabled:opacity-30"
              title={`撤销上一步画布操作 (Ctrl+Z)${undoStack.length ? ` · 可撤销 ${undoStack.length} 步` : ""}`}
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              className="rounded-xl p-1.5 text-[#474D4A] transition hover:bg-[#F3F1EC] disabled:opacity-30"
              title="重做画布操作 (Ctrl+Shift+Z / Ctrl+Y)"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
            <div className="mx-0.5 h-5 w-px bg-[#E5E1D8]" />
          </>
        )}
        {/* 1. Core Figma Tools: Select (V) / Hand (H) / Comment (C) */}
        <button
          type="button"
          onClick={() => {
            setToolMode("select");
            setDraftPin(null);
          }}
          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
            effectiveTool === "select"
              ? "bg-[#285C50] text-white shadow-xs"
              : "text-[#474D4A] hover:bg-[#F3F1EC]"
          }`}
          title="选择与框选工具 (V)：空白处拖拽框选，点击拖动卡片"
        >
          <MousePointer2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">选择</span>
          <kbd className="text-[9.5px] opacity-70">V</kbd>
        </button>

        <button
          type="button"
          onClick={() => {
            setToolMode("hand");
            setDraftPin(null);
          }}
          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
            effectiveTool === "hand"
              ? "bg-[#285C50] text-white shadow-xs"
              : "text-[#474D4A] hover:bg-[#F3F1EC]"
          }`}
          title="抓手平移工具 (H 或按住空格键 / 鼠标中键拖拽)"
        >
          <Hand className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">抓手</span>
          <kbd className="text-[9.5px] opacity-70">H</kbd>
        </button>

        <button
          type="button"
          onClick={() => {
            setToolMode((m) => (m === "comment" ? "select" : "comment"));
            setOpenCommentId(null);
          }}
          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
            effectiveTool === "comment"
              ? "bg-[#285C50] text-white shadow-xs"
              : "text-[#474D4A] hover:bg-[#F3F1EC]"
          }`}
          title="评论与局部标注模式 (C)：点击任意方案图、卡片或画布原位评论"
        >
          <MessageCircle className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">评论</span>
          <kbd className="text-[9.5px] opacity-70">C</kbd>
        </button>

        <div className="mx-1 h-5 w-px bg-[#E5E1D8]" />

        {/* 2. Quick Add Menu (Stage 1: purely for adding items to canvas — #08!) */}
        {stage === "stage1" && userRole !== "client" && (
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowAddMenu((v) => !v);
                setShowZoomMenu(false);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-[#F4F2EC] px-2.5 py-1.5 text-xs font-semibold text-[#25302C] hover:bg-[#E7E3D9]"
            >
              <Plus className="h-3.5 w-3.5 text-[#285C50]" />
              <span>添加到画布</span>
              <ChevronUp className="h-3 w-3 opacity-60" />
            </button>

            {showAddMenu && (
              <div className="absolute bottom-11 left-0 w-48 rounded-xl border border-[#DFDBD2] bg-white p-1.5 shadow-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddMenu(false);
                    onQuickAction("open_brief_input");
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#27496D] hover:bg-[#F0F5FA]"
                >
                  <span>+ 客户需求</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddMenu(false);
                    onQuickAction("open_import_material");
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-[#2A302D] hover:bg-[#F5F3EE]"
                >
                  <span>+ 导入调研资料</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddMenu(false);
                    onQuickAction("open_add_reference");
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-[#2A302D] hover:bg-[#F5F3EE]"
                >
                  <span>+ 添加参考图</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddMenu(false);
                    onQuickAction("open_create_task");
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-[#2A302D] hover:bg-[#F5F3EE]"
                >
                  <span>+ 创建创作任务</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddMenu(false);
                    onQuickAction("open_import_option");
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#285C50] hover:bg-[#EDF5F1]"
                >
                  <span>+ 添加新方案</span>
                </button>
              </div>
            )}
          </div>
        )}

        <div className="mx-0.5 h-5 w-px bg-[#E5E1D8]" />

        {/* 3. Figma Zoom Percentage Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowZoomMenu((v) => !v);
              setShowAddMenu(false);
            }}
            className="inline-flex min-w-[58px] items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11.5px] font-semibold text-[#3C423F] hover:bg-[#F3F1EC]"
            title="画布缩放（Ctrl+滚轮以鼠标为中心缩放）"
          >
            <span>{Math.round(zoom * 100)}%</span>
            <ChevronUp className="h-3 w-3 opacity-60" />
          </button>

          {showZoomMenu && (
            <div className="absolute right-0 bottom-11 w-44 rounded-xl border border-[#DFDBD2] bg-white p-1.5 text-xs shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  fitToView();
                  setShowZoomMenu(false);
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-[#F5F3EE]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Maximize2 className="h-3 w-3" /> 查看全图
                </span>
                <kbd className="text-[10px] text-[#7A807C]">Shift+1</kbd>
              </button>
              {[0.5, 0.75, 1, 1.5].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => {
                    setZoom(z);
                    setShowZoomMenu(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-[#F5F3EE]"
                >
                  <span>缩放至 {Math.round(z * 100)}%</span>
                  {z === 1 && <kbd className="text-[10px] text-[#7A807C]">Ctrl+0</kbd>}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
