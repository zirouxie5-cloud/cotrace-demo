"use client";

import React, { useState } from "react";
import { Sparkles, Send, PlusCircle, X, AlertCircle } from "lucide-react";
import type { Role, StageId } from "@/lib/types";

interface AssistantMessage {
  id: string;
  question: string;
  facts: string[];
  visualObservations: string[];
  inferences: string[];
  unconfirmed: string[];
  extractableSnippets: { text: string; suggestedType: "keyword" | "element" | "note" }[];
  isMockResult: boolean;
  createdAt: string;
}

interface AiAssistantTabProps {
  projectId: string;
  stage: StageId;
  userRole: Role;
  selectedContextTags: { id: string; label: string; cardType?: string }[];
  onRemoveContextTag: (id: string) => void;
  onExtractSnippetToCanvas: (text: string, type: "keyword" | "element" | "note") => Promise<void>;
}

function getContextualPrompts(
  stage: StageId,
  tags: { id: string; label: string; cardType?: string }[]
): string[] {
  const types = new Set(tags.map((t) => t.cardType).filter(Boolean));
  if (stage === "stage1") {
    if (types.has("reference")) {
      return [
        "这张参考图有哪些色彩和材质细节可以借鉴？",
        "参考图的风格和当前项目需求有哪些契合点？",
      ];
    }
    if (types.has("keyword")) {
      return [
        "基于已选关键词，建议两个包装概念切入方向",
        "这些关键词和客户需求之间还有哪些空白点？",
      ];
    }
    if (types.has("concept")) {
      return [
        "评估这个概念是否满足硬性要求，还有哪些待验证点？",
        "围绕这个概念推荐可探索的视觉材质方向",
      ];
    }
    if (types.has("brief")) {
      return [
        "梳理当前需求里的硬性要求与还缺的关键信息",
        "基于当前需求，建议下一步先调研哪些方向？",
      ];
    }
    if (types.has("option")) {
      return [
        "检查所选方案是否符合客户需求与硬性约束",
        "提交多方评审前，这个方案还有哪些细节可优化？",
      ];
    }
    return [
      "梳理当前需求里的关键限制和待确认项",
      "基于已有资料，建议下一步设计探索重点",
    ];
  }

  // Stage 2
  if (types.has("option")) {
    return [
      "解释所选方案的得分亮点与主要短板",
      "针对所选方案的待验证项，建议先补哪项证据？",
    ];
  }
  return [
    "对比本轮参评方案的优势与取舍重点",
    "汇总本轮尚未验证的风险项并给出验证建议",
  ];
}

export function AiAssistantTab({
  projectId,
  stage,
  userRole,
  selectedContextTags,
  onRemoveContextTag,
  onExtractSnippetToCanvas,
}: AiAssistantTabProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [extractedKeys, setExtractedKeys] = useState<Set<string>>(new Set());

  const ask = async (textToAsk?: string) => {
    const q = (textToAsk ?? question).trim();
    if (!q || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          stage,
          question: q,
          selectedNodeIds: selectedContextTags.map((t) => t.id),
          selectedLabels: selectedContextTags.map((t) => t.label),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "AI 助手请求失败");
      }
      setMessages((prev) => [
        {
          id: `msg_${Date.now()}`,
          question: q,
          ...data.reply,
          createdAt: new Date().toLocaleTimeString("zh-CN", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
        ...prev,
      ]);
      if (!textToAsk) setQuestion("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "请求失败");
    } finally {
      setLoading(false);
    }
  };

  const quickPrompts = getContextualPrompts(stage, selectedContextTags);

  return (
    <div className="flex h-full flex-col">
      {/* Compact Reference Scope Row (#33) */}
      <div className="border-b border-[#EAE6DD] bg-[#F3F2EE]/75 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="shrink-0 text-[10.5px] font-semibold text-[#5B625E]">
            本次参考：
          </span>
          {selectedContextTags.length === 0 ? (
            <span className="text-[11px] text-[#727874]">
              当前项目需求与生效规则（点选画布卡片可聚焦提问）
            </span>
          ) : (
            selectedContextTags.map((tag) => (
              <span
                key={tag.id}
                className="inline-flex items-center gap-1 rounded-md border border-[#B9D2C1] bg-[#EDF5F1] px-2 py-0.5 text-[10.5px] font-medium text-[#214B3E]"
              >
                {tag.label}
                <button
                  type="button"
                  onClick={() => onRemoveContextTag(tag.id)}
                  className="hover:text-red-600"
                  title="移除此参考对象"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))
          )}
        </div>
      </div>

      {/* Input & Contextual Quick Prompts */}
      <div className="border-b border-[#EAE6DD] p-3">
        <div className="flex gap-1.5">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && ask()}
            placeholder="想了解什么？"
            className="flex-1 rounded-lg border border-[#DAD5C9] bg-white px-2.5 py-1.5 text-xs text-[#25302C] outline-none focus:border-[#285C50]"
          />
          <button
            type="button"
            disabled={loading || !question.trim()}
            onClick={() => ask()}
            className="inline-flex items-center gap-1 rounded-lg bg-[#285C50] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1F4A40] disabled:opacity-45"
          >
            <Send className="h-3.5 w-3.5" />
            {loading ? "分析中" : "提问"}
          </button>
        </div>

        <div className="mt-2 flex flex-col gap-1">
          {quickPrompts.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => ask(p)}
              className="rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] px-2.5 py-1.5 text-left text-[11px] text-[#3C423F] transition hover:border-[#285C50]/40 hover:bg-[#EDF5F1]/50 hover:text-[#285C50]"
            >
              {p}
            </button>
          ))}
        </div>

        {error && (
          <div className="mt-2 flex items-center gap-1.5 rounded-md bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {error}
          </div>
        )}
      </div>

      {/* Responses */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {messages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DDD8CD] bg-[#FAF9F6] p-4 text-center text-[11px] text-[#727874]">
            选中画布上的任意卡片可定向提问，回答仅作参考，不会改写原稿。
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className="space-y-2 rounded-xl border border-[#E5E1D8] bg-[#FFFEFA] p-3 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2 border-b border-[#F1EEE7] pb-1.5">
                <p className="text-xs font-semibold text-[#25302C]">{m.question}</p>
                <span className="shrink-0 rounded bg-[#F3F1EB] px-1.5 py-0.5 text-[10px] text-[#6E7470]">
                  {m.isMockResult ? "演示引擎" : "真实 AI"} · {m.createdAt}
                </span>
              </div>

              {m.facts.length > 0 && (
                <div className="rounded-lg bg-[#F2F7F5] p-2">
                  <div className="text-[10.5px] font-semibold text-[#245345]">项目事实依据</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-[#2F3B36]">
                    {m.facts.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}

              {m.visualObservations.length > 0 && (
                <div className="rounded-lg bg-[#F2F5FA] p-2">
                  <div className="text-[10.5px] font-semibold text-[#26466B]">视觉观察</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-[#313B47]">
                    {m.visualObservations.map((v, i) => (
                      <li key={i}>{v}</li>
                    ))}
                  </ul>
                </div>
              )}

              {m.inferences.length > 0 && (
                <div className="rounded-lg bg-[#FAF8F2] p-2">
                  <div className="text-[10.5px] font-semibold text-[#7A5922]">
                    AI 分析推断（仅供参考，需人工确认）
                  </div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-[#4C4435]">
                    {m.inferences.map((inf, i) => (
                      <li key={i}>{inf}</li>
                    ))}
                  </ul>
                </div>
              )}

              {m.unconfirmed.length > 0 && (
                <div className="rounded-lg bg-amber-50/70 p-2">
                  <div className="text-[10.5px] font-semibold text-amber-800">待确认事项</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-amber-900/80">
                    {m.unconfirmed.map((u, i) => (
                      <li key={i}>{u}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Extract snippets to canvas as draft cards (PRD 4.4) */}
              {m.extractableSnippets.length > 0 && userRole !== "client" && (
                <div className="border-t border-[#F1EEE7] pt-2">
                  <div className="mb-1 text-[10.5px] font-medium text-[#5A615D]">
                    摘取到画布（生成草稿卡，不改写原卡）：
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {m.extractableSnippets.map((sn, idx) => {
                      const key = `${m.id}_${idx}`;
                      const done = extractedKeys.has(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={done}
                          onClick={async () => {
                            await onExtractSnippetToCanvas(sn.text, sn.suggestedType);
                            setExtractedKeys((prev) => new Set(prev).add(key));
                          }}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition ${
                            done
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-[#DAD5C9] bg-[#FAF9F6] text-[#2B312E] hover:border-[#285C50] hover:text-[#285C50]"
                          }`}
                        >
                          <PlusCircle className="h-3 w-3" />
                          {done ? `已落位：${sn.text}` : sn.text}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
