"use client";

import React, { useEffect, useState } from "react";
import {
  Sparkles,
  BookmarkPlus,
  RefreshCw,
  FileText,
  ExternalLink,
  Copy,
  Layers,
  Tag,
  X,
  Send,
  Plus,
} from "lucide-react";
import { BriefDetailPanel } from "./BriefDetailPanel";
import {
  filterCommentsForView,
  type CommentFilterState,
} from "@/lib/commentFilters";
import type {
  CanvasNode,
  KeywordCategory,
  Project,
  Role,
} from "@/lib/types";
import { SHUANGXI_CONCEPT, isShuangxiWalkthroughProject } from "@/lib/shuangxiCase";

interface Stage1PanelProps {
  project: Project;
  selectedNode: CanvasNode | undefined;
  selectedNodes?: CanvasNode[];
  onRemoveSelectedNode?: (nodeId: string) => void;
  onClearSelection?: () => void;
  userRole: Role;
  busy: boolean;
  onAction: (type: string, payload?: Record<string, unknown>) => Promise<unknown>;
  onOpenModal: (modal: string, payload?: Record<string, unknown>) => void;
  onSelectNodeId?: (nodeId: string) => void;
  onUploadImage?: (file: File) => Promise<string | null>;
  commentFilters: CommentFilterState;
  onUpdateCommentFilters: (patch: Partial<CommentFilterState>) => void;
  onFocusComment: (commentId: string) => void;
}

const CAT_LABELS: Record<KeywordCategory, { label: string; color: string }> = {
  user_need: { label: "用户需求", color: "bg-sky-100 text-sky-900 border-sky-300" },
  design_trend: { label: "设计趋势", color: "bg-emerald-100 text-emerald-900 border-emerald-300" },
  opportunity: { label: "机会点", color: "bg-amber-100 text-amber-900 border-amber-300" },
  concept_keyword: { label: "概念关键词", color: "bg-violet-100 text-violet-900 border-violet-300" },
  custom: { label: "自定义", color: "bg-stone-200 text-stone-800 border-stone-300" },
};

export function Stage1Panel({
  project,
  selectedNode,
  selectedNodes = [],
  onRemoveSelectedNode,
  onClearSelection,
  userRole,
  busy,
  onAction,
  onOpenModal,
  onSelectNodeId,
  onUploadImage,
  commentFilters,
  onUpdateCommentFilters,
  onFocusComment,
}: Stage1PanelProps) {
  const canEdit = userRole === "designer" || userRole === "lead";
  const isLead = userRole === "lead";

  const activeBrief = project.briefVersions.find((b) => b.id === project.activeBriefVersionId);

  // Material in-page assistant highlight selection state
  const [selectedHighlightIds, setSelectedHighlightIds] = useState<string[]>([]);
  const [customKeyword, setCustomKeyword] = useState("");
  const [customKeywordCat, setCustomKeywordCat] = useState<KeywordCategory>("concept_keyword");

  const isShuangxi = isShuangxiWalkthroughProject(project);
  // Internal review decision state (project-aware so no cross-project wording leaks!)
  const [irReason, setIrReason] = useState("");
  const [irMustKeep, setIrMustKeep] = useState(
    isShuangxi
      ? SHUANGXI_CONCEPT.defaultMustKeep
      : project.id === "proj_shanlan_tea"
        ? "保留宣纸留白与低饱和天青色带"
        : ""
  );

  useEffect(() => {
    setIrReason("");
    setIrMustKeep(
      isShuangxiWalkthroughProject(project)
        ? SHUANGXI_CONCEPT.defaultMustKeep
        : project.id === "proj_shanlan_tea"
          ? "保留宣纸留白与低饱和天青色带"
          : ""
    );
  }, [project]);

  // Reference image manual local tag state
  const [manualTagLabel, setManualTagLabel] = useState("");
  const [manualTagNote, setManualTagNote] = useState("");

  // Creative task prompt edit
  const [promptDraft, setPromptDraft] = useState<string | null>(null);

  const getCardDisplayMeta = (node: CanvasNode): { typeLabel: string; title: string; sub?: string; thumb?: string } => {
    if (node.cardType === "brief") {
      return { typeLabel: "需求 Brief", title: activeBrief?.label || "设计需求卡" };
    }
    if (node.cardType === "material") {
      const m = project.materials.find((x) => x.id === node.entityId);
      return { typeLabel: "调研资料", title: m?.title || "调研资料", sub: m?.sourceTitle };
    }
    if (node.cardType === "keyword") {
      const k = project.keywords.find((x) => x.id === node.entityId);
      const cat = k ? CAT_LABELS[k.category]?.label : undefined;
      return { typeLabel: cat || "关键词", title: k?.text || "关键词", sub: k?.sourceTitle };
    }
    if (node.cardType === "concept") {
      const c = project.concepts.find((x) => x.id === node.entityId);
      return { typeLabel: "设计概念", title: c?.title || "概念卡" };
    }
    if (node.cardType === "reference") {
      const r = project.references.find((x) => x.id === node.entityId);
      return { typeLabel: "参考图", title: r?.title || "参考图", thumb: r?.imageUrl };
    }
    if (node.cardType === "element") {
      const e = project.elements.find((x) => x.id === node.entityId);
      return { typeLabel: "视觉元素", title: e?.label || "视觉元素", sub: e?.explanation, thumb: e?.imageUrl };
    }
    if (node.cardType === "direction") {
      const d = project.visualDirections.find((x) => x.id === node.entityId);
      return { typeLabel: "设计方向", title: d?.title || "设计方向", sub: d?.visualNotes };
    }
    if (node.cardType === "task") {
      const t = project.creativeTasks.find((x) => x.id === node.entityId);
      return { typeLabel: "创作任务", title: t?.title || "创作任务" };
    }
    if (node.cardType === "option") {
      const o = project.options.find((x) => x.id === node.entityId);
      const curVer = o?.versions.find((v) => v.id === o.currentVersionId) || o?.versions[o.versions.length - 1];
      return {
        typeLabel: `方案 ${o?.code || ""}`.trim(),
        title: o?.name || "候选方案",
        sub: o && o.versions.length > 1 ? `当前 ${curVer?.label || "V1"}` : undefined,
        thumb: curVer?.imageUrl,
      };
    }
    return { typeLabel: "卡片", title: "画布卡片" };
  };

  // ==================== P0 (#21 / #13 / #18): UNIFIED MULTI-SELECT INSPECTOR ====================
  if (selectedNodes.length > 1) {
    const selOptions = selectedNodes.filter((n) => n.cardType === "option");
    const selKeywords = selectedNodes.filter((n) => n.cardType === "keyword");
    const selElements = selectedNodes.filter((n) => n.cardType === "element");
    const selConcepts = selectedNodes.filter((n) => n.cardType === "concept");

    const allSameType =
      selOptions.length === selectedNodes.length
        ? `已选 ${selOptions.length} 套候选方案`
        : selKeywords.length === selectedNodes.length
          ? `已选 ${selKeywords.length} 个关键词`
          : selElements.length === selectedNodes.length
            ? `已选 ${selElements.length} 个视觉元素`
            : selConcepts.length === selectedNodes.length
              ? `已选 ${selConcepts.length} 个设计概念`
              : `已选 ${selectedNodes.length} 张卡片`;

    return (
      <div className="space-y-3 p-3 text-xs">
        <div className="flex items-center justify-between border-b border-[#EFECE4] pb-2">
          <span className="font-bold text-[#25302C]">{allSameType}</span>
          {onClearSelection && (
            <button
              type="button"
              onClick={onClearSelection}
              className="text-[11px] text-[#6B706C] hover:text-[#25302C]"
            >
              清空选择
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          {selectedNodes.map((n) => {
            const meta = getCardDisplayMeta(n);
            return (
              <div
                key={n.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] p-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {meta.thumb && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={meta.thumb}
                      alt={meta.title}
                      className="h-8 w-8 shrink-0 rounded border border-[#E5E1D8] bg-white object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="shrink-0 rounded bg-[#EDF5F1] px-1.5 py-0.2 text-[9.5px] font-semibold text-[#285C50]">
                        {meta.typeLabel}
                      </span>
                      <span className="truncate font-semibold text-[#25302C]">{meta.title}</span>
                    </div>
                    {meta.sub && (
                      <div className="mt-0.5 truncate text-[10px] text-[#6B706C]">{meta.sub}</div>
                    )}
                  </div>
                </div>
                {onRemoveSelectedNode && (
                  <button
                    type="button"
                    onClick={() => onRemoveSelectedNode(n.id)}
                    title="从本次选择中移除"
                    className="shrink-0 rounded p-1 text-[#7A807C] hover:bg-[#ECE8DF] hover:text-[#25302C]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {canEdit && (
          <div className="space-y-2 border-t border-[#EFECE4] pt-2.5">
            {selOptions.length >= 1 && (
              <button
                type="button"
                onClick={() =>
                  onOpenModal("stage2_handoff", {
                    optionIds: selOptions.map((o) => o.entityId),
                  })
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#27496D] py-2 text-xs font-semibold text-white hover:bg-[#1E3B59]"
              >
                <Send className="h-3.5 w-3.5" />
                提交 {selOptions.length} 套方案至多方评审
              </button>
            )}
            {selKeywords.length >= 1 && (
              <button
                type="button"
                onClick={() =>
                  onOpenModal("combine_concept", {
                    keywordIds: selKeywords.map((k) => k.entityId),
                  })
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#285C50] py-2 text-xs font-semibold text-white hover:bg-[#1F4A40]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                用所选 {selKeywords.length} 个词创建概念
              </button>
            )}
            {selElements.length >= 1 && (
              <button
                type="button"
                onClick={() =>
                  onOpenModal("combine_direction", {
                    elementIds: selElements.map((e) => e.entityId),
                  })
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#285C50] py-2 text-xs font-semibold text-white hover:bg-[#1F4A40]"
              >
                <Plus className="h-3.5 w-3.5" />
                用所选 {selElements.length} 个元素组合设计方向
              </button>
            )}
            {selConcepts.length >= 1 && (
              <button
                type="button"
                onClick={() =>
                  onAction("start_internal_review", {
                    conceptIds: selConcepts.map((c) => c.entityId),
                    purpose: "第一次内部概念方向评审",
                  })
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-700 py-2 text-xs font-semibold text-white hover:bg-amber-800"
              >
                <Layers className="h-3.5 w-3.5" />
                发起内部概念评审 ({selConcepts.length})
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  if (!selectedNode) {
    const hasExistingWork =
      Boolean(activeBrief && activeBrief.items.length > 0) ||
      project.materials.length > 0 ||
      project.options.length > 0;

    return (
      <div className="space-y-3 p-3 text-xs">
        <div className="rounded-xl border border-[#E5E1D8] bg-[#F3F2EE]/75 p-3">
          <div className="font-semibold text-[#25302C]">设计探索工作区</div>
          <p className="mt-1 leading-relaxed text-[#5C635F]">
            点击画布中的任意卡片查看详情，或框选多张卡片组合生成概念与方向。
          </p>
        </div>

        <div className="space-y-2 rounded-xl border border-[#E5E1D8] bg-[#FFFEFA] p-3">
          <div className="text-[11px] font-semibold text-[#285C50]">
            {hasExistingWork ? "常用操作" : "快速开始"}
          </div>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => onOpenModal("brief_detail", { briefVersionId: activeBrief?.id })}
            className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition disabled:opacity-50 ${
              !activeBrief || activeBrief.items.length === 0
                ? "border-[#285C50] bg-[#EDF5F1]/80 hover:bg-[#E1F0E8]"
                : "border-[#E5E1D8] hover:border-[#285C50]"
            }`}
          >
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-[#25302C]">
                <span>客户需求</span>
                {(!activeBrief || activeBrief.items.length === 0) && (
                  <span className="rounded bg-[#285C50] px-1.5 py-0.2 text-[9.5px] font-medium text-white">
                    第一步
                  </span>
                )}
              </div>
              <div className="text-[10.5px] text-[#6B706C]">
                查看或修改需求条目与硬性约束
              </div>
            </div>
            <FileText className="h-4 w-4 shrink-0 text-[#285C50]" />
          </button>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => onOpenModal("import_material")}
            className="flex w-full items-center justify-between rounded-lg border border-[#E5E1D8] px-3 py-2 text-left hover:border-[#285C50] disabled:opacity-50"
          >
            <div>
              <div className="font-medium text-[#25302C]">导入调研资料</div>
              <div className="text-[10.5px] text-[#6B706C]">粘贴调研原文，挑选设计关键词</div>
            </div>
            <Sparkles className="h-4 w-4 text-[#285C50]" />
          </button>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => onOpenModal("add_reference")}
            className="flex w-full items-center justify-between rounded-lg border border-[#E5E1D8] px-3 py-2 text-left hover:border-[#285C50] disabled:opacity-50"
          >
            <div>
              <div className="font-medium text-[#25302C]">添加参考图</div>
              <div className="text-[10.5px] text-[#6B706C]">上传参考图并提取色板与视觉细节</div>
            </div>
            <Tag className="h-4 w-4 text-emerald-700" />
          </button>
          <button
            type="button"
            onClick={() => onOpenModal("extension_guide")}
            className="flex w-full items-center justify-between rounded-lg border border-[#E5E1D8] px-3 py-2 text-left hover:border-[#285C50]"
          >
            <div>
              <div className="font-medium text-[#25302C]">连接网页采集插件</div>
              <div className="text-[10.5px] text-[#6B706C]">从外部网页划词同步到画布</div>
            </div>
            <ExternalLink className="h-4 w-4 text-[#27496D]" />
          </button>
        </div>

        {/* Stage 1 Internal Canvas Comments (Figma-Synced) */}
        <div className="space-y-2 rounded-xl border border-[#E5E1D8] bg-[#FFFEFA] p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#25302C]">
              阶段一画布气泡评论（仅内部可见）
            </span>
            <label className="flex items-center gap-1 text-[10px] text-[#5B625E]">
              <input
                type="checkbox"
                checked={commentFilters.showResolved}
                onChange={(e) =>
                  onUpdateCommentFilters({ showResolved: e.target.checked })
                }
                className="accent-[#285C50]"
              />
              含已解决
            </label>
          </div>
          {(() => {
            const s1Comments = filterCommentsForView(project.comments, {
              stage: "stage1",
              userRole,
              filters: commentFilters,
            });
            if (s1Comments.length === 0) {
              return (
                <div className="rounded-lg bg-[#FAF9F6] p-2 text-[10.5px] text-[#727874]">
                  按 <kbd className="rounded bg-[#EAE6DD] px-1 font-mono">C</kbd> 键或点底部「评论」按钮，在 Brief、概念卡或参考图上直接落点评论。
                </div>
              );
            }
            return s1Comments.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onFocusComment(c.id)}
                className="w-full rounded-lg border border-[#ECE8DF] bg-[#FAF9F6] p-2 text-left transition hover:border-[#285C50]"
              >
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="font-semibold text-[#25302C]">{c.authorName}</span>
                  <span className="text-[9.5px] text-[#285C50]">
                    {c.targetLabel || "阶段一画布"}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] text-[#4C524E]">{c.content}</p>
              </button>
            ));
          })()}
        </div>

        {/* Open Internal Reviews summary */}
        {project.internalReviews.length > 0 && (
          <div className="space-y-2 rounded-xl border border-[#E5E1D8] bg-[#FFFEFA] p-3">
            <div className="text-[11px] font-semibold text-[#25302C]">第一次内部概念评审记录</div>
            {project.internalReviews.map((ir) => (
              <div
                key={ir.id}
                className="rounded-lg border border-[#ECE8DF] bg-[#FAF9F6] p-2.5 text-[11px]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#25302C]">{ir.code} · {ir.purpose}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      ir.status === "closed"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {ir.status === "closed" ? "已确认" : "待负责人确认"}
                  </span>
                </div>
                {ir.decision ? (
                  <div className="mt-1.5 text-[10.5px] text-[#555B57]">
                    <div>结论：{ir.decision.outcome === "approved" ? "通过" : ir.decision.outcome === "needs_revision" ? "需调整" : "暂缓"} — {ir.decision.reason}</div>
                  </div>
                ) : isLead ? (
                  <div className="mt-2 space-y-1.5 border-t border-[#E5E1D8] pt-2">
                    {isShuangxi && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setIrReason(SHUANGXI_CONCEPT.internalReviewLeadExample);
                            setIrMustKeep(SHUANGXI_CONCEPT.defaultMustKeep);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#D8D3C8] bg-[#FAF9F6] px-2 py-0.5 text-[10px] font-medium text-[#4C524E] hover:border-[#285C50] hover:text-[#285C50]"
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          使用负责人示例意见
                        </button>
                      </div>
                    )}
                    <input
                      value={irReason}
                      onChange={(e) => setIrReason(e.target.value)}
                      placeholder="输入确认/退回理由…"
                      className="w-full rounded border border-[#D8D3C8] bg-white px-2 py-1 text-[11px]"
                    />
                    <input
                      value={irMustKeep}
                      onChange={(e) => setIrMustKeep(e.target.value)}
                      placeholder="后续视觉探索必须保留项…"
                      className="w-full rounded border border-[#D8D3C8] bg-white px-2 py-1 text-[11px]"
                    />
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onAction("decide_internal_review", {
                            internalReviewId: ir.id,
                            outcome: "approved",
                            selectedConceptIds: ir.conceptIds,
                            reason: irReason || "符合 Brief 方向，准予进入阶段一视觉探索",
                            mustKeep: irMustKeep ? [irMustKeep] : [],
                          })
                        }
                        className="flex-1 rounded bg-emerald-700 py-1 text-[11px] font-medium text-white hover:bg-emerald-800"
                      >
                        确认通过
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onAction("decide_internal_review", {
                            internalReviewId: ir.id,
                            outcome: "needs_revision",
                            selectedConceptIds: [],
                            reason: irReason || "概念依据仍需补充，退回阶段一调整",
                          })
                        }
                        className="flex-1 rounded bg-amber-600 py-1 text-[11px] font-medium text-white hover:bg-amber-700"
                      >
                        需调整退回
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 text-[10.5px] text-amber-700">
                    等待项目负责人（周明远）确认概念结论
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ==================== BRIEF INSPECTOR (Expanded view with Hard / Preference / Unconfirmed!) ====================
  if (selectedNode.cardType === "brief") {
    const bv =
      project.briefVersions.find((b) => b.id === selectedNode.entityId) || activeBrief;
    if (!bv) return null;

    return (
      <BriefDetailPanel
        project={project}
        briefVersion={bv}
        userRole={userRole}
        busy={busy}
        onAction={onAction}
        onUploadImage={onUploadImage}
      />
    );
  }

  // ==================== MATERIAL IN-PAGE RECOGNITION ASSISTANT (PRD 6.2.3) ====================
  if (selectedNode.cardType === "material") {
    const mat = project.materials.find((m) => m.id === selectedNode.entityId);
    if (!mat) return null;

    const toggleHl = (id: string) => {
      setSelectedHighlightIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    };

    const renderHighlightedText = () => {
      if (mat.highlights.length === 0) return mat.content;
      // Simple inline highlight rendering
      let segments: (string | { text: string; hlId: string; cat: KeywordCategory })[] = [mat.content];
      for (const hl of mat.highlights) {
        const nextSegs: typeof segments = [];
        for (const seg of segments) {
          if (typeof seg !== "string") {
            nextSegs.push(seg);
            continue;
          }
          const idx = seg.indexOf(hl.text);
          if (idx === -1) {
            nextSegs.push(seg);
          } else {
            if (idx > 0) nextSegs.push(seg.slice(0, idx));
            nextSegs.push({ text: hl.text, hlId: hl.id, cat: hl.category });
            if (idx + hl.text.length < seg.length) {
              nextSegs.push(seg.slice(idx + hl.text.length));
            }
          }
        }
        segments = nextSegs;
      }

      return segments.map((seg, i) => {
        if (typeof seg === "string") return <React.Fragment key={i}>{seg}</React.Fragment>;
        const meta = CAT_LABELS[seg.cat] || CAT_LABELS.custom;
        const active = selectedHighlightIds.includes(seg.hlId);
        return (
          <mark
            key={i}
            onClick={() => toggleHl(seg.hlId)}
            className={`cursor-pointer rounded border px-1 py-0.5 text-[11.5px] transition ${meta.color} ${
              active ? "ring-2 ring-[#25302C]" : ""
            }`}
            title="点击勾选/取消暂存该高亮词"
          >
            {seg.text}
          </mark>
        );
      });
    };

    return (
      <div className="space-y-3 p-3 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
              {mat.entry === "extension" ? "浏览器插件采集" : "平台页面内资料助手"}
            </span>
            <h4 className="mt-1 font-bold text-[#25302C]">{mat.title}</h4>
            <div className="text-[10.5px] text-[#6B706C]">
              来源：{mat.sourceTitle} ({mat.sourceUrl})
              {!mat.sourceVerified && (
                <span className="ml-1 rounded bg-amber-100 px-1 text-amber-800">出处未核实</span>
              )}
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction("analyze_material", { materialId: mat.id })}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#285C50] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#1F4A40]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {mat.highlights.length > 0 ? "重新识别" : "识别设计信息"}
            </button>
          )}
        </div>

        {/* Highlighted original text reader */}
        <div className="rounded-xl border border-[#E5E1D8] bg-[#F3F2EE]/75 p-3 text-[12px] leading-7 text-[#2A302D]">
          {renderHighlightedText()}
        </div>

        {/* Recognized highlights staging selector (#12: single unified check + add flow) */}
        {mat.highlights.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#25302C]">
              <span>推荐关键词</span>
              <button
                type="button"
                onClick={() =>
                  setSelectedHighlightIds(
                    selectedHighlightIds.length === mat.highlights.length
                      ? []
                      : mat.highlights.map((h) => h.id)
                  )
                }
                className="text-[10.5px] font-normal text-[#285C50] hover:underline"
              >
                {selectedHighlightIds.length === mat.highlights.length ? "取消全选" : "全选"}
              </button>
            </div>
            {mat.highlights.map((hl) => {
              const meta = CAT_LABELS[hl.category] || CAT_LABELS.custom;
              const checked = selectedHighlightIds.includes(hl.id);
              const alreadyOnCanvas = Boolean(hl.syncedKeywordId);
              return (
                <label
                  key={hl.id}
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2 transition ${
                    checked ? "border-[#285C50] bg-[#EDF5F1]/60" : "border-[#E5E1D8] bg-white"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleHl(hl.id)}
                    className="mt-0.5 accent-[#285C50]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-semibold text-[#25302C]">{hl.text}</span>
                        <span className={`shrink-0 rounded border px-1 py-0.2 text-[9.5px] ${meta.color}`}>
                          {meta.label}
                        </span>
                      </div>
                      {alreadyOnCanvas && (
                        <span className="shrink-0 text-[9.5px] text-emerald-700">已在画布</span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-[#5B625E]">{hl.reason}</p>
                  </div>
                </label>
              );
            })}

            {canEdit && (
              <button
                type="button"
                disabled={busy || selectedHighlightIds.length === 0}
                onClick={async () => {
                  const chosen = mat.highlights.filter((h) =>
                    selectedHighlightIds.includes(h.id)
                  );
                  await onAction("sync_keywords_from_material", {
                    materialId: mat.id,
                    keywords: chosen,
                  });
                  setSelectedHighlightIds([]);
                }}
                className="w-full rounded-lg bg-[#285C50] py-2 text-xs font-medium text-white hover:bg-[#1F4A40] disabled:opacity-45"
              >
                添加所选词到画布（{selectedHighlightIds.length}）
              </button>
            )}
          </div>
        )}

        {/* Manual keyword fallback (PRD 6.2.3: never blocked by AI failure) */}
        {canEdit && (
          <div className="space-y-1.5 rounded-xl border border-dashed border-[#D3CEC3] bg-white p-2.5">
            <div className="text-[11px] font-semibold text-[#25302C]">人工手动摘录关键词</div>
            <div className="flex gap-1.5">
              <input
                value={customKeyword}
                onChange={(e) => setCustomKeyword(e.target.value)}
                placeholder="输入自定义关键词或摘录…"
                className="flex-1 rounded border border-[#DAD5C9] px-2 py-1 text-[11px]"
              />
              <select
                value={customKeywordCat}
                onChange={(e) => setCustomKeywordCat(e.target.value as KeywordCategory)}
                className="rounded border border-[#DAD5C9] px-1.5 py-1 text-[11px]"
              >
                <option value="user_need">用户需求</option>
                <option value="design_trend">设计趋势</option>
                <option value="opportunity">机会点</option>
                <option value="concept_keyword">概念关键词</option>
              </select>
            </div>
            <button
              type="button"
              disabled={busy || !customKeyword.trim()}
              onClick={async () => {
                await onAction("create_keyword_manual", {
                  materialId: mat.id,
                  text: customKeyword,
                  category: customKeywordCat,
                  sourceQuote: mat.content.slice(0, 120),
                  sourceUrl: mat.sourceUrl,
                  sourceTitle: mat.sourceTitle,
                });
                setCustomKeyword("");
              }}
              className="rounded-md bg-[#25302C] px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-45"
            >
              + 手动生成关键词卡
            </button>
          </div>
        )}
      </div>
    );
  }

  // ==================== REFERENCE STYLE RECOGNITION INSPECTOR (PRD 6.4) ====================
  if (selectedNode.cardType === "reference") {
    const ref = project.references.find((r) => r.id === selectedNode.entityId);
    if (!ref) return null;

    return (
      <div className="space-y-3 p-3 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
              自动风格与视觉元素识别
            </span>
            <h4 className="mt-1 font-bold text-[#25302C]">{ref.title}</h4>
          </div>
          {canEdit && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction("retry_reference_recognition", { referenceId: ref.id })}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D8D3C8] px-2 py-1 text-[11px] hover:bg-[#F4F2EC]"
            >
              <RefreshCw className="h-3 w-3" />
              重新识别
            </button>
          )}
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={ref.imageUrl}
          alt={ref.title}
          className="h-44 w-full rounded-xl border border-[#E5E1D8] object-cover"
        />

        {/* Overall styles (#17: remove raw English category & unify collect label) */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[#25302C]">色彩与整体风格</div>
          <div className="flex flex-wrap gap-1.5">
            {ref.palette.map((hex) => (
              <span
                key={hex}
                title={hex}
                className="inline-flex items-center gap-1 rounded-full border border-[#E5E1D8] bg-white px-2 py-0.5 text-[10.5px]"
              >
                <span className="h-3 w-3 rounded-full border border-black/10" style={{ backgroundColor: hex }} />
                <span className="font-mono text-[10px] text-[#5B625E]">{hex}</span>
              </span>
            ))}
          </div>
          {ref.overallStyles.map((st) => (
            <div
              key={st.id}
              className="flex items-start justify-between gap-2 rounded-lg border border-[#E5E1D8] bg-white p-2"
            >
              <div>
                <div className="font-semibold text-[#25302C]">
                  {st.label}
                  <span className="ml-1.5 rounded bg-[#F2F0EA] px-1 text-[9.5px] font-normal text-[#5A615D]">
                    {st.role === "primary" ? "主风格" : "点缀"}
                  </span>
                </div>
                <p className="mt-0.5 text-[10.5px] text-[#5B625E]">{st.explanation}</p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    onAction("collect_element", {
                      referenceId: ref.id,
                      label: st.label,
                      category: st.category,
                      explanation: st.explanation,
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#EDF5F1] px-2 py-1 text-[10px] font-medium text-[#285C50] hover:bg-[#DCECE4]"
                >
                  <BookmarkPlus className="h-3 w-3" />
                  收藏元素
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Local tags (#17: hide raw percentage coordinates, unify button text) */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[#25302C]">图中细节</div>
          {ref.localTags.map((lt) => (
            <div
              key={lt.id}
              className="flex items-start justify-between gap-2 rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] p-2"
            >
              <div>
                <div className="flex items-center gap-1 font-semibold text-[#25302C]">
                  {lt.label}
                  {lt.uncertain && (
                    <span className="rounded bg-amber-100 px-1 text-[9.5px] text-amber-800">
                      待确认
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[10.5px] text-[#5B625E]">{lt.explanation}</p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    onAction("collect_element", {
                      referenceId: ref.id,
                      label: lt.label,
                      category: lt.category,
                      explanation: lt.explanation,
                      region: { x: lt.x, y: lt.y },
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#EDF5F1] px-2 py-1 text-[10px] font-medium text-[#285C50] hover:bg-[#DCECE4]"
                >
                  <BookmarkPlus className="h-3 w-3" />
                  收藏元素
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Add manual tag */}
        {canEdit && (
          <div className="space-y-1.5 rounded-xl border border-dashed border-[#D3CEC3] bg-white p-2.5">
            <div className="text-[11px] font-semibold text-[#25302C]">补充标签</div>
            <input
              value={manualTagLabel}
              onChange={(e) => setManualTagLabel(e.target.value)}
              placeholder="补充标签名称（如：哑光触感纸边）"
              className="w-full rounded border border-[#DAD5C9] px-2 py-1 text-[11px]"
            />
            <input
              value={manualTagNote}
              onChange={(e) => setManualTagNote(e.target.value)}
              placeholder="设计观察说明…"
              className="w-full rounded border border-[#DAD5C9] px-2 py-1 text-[11px]"
            />
            <button
              type="button"
              disabled={busy || !manualTagLabel.trim()}
              onClick={async () => {
                await onAction("update_reference_tags", {
                  referenceId: ref.id,
                  localTags: [
                    ...ref.localTags,
                    {
                      id: `lt_${Date.now().toString(36)}`,
                      label: manualTagLabel.trim(),
                      category: "material",
                      role: "accent",
                      explanation: manualTagNote.trim() || "设计师人工补充视觉标签",
                      userEdited: true,
                      x: 50,
                      y: 50,
                    },
                  ],
                });
                setManualTagLabel("");
                setManualTagNote("");
              }}
              className="rounded-md bg-[#285C50] px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-45"
            >
              + 保存人工标签
            </button>
          </div>
        )}

        {/* Uncertainties */}
        {ref.uncertainties.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2 text-[10.5px] text-amber-900">
            <div className="font-semibold">不可观察项说明（不作事实断言）：</div>
            <ul className="mt-0.5 list-disc pl-4">
              {ref.uncertainties.map((u, i) => (
                <li key={i}>{u}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  // ==================== CONCEPT INSPECTOR ====================
  if (selectedNode.cardType === "concept") {
    const con = project.concepts.find((c) => c.id === selectedNode.entityId);
    if (!con) return null;
    const relatedKws = project.keywords.filter((k) => con.sourceKeywordIds.includes(k.id));
    return (
      <div className="space-y-3 p-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
            设计概念
          </span>
          <span className="rounded bg-[#F2F0EA] px-2 py-0.5 text-[10.5px] font-medium">
            {con.status === "approved"
              ? "已通过"
              : con.status === "pending_review"
                ? "待内部评审"
                : con.status === "needs_revision"
                  ? "需调整"
                  : con.status === "deferred"
                    ? "暂缓"
                    : "草稿"}
          </span>
        </div>
        <h4 className="text-sm font-bold text-[#25302C]">{con.title}</h4>
        <p className="leading-relaxed text-[#4C524E]">{con.interpretation}</p>

        {con.designGoals.length > 0 && (
          <div className="rounded-lg bg-[#F3F2EE]/75 p-2.5">
            <div className="font-semibold text-[#25302C]">设计目标</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-[#4C524E]">
              {con.designGoals.map((g, i) => (
                <li key={i}>{g}</li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#25302C]">溯源关键词依据</span>
            {canEdit && relatedKws.length > 0 && (
              <span className="text-[10px] text-[#7A807C]">点击可放入或定位画布卡片</span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {relatedKws.map((k) => {
              const s1Canvas = project.canvasVersions.find(
                (c) => c.id === project.activeStage1CanvasId
              );
              const existingNode = s1Canvas?.nodes.find(
                (n) => n.cardType === "keyword" && n.entityId === k.id
              );
              return (
                <button
                  key={k.id}
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (existingNode) {
                      onSelectNodeId?.(existingNode.id);
                      return;
                    }
                    if (!canEdit) return;
                    const res = (await onAction("place_keyword_on_canvas", {
                      keywordId: k.id,
                    })) as { nodeId?: string } | undefined;
                    if (res?.nodeId) {
                      onSelectNodeId?.(res.nodeId);
                    }
                  }}
                  title={
                    existingNode
                      ? "点击在画布上定位此关键词卡"
                      : "点击放到画布上成为独立关键词卡"
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-[#DFDBD2] bg-white px-2 py-0.5 text-[10.5px] text-[#2A302D] transition hover:border-[#285C50] hover:bg-[#EDF5F1] hover:text-[#285C50]"
                >
                  <span>{k.text}</span>
                  {!existingNode && canEdit && (
                    <span className="text-[9.5px] font-semibold text-[#285C50]">+画布</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {con.reviewNote && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-[11px] text-emerald-900">
            <div className="font-semibold">内部概念评审记录</div>
            <div className="mt-0.5">{con.reviewNote}</div>
          </div>
        )}

        {canEdit && con.status !== "approved" && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              onAction("start_internal_review", {
                conceptIds: [con.id],
                purpose: `评审概念「${con.title}」是否可进入视觉探索`,
              })
            }
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-700 py-2 text-xs font-medium text-white hover:bg-amber-800"
          >
            <Layers className="h-3.5 w-3.5" />
            发起第一次内部概念评审
          </button>
        )}
      </div>
    );
  }

  // ==================== CREATIVE TASK INSPECTOR ====================
  if (selectedNode.cardType === "task") {
    const task = project.creativeTasks.find((t) => t.id === selectedNode.entityId);
    if (!task) return null;
    const currentPrompt = promptDraft ?? task.promptText;
    return (
      <div className="space-y-3 p-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800">
            创作任务 · 第 {task.promptVersion} 版
          </span>
          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(currentPrompt)}
            className="inline-flex items-center gap-1 rounded bg-[#F2F0EA] px-2 py-1 text-[10.5px] font-medium hover:bg-[#E5E1D8]"
          >
            <Copy className="h-3 w-3" />
            复制提示词
          </button>
        </div>
        <h4 className="font-bold text-[#25302C]">{task.title}</h4>
        <div className="rounded-lg bg-[#F3F2EE]/75 p-2.5 text-[11px] text-[#4C524E]">
          <div>
            <strong>创作要求：</strong>
            {task.requirements}
          </div>
          <div className="mt-1">
            <strong>核心约束：</strong>
            {task.constraints}
          </div>
        </div>
        <div>
          <div className="mb-1 text-[11px] font-semibold text-[#25302C]">
            创作提示词（复制到外部绘图工具出图后，再导入成品）
          </div>
          <textarea
            rows={5}
            value={currentPrompt}
            onChange={(e) => setPromptDraft(e.target.value)}
            className="w-full rounded-lg border border-[#DAD5C9] bg-white p-2 font-mono text-[11px]"
          />
          {canEdit && (
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await onAction("update_creative_task", {
                    taskId: task.id,
                    promptText: currentPrompt,
                  });
                  setPromptDraft(null);
                }}
                className="flex-1 rounded-lg border border-[#D4CFC4] bg-white py-1.5 text-[11px] font-medium text-[#25302C] hover:bg-[#F3F2EE]"
              >
                保存提示词
              </button>
              <button
                type="button"
                onClick={() => onOpenModal("import_option", { creativeTaskId: task.id })}
                className="flex-1 rounded-lg bg-[#27496D] py-1.5 text-[11px] font-medium text-white hover:bg-[#1E3B59]"
              >
                导入成品图
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== SINGLE-SELECT CLEAN INSPECTOR (Option / Keyword / Element / Direction) ====================
  const meta = getCardDisplayMeta(selectedNode);
  const singleOption =
    selectedNode.cardType === "option"
      ? project.options.find((o) => o.id === selectedNode.entityId)
      : undefined;
  const singleKeyword =
    selectedNode.cardType === "keyword"
      ? project.keywords.find((k) => k.id === selectedNode.entityId)
      : undefined;
  const singleElement =
    selectedNode.cardType === "element"
      ? project.elements.find((e) => e.id === selectedNode.entityId)
      : undefined;
  const singleDirection =
    selectedNode.cardType === "direction"
      ? project.visualDirections.find((d) => d.id === selectedNode.entityId)
      : undefined;

  return (
    <div className="space-y-3 p-3 text-xs">
      <div className="flex items-center gap-2">
        <span className="rounded bg-[#EDF5F1] px-1.5 py-0.5 text-[10px] font-semibold text-[#285C50]">
          {meta.typeLabel}
        </span>
        <span className="truncate font-bold text-[#25302C]">{meta.title}</span>
      </div>

      {meta.thumb && (
        <div className="overflow-hidden rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={meta.thumb}
            alt={meta.title}
            className="mx-auto max-h-44 w-auto object-contain"
          />
        </div>
      )}

      {singleKeyword && (
        <div className="space-y-1.5 rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] p-2.5 text-[11px]">
          {singleKeyword.reason && (
            <div className="text-[#25302C]">{singleKeyword.reason}</div>
          )}
          {singleKeyword.sourceQuote && (
            <div className="border-l-2 border-[#B9D2C1] pl-2 text-[10.5px] text-[#5B625E]">
              “{singleKeyword.sourceQuote}”
            </div>
          )}
          {singleKeyword.sourceTitle && (
            <div className="text-[10px] text-[#7A807C]">来源：{singleKeyword.sourceTitle}</div>
          )}
        </div>
      )}

      {singleElement && (
        <div className="rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] p-2.5 text-[11px] text-[#4C524E]">
          {singleElement.explanation}
        </div>
      )}

      {singleDirection && (
        <div className="space-y-1.5 rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] p-2.5 text-[11px] text-[#4C524E]">
          <div><strong>视觉要点：</strong>{singleDirection.visualNotes}</div>
          <div><strong>工艺材料：</strong>{singleDirection.materialCraft}</div>
        </div>
      )}

      {singleOption && canEdit && (
        <div className="flex flex-col gap-1.5 pt-1">
          <button
            type="button"
            onClick={() =>
              onOpenModal("stage2_handoff", { optionIds: [singleOption.id] })
            }
            className="w-full rounded-lg bg-[#27496D] py-2 text-xs font-semibold text-white hover:bg-[#1E3B59]"
          >
            提交方案 {singleOption.code} 至多方评审
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenModal("import_option_version", { optionId: singleOption.id })
            }
            className="w-full rounded-lg border border-[#D8D3C8] bg-white py-2 text-xs font-medium text-[#25302C] hover:bg-[#F5F3EE]"
          >
            上传修改版
          </button>
        </div>
      )}
    </div>
  );
}
