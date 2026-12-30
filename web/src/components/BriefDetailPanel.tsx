"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  BriefAttachment,
  BriefItem,
  BriefVersion,
  BriefVisualSpec,
  Project,
  Role,
} from "@/lib/types";
import {
  SHUANGXI_BRIEF,
  evaluateShuangxiEvidence,
  isShuangxiWalkthroughProject,
} from "@/lib/shuangxiCase";
import { evaluateReviewReadiness } from "@/lib/gapUtils";

interface BriefDetailPanelProps {
  project: Project;
  briefVersion: BriefVersion;
  userRole: Role;
  busy: boolean;
  inModal?: boolean;
  onAction: (type: string, payload?: Record<string, unknown>) => Promise<unknown>;
  onUploadImage?: (file: File) => Promise<string | null>;
}

const DEFAULT_VISUAL_SPEC: BriefVisualSpec = {
  whiteModelImageUrl: "/demo/brief-white-model.svg",
  whiteModelCaption: "盒型白模",
  noticeTitle: "注意事项",
  noticeSummary: "正面冷泡品名与卖点区占比 ≥ 25%，禁止 PVC 塑料覆膜（须 FSC 可回收纸材）",
  noticeImageUrl: "/demo/brief-notice-guide.svg",
  designElementsTitle: "03 山岚清韵设计元素 / Design elements",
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

export function BriefDetailPanel({
  project,
  briefVersion,
  userRole,
  busy,
  inModal = false,
  onAction,
  onUploadImage,
}: BriefDetailPanelProps) {
  const canEdit = userRole === "designer" || userRole === "lead";
  const [rawBriefText, setRawBriefText] = useState(briefVersion.rawSourceText || "");
  const [attachments, setAttachments] = useState<BriefAttachment[]>(
    briefVersion.sourceAttachments ? structuredClone(briefVersion.sourceAttachments) : []
  );
  const [spec, setSpec] = useState<BriefVisualSpec>(
    briefVersion.visualSpec
      ? structuredClone(briefVersion.visualSpec)
      : structuredClone(DEFAULT_VISUAL_SPEC)
  );
  const [specDirty, setSpecDirty] = useState(false);

  const isEmptyBrief = briefVersion.items.length === 0;
  // When Brief is empty, show ONLY the clean composer; once populated, collapse input by default
  const [showCustomerInput, setShowCustomerInput] = useState(isEmptyBrief);
  const [showVisualEditor, setShowVisualEditor] = useState(false);
  const [showManualAdd, setShowManualAdd] = useState(false);
  const [showSupplementaryGaps, setShowSupplementaryGaps] = useState(false);

  useEffect(() => {
    setShowCustomerInput(briefVersion.items.length === 0);
  }, [briefVersion.id, briefVersion.items.length]);

  const fillSampleBriefDemand = React.useCallback(() => {
    const sample = isShuangxiWalkthroughProject(project)
      ? SHUANGXI_BRIEF.rawDemandText
      : "客户需求：「山岚清韵」东方冷泡茶 6 袋装礼盒，主打 3 分钟冷水鲜萃、0 糖 0 香精。调性延续宋代美学与清透东方感，面向 24–35 岁新中产轻礼赠与桌面打卡，尺寸正面 168×210mm 侧面 56mm。单套包材成本 <= 18 元，须用 FSC 可回收特种纸，禁止 PVC 覆膜，竞品对标茶里与三顿半冷萃礼盒。";
    setRawBriefText(sample);
    setShowCustomerInput(true);
  }, [project]);

  // Alt+F fills sample customer demand right into the textarea (NEVER auto-submits!)
  useEffect(() => {
    if (!canEdit) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "f") {
        // When rendered in the sidebar, yield if a modal dialog or in-place comment composer is open;
        // when rendered inside the Brief modal itself (inModal=true), handle Alt+F directly!
        if (
          !inModal &&
          document.querySelector('[data-modal-dialog="true"], [data-comment-popover="true"]')
        ) {
          return;
        }
        e.preventDefault();
        fillSampleBriefDemand();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canEdit, fillSampleBriefDemand, inModal]);

  // Inline editing of AI-extracted Brief items
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingItemTitle, setEditingItemTitle] = useState("");
  const [editingItemContent, setEditingItemContent] = useState("");

  // Manual constraint item form
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newConstraint, setNewConstraint] = useState<"hard" | "preference" | "unconfirmed">(
    "preference"
  );

  useEffect(() => {
    setRawBriefText(briefVersion.rawSourceText || "");
    setAttachments(
      briefVersion.sourceAttachments ? structuredClone(briefVersion.sourceAttachments) : []
    );
    setSpec(
      briefVersion.visualSpec
        ? structuredClone(briefVersion.visualSpec)
        : structuredClone(DEFAULT_VISUAL_SPEC)
    );
    setSpecDirty(false);
  }, [
    briefVersion.id,
    briefVersion.rawSourceText,
    briefVersion.sourceAttachments,
    briefVersion.visualSpec,
  ]);

  const confirmedCount = briefVersion.items.filter((i) => i.confirmed).length;
  const hardCount = briefVersion.items.filter((i) => i.constraintType === "hard").length;
  const prefCount = briefVersion.items.filter((i) => i.constraintType === "preference").length;
  const unconfirmedCount = briefVersion.items.filter(
    (i) => i.constraintType === "unconfirmed"
  ).length;
  const readiness = evaluateReviewReadiness(project, briefVersion);
  const isShuangxi = isShuangxiWalkthroughProject(project);
  const shuangxiEvidence = isShuangxi
    ? evaluateShuangxiEvidence(project, briefVersion.id)
    : null;
  const needsShuangxiSupplement = Boolean(
    isShuangxi &&
      canEdit &&
      !isEmptyBrief &&
      (readiness.blockingGaps.length > 0 ||
        !shuangxiEvidence?.hasMarketEvidence ||
        !shuangxiEvidence?.hasProductionEvidence)
  );

  const updateField = (key: keyof BriefVisualSpec["fields"], value: string) => {
    setSpec((prev) => ({ ...prev, fields: { ...prev.fields, [key]: value } }));
    setSpecDirty(true);
  };

  const saveVisualSpec = () => {
    onAction("save_brief_version", {
      briefVersionId: briefVersion.id,
      rawSourceText: rawBriefText,
      sourceAttachments: attachments,
      visualSpec: spec,
      items: briefVersion.items,
      gaps: briefVersion.gaps,
      createNewVersion: false,
    });
    setSpecDirty(false);
  };

  const handleUploadCustomerRef = async (file: File) => {
    if (!onUploadImage) return;
    const url = await onUploadImage(file);
    if (!url) return;
    const att: BriefAttachment = {
      id: `att_${Date.now().toString(36)}`,
      name: file.name,
      url,
      role: "reference",
    };
    setAttachments((prev) => [...prev, att]);
  };

  const assignAttachmentRole = (attId: string, role: BriefAttachment["role"]) => {
    const next = attachments.map((a) => (a.id === attId ? { ...a, role } : a));
    setAttachments(next);
    const target = next.find((a) => a.id === attId);
    if (target) {
      if (role === "white_model") {
        setSpec((prev) => ({ ...prev, whiteModelImageUrl: target.url }));
        setSpecDirty(true);
      } else if (role === "design_elements") {
        setSpec((prev) => ({ ...prev, designElementsImageUrl: target.url }));
        setSpecDirty(true);
      } else if (role === "notice") {
        setSpec((prev) => ({ ...prev, noticeImageUrl: target.url }));
        setSpecDirty(true);
      }
    }
  };

  const toggleItemConfirm = (itemId: string) => {
    const nextItems = briefVersion.items.map((it) =>
      it.id === itemId ? { ...it, confirmed: !it.confirmed } : it
    );
    onAction("save_brief_version", {
      briefVersionId: briefVersion.id,
      rawSourceText: rawBriefText,
      sourceAttachments: attachments,
      visualSpec: spec,
      items: nextItems,
      gaps: briefVersion.gaps,
      createNewVersion: briefVersion.status === "confirmed",
    });
  };

  const confirmAllReadyItems = () => {
    const nextItems = briefVersion.items.map((it) =>
      it.constraintType === "unconfirmed" ? it : { ...it, confirmed: true }
    );
    onAction("save_brief_version", {
      briefVersionId: briefVersion.id,
      rawSourceText: rawBriefText,
      sourceAttachments: attachments,
      visualSpec: spec,
      items: nextItems,
      gaps: briefVersion.gaps,
      createNewVersion: briefVersion.status === "confirmed",
    });
  };

  const changeItemConstraint = (
    itemId: string,
    constraintType: "hard" | "preference" | "unconfirmed"
  ) => {
    const nextItems = briefVersion.items.map((it) =>
      it.id === itemId ? { ...it, constraintType } : it
    );
    onAction("save_brief_version", {
      briefVersionId: briefVersion.id,
      rawSourceText: rawBriefText,
      sourceAttachments: attachments,
      visualSpec: spec,
      items: nextItems,
      gaps: briefVersion.gaps,
      createNewVersion: briefVersion.status === "confirmed",
    });
  };

  const saveEditedItem = (itemId: string) => {
    if (!editingItemTitle.trim()) return;
    const nextItems = briefVersion.items.map((it) =>
      it.id === itemId
        ? { ...it, title: editingItemTitle.trim(), content: editingItemContent.trim() }
        : it
    );
    onAction("save_brief_version", {
      briefVersionId: briefVersion.id,
      rawSourceText: rawBriefText,
      sourceAttachments: attachments,
      visualSpec: spec,
      items: nextItems,
      gaps: briefVersion.gaps,
      createNewVersion: briefVersion.status === "confirmed",
    });
    setEditingItemId(null);
  };

  const deleteItem = (itemId: string) => {
    const nextItems = briefVersion.items.filter((it) => it.id !== itemId);
    onAction("save_brief_version", {
      briefVersionId: briefVersion.id,
      rawSourceText: rawBriefText,
      sourceAttachments: attachments,
      visualSpec: spec,
      items: nextItems,
      gaps: briefVersion.gaps,
      createNewVersion: briefVersion.status === "confirmed",
    });
  };

  const addManualItem = () => {
    if (!newTitle.trim() || !newContent.trim()) return;
    const newItem: BriefItem = {
      id: `bi_${Date.now().toString(36)}`,
      category: "constraint",
      title: newTitle.trim(),
      content: newContent.trim(),
      constraintType: newConstraint,
      sourceText: "设计师线下与客户沟通后手动补录",
      sourceType: "manual",
      confirmed: false,
      visibility: "shared",
    };
    onAction("save_brief_version", {
      briefVersionId: briefVersion.id,
      rawSourceText: rawBriefText,
      sourceAttachments: attachments,
      visualSpec: spec,
      items: [...briefVersion.items, newItem],
      gaps: briefVersion.gaps,
      createNewVersion: briefVersion.status === "confirmed",
    });
    setNewTitle("");
    setNewContent("");
    setShowManualAdd(false);
  };

  // Reusable clean customer demand composer (used both in empty state and collapsible re-input)
  const renderDemandComposer = (compact = false) => (
    <div className={compact ? "space-y-2.5 rounded-xl border border-[#D7E3EE] bg-[#F6F9FC] p-3" : "space-y-3"}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-semibold text-[#25302C]">
          {compact ? "修改客户需求" : "客户文字需求"}
        </span>
        <button
          type="button"
          onClick={fillSampleBriefDemand}
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#D8D3C8] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#4C524E] hover:border-[#285C50] hover:text-[#285C50]"
          title="填入当前演示项目的示例需求，需手动点击生成 (Alt+F)"
        >
          <Sparkles className="h-3 w-3" />
          使用当前案例示例
        </button>
      </div>

      <textarea
        autoFocus={inModal && isEmptyBrief}
        rows={compact ? 4 : 5}
        value={rawBriefText}
        onChange={(e) => setRawBriefText(e.target.value)}
        placeholder="粘贴或输入客户需求（产品品类、目标人群、尺寸规格、风格调性、竞品对标、合规或工艺要求）…"
        className="w-full rounded-xl border border-[#DAD5C9] bg-white p-2.5 text-[12px] leading-relaxed text-[#25302C] outline-none transition focus:border-[#285C50]"
      />

      {attachments.length > 0 && (
        <div className="space-y-1.5">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="flex items-center gap-2 rounded-lg border border-[#E5E1D8] bg-white p-1.5"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={att.url}
                alt={att.name}
                className="h-8 w-8 shrink-0 rounded border border-[#E5E1D8] object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[10.5px] font-medium text-[#25302C]">{att.name}</div>
                <select
                  value={att.role}
                  onChange={(e) =>
                    assignAttachmentRole(att.id, e.target.value as BriefAttachment["role"])
                  }
                  className="mt-0.5 rounded border border-[#DAD5C9] bg-[#FAF9F6] px-1 py-0.2 text-[10px]"
                >
                  <option value="reference">需求参考图</option>
                  <option value="white_model">同步为卡面白模图</option>
                  <option value="design_elements">同步为品牌设计元素图</option>
                  <option value="notice">同步为注意事项示意图</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                className="p-1 text-[#8A908C] hover:text-rose-600"
                title="移除附件"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        {onUploadImage ? (
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DAD5C9] bg-white px-2.5 py-2 text-[11px] font-medium text-[#434946] transition hover:border-[#285C50] hover:text-[#285C50]">
            <ImagePlus className="h-3.5 w-3.5" />
            上传参考图
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadCustomerRef(f);
              }}
            />
          </label>
        ) : (
          <span />
        )}

        <button
          type="button"
          disabled={busy || !rawBriefText.trim()}
          onClick={() =>
            onAction("extract_brief", {
              rawText: rawBriefText,
              sourceAttachments: attachments,
            })
          }
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#285C50] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1F4A40] disabled:opacity-45"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {busy ? "正在整理…" : "整理为需求草稿"}
        </button>
      </div>
      {compact && (
        <p className="text-[10.5px] text-[#66706C]">
          重新整理将生成新版需求草稿，原版本记录会自动保留，确认前不会影响历史评审。
        </p>
      )}
    </div>
  );

  // Reusable collapsible visual fields editor
  const renderVisualFieldsEditor = () => (
    <div className="space-y-2 rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] p-3">
      <div className="grid grid-cols-2 gap-2">
        {[
          { key: "category", label: "品类", placeholder: "如：72mm 女士香烟" },
          { key: "audience", label: "人群", placeholder: "如：20~40 岁女士" },
          { key: "priceBand", label: "价格带", placeholder: "待确认" },
          { key: "competitorBenchmark", label: "竞品对标", placeholder: "如：南京" },
          { key: "mandatoryElements", label: "必要元素", placeholder: "如：双喜标识、35%警语区" },
          { key: "dimensions", label: "包装尺寸", placeholder: "如：正面 55×75mm" },
        ].map((f) => (
          <div key={f.key}>
            <label className="mb-0.5 block text-[10.5px] font-medium text-[#5A615D]">
              {f.label}
            </label>
            <input
              disabled={!canEdit}
              value={spec.fields[f.key as keyof BriefVisualSpec["fields"]]}
              onChange={(e) =>
                updateField(f.key as keyof BriefVisualSpec["fields"], e.target.value)
              }
              placeholder={f.placeholder}
              className="w-full rounded-md border border-[#DAD5C9] bg-white px-2 py-1 text-[11px] disabled:opacity-70"
            />
          </div>
        ))}
      </div>

      <div>
        <label className="mb-0.5 block text-[10.5px] font-medium text-[#5A615D]">
          注意事项提示语
        </label>
        <input
          disabled={!canEdit}
          value={spec.noticeSummary}
          onChange={(e) => {
            setSpec((prev) => ({ ...prev, noticeSummary: e.target.value }));
            setSpecDirty(true);
          }}
          className="w-full rounded-md border border-[#DAD5C9] bg-white px-2 py-1 text-[11px] disabled:opacity-70"
        />
      </div>

      {canEdit && onUploadImage && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {[
            { label: "替换白模图", field: "whiteModelImageUrl" as const },
            { label: "替换注意事项图", field: "noticeImageUrl" as const },
            { label: "替换设计元素图", field: "designElementsImageUrl" as const },
          ].map((btn) => (
            <label
              key={btn.field}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#D4CFC4] bg-white px-2 py-1 text-[10.5px] text-[#3C423F] hover:border-[#285C50] hover:text-[#285C50]"
            >
              <Upload className="h-3 w-3" />
              {btn.label}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const url = await onUploadImage(f);
                  if (url) {
                    setSpec((prev) => ({ ...prev, [btn.field]: url }));
                    setSpecDirty(true);
                  }
                }}
              />
            </label>
          ))}
        </div>
      )}

      {canEdit && (
        <button
          type="button"
          disabled={busy || !specDirty}
          onClick={saveVisualSpec}
          className="w-full rounded-lg bg-[#285C50] py-1.5 text-[11px] font-medium text-white hover:bg-[#1F4A40] disabled:opacity-45"
        >
          保存卡面信息
        </button>
      )}
    </div>
  );

  // ==================== CLEAN EMPTY STATE: ONLY THE FOCUSED INPUT COMPOSER ====================
  if (isEmptyBrief) {
    return (
      <div className={inModal ? "space-y-3 text-xs" : "space-y-3 p-3 text-xs"}>
        {canEdit ? (
          renderDemandComposer(false)
        ) : (
          <div className="rounded-xl border border-[#E5E1D8] bg-[#F3F2EE]/75 p-3 text-[#666C68]">
            当前 Brief 尚未录入客户需求。
          </div>
        )}

        {canEdit && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowVisualEditor((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] text-[#757B77] hover:text-[#285C50]"
            >
              {showVisualEditor ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
              <span>{showVisualEditor ? "收起手动卡面编辑" : "或手动填写卡面字段 / 替换图片"}</span>
            </button>
            {showVisualEditor && <div className="mt-2">{renderVisualFieldsEditor()}</div>}
          </div>
        )}
      </div>
    );
  }

  // ==================== POPULATED STATE: SCANNABLE BRIEF REVIEW & EDIT (#09 / #10) ====================
  return (
    <div className={inModal ? "space-y-3 p-3 text-xs" : "space-y-3 p-3 text-xs"}>
      {/* Compact Header Summary + Re-input Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DDD4] bg-[#F3F2EE]/75 px-3 py-2.5">
        <div>
          <div className="font-bold text-[#25302C]">
            当前使用第 {briefVersion.versionNumber} 版
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#666C68]">
            <span>已确认 {confirmedCount}/{briefVersion.items.length} 条</span>
            {unconfirmedCount > 0 && (
              <span className="rounded bg-amber-50 px-1.5 py-0.2 font-medium text-amber-800">
                待确认 {unconfirmedCount} 条
              </span>
            )}
            {readiness.blockingGaps.length > 0 ? (
              <span className="rounded bg-amber-100 px-1.5 py-0.2 font-medium text-amber-900">
                必要待补 {readiness.blockingGaps.length} 项
              </span>
            ) : (
              <span className="rounded bg-emerald-50 px-1.5 py-0.2 font-medium text-emerald-700">
                资料已满足本轮评审要求
              </span>
            )}
            {readiness.supplementaryGaps.length > 0 && (
              <span className="rounded bg-stone-100 px-1.5 py-0.2 text-[#5B625E]">
                补充参考 {readiness.supplementaryGaps.length} 项
              </span>
            )}
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setShowCustomerInput((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#D4CFC4] bg-white px-2.5 py-1 text-[10.5px] font-medium text-[#3C423F] hover:border-[#285C50] hover:text-[#285C50]"
          >
            <Sparkles className="h-3 w-3 text-[#285C50]" />
            {showCustomerInput ? "返回需求列表" : "修改客户需求"}
          </button>
        )}
      </div>

      {/* When modifying customer demand, focus cleanly on the input composer so submit is never clipped (#10)! */}
      {canEdit && showCustomerInput ? (
        renderDemandComposer(true)
      ) : (
        <>
          {/* Review Readiness & Blocking vs Supplementary Gap Separation */}
          {readiness.blockingGaps.length > 0 ? (
            <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/75 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-amber-900">
                <span className="inline-flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  阻止评审的必要资料（{readiness.blockingGaps.length} 项）
                </span>
                <div className="flex items-center gap-1.5">
                  {needsShuangxiSupplement && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onAction("supplement_shuangxi_demo_data", {})}
                      className="inline-flex items-center gap-1 rounded bg-[#285C50] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#1F4A40] disabled:opacity-45"
                    >
                      <Sparkles className="h-3 w-3" />
                      补齐本例模拟资料
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setShowManualAdd(true)}
                      className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-medium text-[#285C50] hover:bg-[#EDF5F1]"
                    >
                      + 手动补充
                    </button>
                  )}
                </div>
              </div>
              {readiness.blockingGaps.map((g) => (
                <div
                  key={g.id}
                  className="flex items-start justify-between gap-2 rounded-md bg-white/90 px-2.5 py-1.5 text-[11px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-amber-950">{g.title}</div>
                    <div className="mt-0.5 text-[10.5px] text-amber-900/80">{g.description}</div>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        onAction("resolve_brief_gap", {
                          briefVersionId: briefVersion.id,
                          gapId: g.id,
                          resolved: true,
                        })
                      }
                      className="shrink-0 rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-45"
                    >
                      标为已补充
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/75 px-3 py-2 text-[11px] text-emerald-900">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                资料已满足本轮评审要求
              </span>
              {needsShuangxiSupplement && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onAction("supplement_shuangxi_demo_data", {})}
                  className="inline-flex items-center gap-1 rounded-md bg-[#285C50] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#1F4A40] disabled:opacity-45"
                >
                  <Sparkles className="h-3 w-3" />
                  补齐模拟调研与报价
                </button>
              )}
            </div>
          )}

          {readiness.supplementaryGaps.length > 0 && (
            <div className="rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] px-2.5 py-2 text-[10.5px] text-[#5B625E]">
              <button
                type="button"
                onClick={() => setShowSupplementaryGaps((v) => !v)}
                className="flex w-full items-center justify-between gap-2 text-left font-medium text-[#434946]"
              >
                <span>
                  补充资料参考（{readiness.supplementaryGaps.length} 项 · 不影响当前评审）
                </span>
                {showSupplementaryGaps ? (
                  <ChevronUp className="h-3.5 w-3.5 text-[#7A807C]" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-[#7A807C]" />
                )}
              </button>
              {showSupplementaryGaps && (
                <div className="mt-1.5 space-y-1.5 border-t border-[#EAE6DD] pt-1.5">
                  {readiness.supplementaryGaps.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-start justify-between gap-2 rounded-md bg-white px-2 py-1.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-[#25302C]">{g.title}</div>
                        <div className="mt-0.5 text-[10px] text-[#6B706C]">{g.description}</div>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            onAction("resolve_brief_gap", {
                              briefVersionId: briefVersion.id,
                              gapId: g.id,
                              resolved: true,
                            })
                          }
                          className="shrink-0 rounded border border-[#D4CFC4] bg-[#FAF9F6] px-1.5 py-0.5 text-[10px] text-[#5B625E] hover:border-emerald-500 hover:text-emerald-700"
                        >
                          已处理
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Detailed Constraints Breakdown */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#25302C]">
                需求条目（硬性 {hardCount} · 偏好 {prefCount}）
              </span>
              <div className="flex items-center gap-1.5">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setShowManualAdd((v) => !v)}
                    className="inline-flex items-center gap-0.5 rounded-md border border-[#DAD5C9] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#434946] hover:border-[#285C50] hover:text-[#285C50]"
                  >
                    <Plus className="h-3 w-3" />
                    补充要求
                  </button>
                )}
                {canEdit &&
                  briefVersion.items.some((i) => !i.confirmed && i.constraintType !== "unconfirmed") && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={confirmAllReadyItems}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2 py-0.5 text-[10.5px] font-medium text-white hover:bg-emerald-800"
                    >
                      <CheckCheck className="h-3 w-3" />
                      全部确认
                    </button>
                  )}
              </div>
            </div>

        {/* On-demand Manual Add Form */}
        {canEdit && showManualAdd && (
          <div className="space-y-1.5 rounded-xl border border-dashed border-[#B9D2C1] bg-[#FAF9F6] p-2.5">
            <div className="flex gap-1.5">
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="条目标题（如：警语区字号要求）"
                className="flex-1 rounded border border-[#DAD5C9] bg-white px-2 py-1 text-[11px]"
              />
              <select
                value={newConstraint}
                onChange={(e) =>
                  setNewConstraint(e.target.value as "hard" | "preference" | "unconfirmed")
                }
                className="rounded border border-[#DAD5C9] bg-white px-1.5 py-1 text-[11px]"
              >
                <option value="hard">硬性</option>
                <option value="preference">偏好</option>
                <option value="unconfirmed">待确认</option>
              </select>
            </div>
            <input
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="具体需求说明…"
              className="w-full rounded border border-[#DAD5C9] bg-white px-2 py-1 text-[11px]"
            />
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setShowManualAdd(false)}
                className="rounded border border-[#DAD5C9] bg-white px-2 py-0.5 text-[10.5px] text-[#5A615D]"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy || !newTitle.trim() || !newContent.trim()}
                onClick={addManualItem}
                className="rounded bg-[#285C50] px-2.5 py-0.5 text-[10.5px] font-medium text-white disabled:opacity-45"
              >
                添加条目
              </button>
            </div>
          </div>
        )}

        {briefVersion.items.map((item) => {
          const isEditingThis = editingItemId === item.id;
          return (
            <div
              key={item.id}
              className="rounded-xl border border-[#E5E1D8] bg-[#FFFEFA] p-2.5 shadow-2xs"
            >
              {isEditingThis ? (
                <div className="space-y-1.5">
                  <input
                    value={editingItemTitle}
                    onChange={(e) => setEditingItemTitle(e.target.value)}
                    className="w-full rounded border border-[#285C50] px-2 py-1 text-[11px] font-semibold"
                  />
                  <textarea
                    rows={2}
                    value={editingItemContent}
                    onChange={(e) => setEditingItemContent(e.target.value)}
                    className="w-full rounded border border-[#DAD5C9] p-1.5 text-[11px]"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingItemId(null)}
                      className="rounded border border-[#D4CFC4] px-2 py-0.5 text-[10.5px]"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => saveEditedItem(item.id)}
                      className="rounded bg-[#285C50] px-2.5 py-0.5 text-[10.5px] text-white"
                    >
                      保存修改
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-[#25302C]">{item.title}</div>
                    <div className="flex shrink-0 items-center gap-1">
                      {canEdit ? (
                        <select
                          value={item.constraintType}
                          onChange={(e) =>
                            changeItemConstraint(
                              item.id,
                              e.target.value as "hard" | "preference" | "unconfirmed"
                            )
                          }
                          className={`rounded border px-1 py-0.5 text-[10px] font-semibold outline-none ${
                            item.constraintType === "hard"
                              ? "border-rose-200 bg-rose-50 text-rose-700"
                              : item.constraintType === "preference"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-amber-200 bg-amber-50 text-amber-800"
                          }`}
                        >
                          <option value="hard">硬性约束</option>
                          <option value="preference">偏好</option>
                          <option value="unconfirmed">待确认</option>
                        </select>
                      ) : (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            item.constraintType === "hard"
                              ? "bg-rose-50 text-rose-700"
                              : item.constraintType === "preference"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {item.constraintType === "hard"
                            ? "硬性约束"
                            : item.constraintType === "preference"
                              ? "偏好"
                              : "待确认"}
                        </span>
                      )}

                      {canEdit && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => toggleItemConfirm(item.id)}
                          className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            item.confirmed
                              ? "bg-emerald-600 text-white"
                              : "border border-[#C9C4B8] bg-[#FAF9F6] text-[#4C524E] hover:border-emerald-600"
                          }`}
                        >
                          {item.confirmed && <CheckCircle2 className="h-2.5 w-2.5" />}
                          {item.confirmed ? "已确认" : "确认"}
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#4C524E]">{item.content}</p>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#838985]">
                    <span className="max-w-[230px] truncate">原文依据：{item.sourceText}</span>
                    {canEdit && (
                      <div className="flex shrink-0 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItemId(item.id);
                            setEditingItemTitle(item.title);
                            setEditingItemContent(item.content);
                          }}
                          className="text-[#27496D] hover:underline"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteItem(item.id)}
                          className="text-rose-600 hover:underline"
                        >
                          删除
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Collapsible Visual Brief Card Standard Fields Editor */}
      <div className="rounded-xl border border-[#E5E1D8] bg-[#FFFEFA]">
        <button
          type="button"
          onClick={() => setShowVisualEditor((v) => !v)}
          className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-semibold text-[#3C423F]"
        >
          <span>编辑卡面字段与白模图片</span>
          {showVisualEditor ? (
            <ChevronUp className="h-3.5 w-3.5 text-[#6B706C]" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-[#6B706C]" />
          )}
        </button>
        {showVisualEditor && (
          <div className="border-t border-[#EFECE4] p-2.5">{renderVisualFieldsEditor()}</div>
        )}
      </div>
        </>
      )}
    </div>
  );
}
