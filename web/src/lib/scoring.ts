import type {
  ComputedOptionScore,
  CriterionScore,
  HardCheckResult,
  OptionScoreResult,
  RuleVersion,
} from "./types";

export interface WeightValidationResult {
  valid: boolean;
  totalWeight: number;
  error?: string;
}

/**
 * PRD 7.3:
 * - Total weights must equal 100%, all non-negative.
 * - Participating scoring dimensions must have positive weight.
 */
export function validateRuleWeights(rule: Pick<RuleVersion, "criteria">): WeightValidationResult {
  if (!rule.criteria || rule.criteria.length === 0) {
    return { valid: false, totalWeight: 0, error: "至少需要保留 1 个评分维度" };
  }
  let total = 0;
  for (const c of rule.criteria) {
    if (typeof c.weight !== "number" || Number.isNaN(c.weight) || c.weight < 0) {
      return { valid: false, totalWeight: total, error: `维度「${c.name}」权重不能为负数` };
    }
    if (c.weight === 0) {
      return { valid: false, totalWeight: total, error: `参与计分的维度「${c.name}」必须设置大于 0 的有效权重` };
    }
    total += c.weight;
  }
  const rounded = Math.round(total * 1000) / 1000;
  if (Math.abs(rounded - 100) > 0.001) {
    return {
      valid: false,
      totalWeight: rounded,
      error: `权重合计必须为 100%（当前为 ${rounded}%）`,
    };
  }
  return { valid: true, totalWeight: 100 };
}

/**
 * Compute deterministic programmatic scores and rankings per PRD 7.3 & 7.4:
 * - Each criterion: 0..5 or null (unassessable is NEVER treated as 0)
 * - Total score = sum(score / 5 * weight) -> max 100
 * - If ANY criterion with weight > 0 is null / unassessable / failed:
 *   - weightedScore = null
 *   - displayScore = "待验证"
 *   - rankEligible = false
 *   - partialContribution & evaluatedWeightCoverage are calculated
 * - Hard constraints:
 *   - Any fail -> hardStatus = 'fail', rankEligible = false
 *   - Else any pending_verify -> hardStatus = 'pending_verify', rankEligible = false
 *   - Else -> hardStatus = 'pass'
 * - Withdrawn options -> rankEligible = false
 * - Ranking:
 *   - Requires >= 2 eligible options for formal ranking
 *   - Sorted by exact unrounded weightedScore descending
 *   - Exact ties share the same rank (1, 1, 3) and isTied = true
 */
export function computeScoresAndRankings(
  rule: RuleVersion,
  rawResults: {
    optionId: string;
    optionVersionId: string;
    withdrawn?: boolean;
    withdrawnReason?: string;
    criterionScores: CriterionScore[];
    hardChecks: HardCheckResult[];
    status: "complete" | "partial_failed" | "failed" | "pending";
    isMockResult?: boolean;
  }[]
): { results: OptionScoreResult[]; comparableCount: number } {
  const criteriaById = new Map(rule.criteria.map((c) => [c.id, c]));

  const intermediate: (OptionScoreResult & { _withdrawn?: boolean })[] = rawResults.map((item) => {
    const scoreByCriterionId = new Map(item.criterionScores.map((s) => [s.criterionId, s]));

    let evaluatedWeight = 0;
    let partialContribution = 0;
    let missingCount = 0;
    const missingNames: string[] = [];

    for (const crit of rule.criteria) {
      if (crit.weight <= 0) continue;
      const entry = scoreByCriterionId.get(crit.id);
      if (
        !entry ||
        entry.status !== "scored" ||
        entry.score === null ||
        entry.score === undefined ||
        Number.isNaN(entry.score)
      ) {
        missingCount += 1;
        missingNames.push(crit.name);
      } else {
        const clamped = Math.max(0, Math.min(5, entry.score));
        evaluatedWeight += crit.weight;
        partialContribution += (clamped / 5) * crit.weight;
      }
    }

    // Hard constraints evaluation
    let hardStatus: "pass" | "fail" | "pending_verify" = "pass";
    const hardFailedNames: string[] = [];
    const hardPendingNames: string[] = [];

    for (const hc of rule.hardConstraints) {
      const check = item.hardChecks.find((h) => h.hardConstraintId === hc.id);
      if (!check || check.status === "pending_verify") {
        hardPendingNames.push(hc.title);
      } else if (check.status === "fail") {
        hardFailedNames.push(hc.title);
      }
    }

    if (hardFailedNames.length > 0) {
      hardStatus = "fail";
    } else if (hardPendingNames.length > 0) {
      hardStatus = "pending_verify";
    }

    const evaluatedWeightCoverage = Math.round(evaluatedWeight * 10) / 10;
    const hasCompleteEvidence = missingCount === 0 && item.status === "complete";
    const exactScore = hasCompleteEvidence ? partialContribution : null;
    const weightedScore =
      exactScore !== null ? Math.round(exactScore * 10) / 10 : null;

    const ineligibilityReasons: string[] = [];
    if (item.withdrawn) {
      ineligibilityReasons.push(
        item.withdrawnReason ? `已撤回：${item.withdrawnReason}` : "已从本轮撤回"
      );
    }
    if (hardStatus === "fail") {
      ineligibilityReasons.push(`硬性约束未通过：${hardFailedNames.join("、")}`);
    }
    if (hardStatus === "pending_verify") {
      ineligibilityReasons.push(`硬性约束待验证：${hardPendingNames.join("、")}`);
    }
    if (!hasCompleteEvidence) {
      if (missingNames.length > 0) {
        ineligibilityReasons.push(
          `维度待验证（${missingNames.join("、")}），权重覆盖率 ${evaluatedWeightCoverage}%`
        );
      } else {
        ineligibilityReasons.push("评分未完整完成");
      }
    }

    const rankEligible = ineligibilityReasons.length === 0 && exactScore !== null;

    // Ensure every criterion in rule has an entry in criterionScores in rule order
    const normalizedScores: CriterionScore[] = rule.criteria.map((c) => {
      const existing = scoreByCriterionId.get(c.id);
      if (existing) {
        return {
          ...existing,
          score:
            existing.status === "scored" && existing.score !== null
              ? Math.max(0, Math.min(5, existing.score))
              : null,
        };
      }
      return {
        criterionId: c.id,
        score: null,
        status: "unassessable",
        facts: [],
        visualObservations: [],
        aiInferences: [],
        strengths: [],
        weaknesses: [],
        toVerify: [`缺少「${criteriaById.get(c.id)?.name ?? c.id}」评估依据`],
        evidenceRefs: [],
      };
    });

    const computed: ComputedOptionScore = {
      weightedScore,
      exactScore,
      displayScore:
        exactScore !== null
          ? Number.isInteger(weightedScore)
            ? `${weightedScore}`
            : `${weightedScore?.toFixed(1)}`
          : "待验证",
      partialContribution: Math.round(partialContribution * 10) / 10,
      evaluatedWeightCoverage,
      hardStatus,
      rankEligible,
      ineligibilityReasons,
      rank: null,
      isTied: false,
    };

    return {
      optionId: item.optionId,
      optionVersionId: item.optionVersionId,
      criterionScores: normalizedScores,
      hardChecks: item.hardChecks,
      status: item.status,
      isMockResult: item.isMockResult,
      computed,
      _withdrawn: item.withdrawn,
    };
  });

  const eligible = intermediate.filter((r) => r.computed.rankEligible);
  const comparableCount = eligible.length;

  // PRD 7.4 C: At least 2 eligible options required for formal ranking
  if (comparableCount >= 2) {
    const sorted = [...eligible].sort(
      (a, b) => (b.computed.exactScore ?? -1) - (a.computed.exactScore ?? -1)
    );

    const EPS = 1e-9;
    let currentRank = 1;
    for (let i = 0; i < sorted.length; i++) {
      const curr = sorted[i];
      if (i > 0) {
        const prev = sorted[i - 1];
        if (Math.abs((curr.computed.exactScore ?? 0) - (prev.computed.exactScore ?? 0)) <= EPS) {
          curr.computed.rank = prev.computed.rank;
          curr.computed.isTied = true;
          prev.computed.isTied = true;
        } else {
          currentRank = i + 1;
          curr.computed.rank = currentRank;
        }
      } else {
        curr.computed.rank = 1;
      }
    }
  }

  return {
    results: intermediate.map(({ _withdrawn: _, ...rest }) => rest),
    comparableCount,
  };
}
