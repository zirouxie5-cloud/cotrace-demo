import type { BriefGap, BriefVersion, MaterialCard, Project } from "./types";

export type GapImpact = "blocking" | "supplementary";

const SUPPLEMENTARY_GAP_RE =
  /非阻塞|不影响本轮|不影响当前评审|补充参考|补充资料|稍后补录|大货|量产前|色差复核|色差签样|运输跌落|耐湿测试|终端陈列|冷柜防潮|打样阶段核对|非法规/;

const PLACEHOLDER_UNCONFIRMED_RE = /^(待确认|未提供|未明确|待补充|暂无|无|\s)*$/;

/**
 * Determine whether a BriefGap blocks the current round of quantitative review
 * or is a non-blocking supplementary reference.
 */
export function classifyGapImpact(gap: Pick<BriefGap, "title" | "description" | "severity" | "impact">): GapImpact {
  if (gap.impact === "blocking" || gap.impact === "supplementary") {
    return gap.impact;
  }
  const combined = `${gap.title} ${gap.description}`;
  if (SUPPLEMENTARY_GAP_RE.test(combined)) {
    return "supplementary";
  }
  return "blocking";
}

/**
 * Partition unresolved Brief gaps into blocking prerequisites vs non-blocking supplementary items.
 */
export function partitionBriefGaps(gaps: BriefGap[] | undefined | null): {
  unresolved: BriefGap[];
  blocking: BriefGap[];
  supplementary: BriefGap[];
  resolved: BriefGap[];
} {
  const list = Array.isArray(gaps) ? gaps : [];
  const resolved = list.filter((g) => g.resolved);
  const unresolved = list.filter((g) => !g.resolved);
  const blocking: BriefGap[] = [];
  const supplementary: BriefGap[] = [];
  for (const g of unresolved) {
    if (classifyGapImpact(g) === "supplementary") {
      supplementary.push(g);
    } else {
      blocking.push(g);
    }
  }
  return { unresolved, blocking, supplementary, resolved };
}

function buildEvidenceCorpus(brief: BriefVersion | undefined, materials: MaterialCard[]) {
  const fields = brief?.visualSpec?.fields;
  const briefItemsText = (brief?.items || [])
    .map((i) => `${i.title} ${i.content} ${i.sourceText || ""}`)
    .join("\n");
  const fieldsText = [
    fields?.category || "",
    fields?.audience || "",
    fields?.priceBand || "",
    fields?.competitorBenchmark || "",
    fields?.mandatoryElements || "",
    fields?.dimensions || "",
    brief?.visualSpec?.noticeSummary || "",
  ].join("\n");
  const materialsText = materials
    .map((m) => `${m.title} ${m.sourceTitle || ""} ${m.content}`)
    .join("\n");
  return {
    fields,
    briefText: `${brief?.rawSourceText || ""}\n${fieldsText}\n${briefItemsText}`,
    materialsText,
    allText: `${brief?.rawSourceText || ""}\n${fieldsText}\n${briefItemsText}\n${materialsText}`,
  };
}

function hasSubstantiveField(val?: string): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (PLACEHOLDER_UNCONFIRMED_RE.test(trimmed)) return false;
  if (/^(待确认|未提供|尚未提供)/.test(trimmed)) return false;
  return true;
}

/**
 * Check whether an individual BriefGap is already covered by current Brief fields,
 * Brief items, raw demand text, or imported project research/production materials.
 * Returns a concise resolution note when covered, or null if genuinely still missing.
 */
export function detectGapCoverageNote(
  gap: BriefGap,
  brief: BriefVersion | undefined,
  materials: MaterialCard[]
): string | null {
  if (gap.resolved) return gap.resolutionNote || "已补充";
  const label = `${gap.title} ${gap.description}`;
  const { fields, briefText, materialsText, allText } = buildEvidenceCorpus(brief, materials);

  // Initial blank walkthrough onboarding prompt
  if (/第一步：录入客户需求/.test(label)) {
    if ((brief?.items?.length || 0) > 0) {
      return "已录入并整理客户需求";
    }
    return null;
  }

  // 1. Price band (价格带)
  if (/价格带|零售价/.test(label) && !/材料.*预算|工艺预算|单盒.*成本/.test(gap.title)) {
    if (
      (hasSubstantiveField(fields?.priceBand) && /\d/.test(fields?.priceBand || "")) ||
      /(?:模拟)?零售价[^\n。；]*\d+(?:\.\d+)?\s*元|价格带[：:\s]*[^\n。；]*\d+(?:\.\d+)?\s*元/.test(allText)
    ) {
      return "已补充价格带信息";
    }
  }

  // Combined priceBand + material budget gap
  if (/价格带/.test(label) && /预算|成本/.test(label)) {
    const hasPrice =
      (hasSubstantiveField(fields?.priceBand) && /\d/.test(fields?.priceBand || "")) ||
      /(?:模拟)?零售价[^\n。；]*\d+(?:\.\d+)?\s*元|价格带[：:\s]*[^\n。；]*\d+/.test(allText);
    const hasBudget =
      /(?:单盒|单套|包材|包装).*?(?:成本|预算)[^\n。；]*\d+(?:\.\d+)?\s*元|成本上限[^\n。；]*\d+/.test(allText);
    if (hasPrice && hasBudget) {
      return "已补充价格带与单盒包材预算上限";
    }
    return null;
  }

  // 2. Material budget / packaging cost (材料预算 / 成本上限)
  if (/材料预算|包材预算|成本上限|包材成本/.test(label)) {
    if (
      /(?:单盒|单套|包材|包装).*?(?:成本|预算)[^\n。；]*\d+(?:\.\d+)?\s*元|成本上限[^\n。；]*\d+(?:\.\d+)?\s*元/.test(
        allText
      )
    ) {
      return "已补充单盒包材成本预算上限";
    }
  }

  // 3. Official logo / typography files (正式字标 / 标准字文件)
  if (/正式字标|标准字|字标文件/.test(label)) {
    if (
      /(?:已提供|已确认|标准字文件|矢量文件)[^\n。；]{0,30}(?:字标|标准字|囍字|双喜)|(?:双喜|囍字|春天\s*Spring)[^\n。；]{0,24}(?:标准字文件|正式字标|矢量文件)(?:已提供|已确认)?/.test(
        briefText
      ) &&
      !/正式字标[^。\n]{0,12}(?:未确认|待确认|待提供|尚未)/.test(briefText)
    ) {
      return "已补充正式字标标准字文件说明";
    }
  }

  // 4. Back & side content (背面及侧面内容)
  if (/背面|侧面/.test(label)) {
    if (
      /(?:背面及侧面|背面与侧面|背面|侧面)[^\n。；]{0,26}(?:已确认|信息清单|排版要求已确认|内容已确认)/.test(
        briefText
      ) &&
      !/背面及侧面内容[^。\n]{0,10}(?:未确认|待确认|尚未)/.test(briefText)
    ) {
      return "已补充背面及侧面信息清单与排版要求";
    }
  }

  // 5. Printing specification / craft standards (印刷规范 / 印刷标准)
  if (/印刷规范|印刷标准|工艺规范/.test(label)) {
    if (
      /(?:印刷标准|印刷规范|工艺要求)[^\n。；]{0,24}(?:已提供|已确认)|已提供[^\n。；]{0,24}(?:印刷标准|印刷规范|工艺要求)/.test(
        allText
      ) &&
      !/最终印刷规范[^。\n]{0,10}(?:未确认|待确认|尚未)/.test(briefText)
    ) {
      return "已补充印刷标准与工艺要求";
    }
  }

  // 6. Dimensions (包装尺寸)
  if (/尺寸规格|尺寸未明确/.test(label)) {
    if (
      (hasSubstantiveField(fields?.dimensions) && /\d+\s*[×*xX]\s*\d+/.test(fields?.dimensions || "")) ||
      /\d+\s*[×*xX]\s*\d+\s*(?:mm|cm|毫米|厘米)/i.test(briefText)
    ) {
      return "已补充包装尺寸规格";
    }
  }

  // 7. Market research (市场调研 / 客群偏好)
  if (/市场调研|客群.*偏好|观察数据|目标人群/.test(label)) {
    if (
      /市场.*调研|客群偏好|小图认读|受众调研|偏好测试/.test(materialsText) ||
      (hasSubstantiveField(fields?.audience) && /目标人群/.test(gap.title))
    ) {
      return "已补充市场与客群调研资料";
    }
  }

  // 8. Production feasibility / supplier quotation / sampling (供应商报价 / 打样)
  if (/供应商报价|打样反馈|生产可行性|纸样/.test(label)) {
    if (/供应商报价|打样反馈|材料参数|单盒报价|模压良率/.test(materialsText)) {
      return "已补充供应商报价、材料参数与打样反馈";
    }
  }

  return null;
}

/**
 * Non-destructively mark BriefGaps that are now covered by Brief fields/items or Materials as resolved.
 * Returns a new array of gaps plus the count of newly auto-resolved gaps.
 */
export function autoResolveCoveredGaps(
  brief: BriefVersion | undefined,
  materials: MaterialCard[]
): { gaps: BriefGap[]; newlyResolvedCount: number } {
  const original = brief?.gaps || [];
  let newlyResolvedCount = 0;
  const next = original.map((g) => {
    const impact = classifyGapImpact(g);
    if (g.resolved) {
      return g.impact ? g : { ...g, impact };
    }
    const note = detectGapCoverageNote(g, brief, materials);
    if (note) {
      newlyResolvedCount += 1;
      return {
        ...g,
        impact,
        resolved: true,
        resolutionNote: note,
      };
    }
    return g.impact ? g : { ...g, impact };
  });
  return { gaps: next, newlyResolvedCount };
}

/**
 * Build the current blocking infoGaps list for an active RuleVersion based on the active Brief.
 * Supplementary (non-blocking) gaps and already-resolved gaps are excluded from blocking infoGaps.
 */
export function getBlockingGapTitlesForBrief(brief: BriefVersion | undefined): string[] {
  if (!brief) return [];
  const { blocking } = partitionBriefGaps(brief.gaps);
  return blocking.map((g) => g.title);
}

/**
 * Evaluate project-level review readiness for UI banners (Brief panel & Stage 2 panel).
 */
export function evaluateReviewReadiness(
  project: Project,
  brief?: BriefVersion
): {
  blockingGaps: BriefGap[];
  supplementaryGaps: BriefGap[];
  resolvedGaps: BriefGap[];
  hasBriefItems: boolean;
  readyForReview: boolean;
} {
  const activeBrief =
    brief || project.briefVersions.find((b) => b.id === project.activeBriefVersionId);
  const { blocking, supplementary, resolved } = partitionBriefGaps(activeBrief?.gaps);
  const hasBriefItems = (activeBrief?.items?.length || 0) > 0;
  return {
    blockingGaps: blocking,
    supplementaryGaps: supplementary,
    resolvedGaps: resolved,
    hasBriefItems,
    readyForReview: hasBriefItems && blocking.length === 0,
  };
}
