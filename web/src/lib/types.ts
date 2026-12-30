export type Role = "designer" | "lead" | "marketer" | "client";

export type StageId = "stage1" | "stage2";

export type Visibility = "internal" | "shared";

export interface UserAccount {
  id: string;
  username: string;
  password: string;
  name: string;
  role: Role;
  title: string;
  avatarColor: string;
}

export interface ProjectMember {
  userId: string;
  name: string;
  role: Role;
  title: string;
  visibleScope: "all" | "stage2_shared_only" | "internal_invited";
  revoked?: boolean;
  addedAt: string;
}

export type ProjectStatus =
  | "in_progress"
  | "pending_final_confirmation"
  | "confirmed"
  | "delivered"
  | "archived";

export interface EvidenceRef {
  type: "brief" | "material" | "keyword" | "concept" | "direction" | "rule" | "comment" | "option";
  id: string;
  label: string;
  version?: string;
  visibility?: Visibility;
}

export interface BriefItem {
  id: string;
  category: "goal" | "brand" | "audience" | "product_type" | "preference" | "constraint";
  title: string;
  content: string;
  constraintType: "hard" | "preference" | "unconfirmed";
  sourceText: string;
  sourceType: "manual" | "ai_extracted" | "document" | "image";
  confirmed: boolean;
  confirmedBy?: string;
  confirmedAt?: string;
  visibility: Visibility;
}

export interface BriefGap {
  id: string;
  title: string;
  description: string;
  severity: "conflict" | "missing" | "unconfirmed";
  /** Distinguishes review-blocking prerequisites from non-blocking supplementary references */
  impact?: "blocking" | "supplementary";
  resolved: boolean;
  resolutionNote?: string;
}

export interface BriefVisualSpec {
  whiteModelImageUrl: string;
  whiteModelCaption?: string;
  noticeTitle: string;
  noticeSummary: string;
  noticeImageUrl: string;
  designElementsTitle: string;
  designElementsImageUrl: string;
  fields: {
    category: string;
    audience: string;
    priceBand: string;
    competitorBenchmark: string;
    mandatoryElements: string;
    dimensions: string;
  };
}

export interface BriefAttachment {
  id: string;
  name: string;
  url: string;
  role: "reference" | "white_model" | "design_elements" | "notice";
}

export interface BriefVersion {
  id: string;
  projectId: string;
  versionNumber: number;
  label: string;
  status: "ai_draft" | "partially_confirmed" | "confirmed";
  rawSourceText: string;
  sourceAttachments?: BriefAttachment[];
  visualSpec?: BriefVisualSpec;
  items: BriefItem[];
  gaps: BriefGap[];
  createdBy: string;
  createdAt: string;
  confirmedBy?: string;
  confirmedAt?: string;
}

export type KeywordCategory =
  | "user_need"
  | "design_trend"
  | "opportunity"
  | "concept_keyword"
  | "custom";

export interface MaterialHighlight {
  id: string;
  text: string;
  category: KeywordCategory;
  reason: string;
  relatedBriefItemIds: string[];
  startOffset?: number;
  endOffset?: number;
  selected?: boolean;
  syncedKeywordId?: string;
}

export interface MaterialCard {
  id: string;
  projectId: string;
  title: string;
  content: string;
  sourceUrl: string;
  sourceTitle: string;
  sourceVerified: boolean;
  entry: "extension" | "in_page" | "manual";
  briefVersionId: string;
  imageUrl?: string;
  visibility: Visibility;
  highlights: MaterialHighlight[];
  recognitionStatus: "idle" | "analyzing" | "ready" | "failed";
  isStale?: boolean;
  createdBy: string;
  createdAt: string;
}

export interface KeywordCard {
  id: string;
  projectId: string;
  materialId?: string;
  text: string;
  category: KeywordCategory;
  reason: string;
  relatedBriefItemIds: string[];
  sourceQuote: string;
  sourceUrl: string;
  sourceTitle: string;
  briefVersionId: string;
  visibility: Visibility;
  isStale?: boolean;
  idempotencyKey?: string;
  createdBy: string;
  createdAt: string;
}

export interface ConceptCard {
  id: string;
  projectId: string;
  title: string;
  interpretation: string;
  designGoals: string[];
  sourceKeywordIds: string[];
  sourceMaterialIds: string[];
  briefVersionId: string;
  status: "draft" | "pending_review" | "discussing" | "approved" | "needs_revision" | "deferred";
  visibility: Visibility;
  isStale?: boolean;
  reviewNote?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface InternalReview {
  id: string;
  projectId: string;
  code: string;
  purpose: string;
  conceptIds: string[];
  reviewerIds: string[];
  status: "open" | "closed";
  snapshotConcepts: {
    conceptId: string;
    title: string;
    interpretation: string;
    briefVersionId: string;
  }[];
  decision?: {
    outcome: "approved" | "needs_revision" | "deferred";
    selectedConceptIds: string[];
    reason: string;
    mustKeep: string[];
    toVerify: string[];
    decidedBy: string;
    decidedAt: string;
  };
  createdBy: string;
  createdAt: string;
}

export type StyleTagCategory =
  | "style"
  | "color"
  | "typography"
  | "graphic"
  | "material"
  | "layout"
  | "structure";

export interface StyleTag {
  id: string;
  label: string;
  category: StyleTagCategory;
  role: "primary" | "accent";
  explanation: string;
  uncertain?: boolean;
  userEdited?: boolean;
  hidden?: boolean;
}

export interface LocalStyleTag extends StyleTag {
  x: number;
  y: number;
}

export interface ReferenceCard {
  id: string;
  projectId: string;
  title: string;
  imageUrl: string;
  sourceNote?: string;
  recognitionStatus: "idle" | "analyzing" | "ready" | "partial_failed" | "failed";
  overallStyles: StyleTag[];
  palette: string[];
  localTags: LocalStyleTag[];
  uncertainties: string[];
  isMockResult?: boolean;
  createdBy: string;
  createdAt: string;
}

export interface ElementCard {
  id: string;
  projectId: string;
  referenceId: string;
  label: string;
  category: StyleTagCategory;
  explanation: string;
  imageUrl: string;
  region?: { x: number; y: number };
  createdBy: string;
  createdAt: string;
}

export interface VisualDirectionCard {
  id: string;
  projectId: string;
  title: string;
  conceptId?: string;
  briefVersionId: string;
  elementIds: string[];
  visualNotes: string;
  formStructure: string;
  materialCraft: string;
  infoExpression: string;
  unconfirmedItems: string[];
  visibility: Visibility;
  isStale?: boolean;
  createdBy: string;
  createdAt: string;
}

export interface CreativeTaskCard {
  id: string;
  projectId: string;
  title: string;
  conceptId?: string;
  visualDirectionId?: string;
  briefVersionId: string;
  inheritedRuleIds: string[];
  requirements: string;
  constraints: string;
  promptText: string;
  promptVersion: number;
  status: "draft" | "ready" | "in_external_tool" | "completed";
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface OptionVersion {
  id: string;
  optionId: string;
  versionNumber: number;
  label: string;
  imageUrl: string;
  sourceNote: string;
  promptVersion?: number;
  changeSummary?: string;
  linkedTaskIds: string[];
  createdBy: string;
  createdAt: string;
}

export interface DesignOption {
  id: string;
  projectId: string;
  code: string;
  name: string;
  creativeTaskId?: string;
  conceptId?: string;
  visualDirectionId?: string;
  status: "draft" | "shortlisted" | "submitted" | "withdrawn" | "confirmed";
  shortlistNote?: string;
  currentVersionId: string;
  versions: OptionVersion[];
  createdBy: string;
  createdAt: string;
}

export interface Stage2Submission {
  id: string;
  projectId: string;
  optionId: string;
  optionVersionId: string;
  sharedBriefVersionId: string;
  sharedConceptIds: string[];
  sharedEvidenceIds: string[];
  allowedRoles: Role[];
  status: "active" | "withdrawn";
  withdrawnReason?: string;
  submittedBy: string;
  submittedAt: string;
}

export interface RuleCriterion {
  id: string;
  name: string;
  description: string;
  criteriaDetail: string;
  weight: number;
  evidenceRefs: EvidenceRef[];
  anchors: {
    low: string;
    mid: string;
    high: string;
  };
}

export interface HardConstraintRule {
  id: string;
  title: string;
  description: string;
  sourceRef: EvidenceRef;
}

export interface RuleVersion {
  id: string;
  projectId: string;
  code: string;
  versionNumber: number;
  briefVersionId: string;
  criteria: RuleCriterion[];
  hardConstraints: HardConstraintRule[];
  infoGaps: string[];
  confirmedBy?: string;
  confirmedAt?: string;
  createdBy: string;
  createdAt: string;
}

export interface CriterionScore {
  criterionId: string;
  score: number | null;
  status: "scored" | "unassessable" | "failed";
  facts: string[];
  visualObservations: string[];
  aiInferences: string[];
  strengths: string[];
  weaknesses: string[];
  toVerify: string[];
  evidenceRefs: EvidenceRef[];
  imageRegion?: { x: number; y: number };
}

export interface HardCheckResult {
  hardConstraintId: string;
  title: string;
  status: "pass" | "fail" | "pending_verify";
  reason: string;
  evidenceRef?: EvidenceRef;
}

export interface ComputedOptionScore {
  weightedScore: number | null;
  exactScore: number | null;
  displayScore: string;
  partialContribution: number;
  evaluatedWeightCoverage: number;
  hardStatus: "pass" | "fail" | "pending_verify";
  rankEligible: boolean;
  ineligibilityReasons: string[];
  rank: number | null;
  isTied: boolean;
}

export interface OptionScoreResult {
  optionId: string;
  optionVersionId: string;
  criterionScores: CriterionScore[];
  hardChecks: HardCheckResult[];
  status: "complete" | "partial_failed" | "failed" | "pending";
  isMockResult?: boolean;
  computed: ComputedOptionScore;
}

export interface ScoreResultSnapshot {
  id: string;
  versionNumber: number;
  ruleVersionId: string;
  createdAt: string;
  createdBy: string;
  reason?: string;
  isMockResult?: boolean;
  results: OptionScoreResult[];
  comparableCount: number;
}

export interface ReviewConclusion {
  summary: string;
  optionDecisions: {
    optionId: string;
    optionVersionId: string;
    outcome: "keep" | "eliminate" | "refine";
    rationale: string;
  }[];
  confirmedDirection: string;
  remainingVerifyItems: string[];
  dissentNotes: string[];
  status: "ai_draft" | "confirmed";
  confirmedBy?: string;
  confirmedAt?: string;
}

export interface ReviewSessionOptionSnapshot {
  optionId: string;
  optionVersionId: string;
  optionCode: string;
  optionName: string;
  versionLabel: string;
  imageUrl: string;
  withdrawn?: boolean;
  withdrawnReason?: string;
}

export interface ReviewSession {
  id: string;
  projectId: string;
  code: string;
  name: string;
  purpose: string;
  status:
    | "draft"
    | "rule_pending"
    | "scoring"
    | "ready"
    | "partial_failed"
    | "discussing"
    | "conclusion_pending"
    | "closed";
  optionSnapshots: ReviewSessionOptionSnapshot[];
  ruleVersionId: string;
  inheritedIssueIds: string[];
  scoreResultSnapshots: ScoreResultSnapshot[];
  activeScoreResultSnapshotId?: string;
  conclusion?: ReviewConclusion;
  createdBy: string;
  createdAt: string;
  closedAt?: string;
  closedBy?: string;
}

export interface CommentReply {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  content: string;
  createdAt: string;
}

export interface CommentItem {
  id: string;
  projectId: string;
  stage?: StageId;
  reviewSessionId?: string;
  internalReviewId?: string;
  optionId?: string;
  optionVersionId?: string;
  criterionId?: string;
  targetNodeId?: string;
  targetEntityId?: string;
  targetCardType?: CanvasCardType;
  targetLabel?: string;
  targetType:
    | "option_region"
    | "score_criterion"
    | "option"
    | "concept"
    | "node_pin"
    | "canvas_pin"
    | "general";
  position?: {
    x: number;
    y: number;
    space?: "image_percent" | "node_offset" | "canvas";
  };
  content: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  visibility: Visibility;
  status: "unresolved" | "responded" | "resolved";
  edited?: boolean;
  retracted?: boolean;
  replies: CommentReply[];
  createdAt: string;
  updatedAt: string;
}

export interface ConsensusItem {
  id: string;
  projectId: string;
  reviewSessionId: string;
  topic: string;
  category:
    | "unconfirmed_consensus"
    | "confirmed_consensus"
    | "disagreement"
    | "pending_clarification";
  summary: string;
  sourceCommentIds: string[];
  optionIds: string[];
  status: "ai_draft" | "confirmed" | "rejected" | "needs_reconfirm";
  confirmedBy?: string;
  confirmedAt?: string;
  hasNewObjection?: boolean;
  isMockResult?: boolean;
}

export interface RevisionTask {
  id: string;
  projectId: string;
  reviewSessionId: string;
  optionId: string;
  optionVersionId: string;
  sourceCommentIds: string[];
  title: string;
  whatToChange: string;
  assigneeId: string;
  assigneeName: string;
  verifyMethod: string;
  status: "pending_confirm" | "todo" | "in_progress" | "pending_verify" | "resolved" | "returned";
  linkedNewOptionVersionId?: string;
  confirmedBy?: string;
  confirmedAt?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  returnReason?: string;
  createdAt: string;
}

export interface ProjectDesignRule {
  id: string;
  projectId: string;
  reviewSessionId: string;
  ruleContent: string;
  reason: string;
  sourceCommentIds: string[];
  scope: "project" | "concept" | "option";
  scopeRefIds: string[];
  severity: "hard" | "guideline";
  status: "ai_draft" | "confirmed" | "inactive";
  confirmedBy?: string;
  confirmedAt?: string;
  createdAt: string;
}

export interface VerifyIssue {
  id: string;
  projectId: string;
  reviewSessionId: string;
  optionId?: string;
  optionVersionId?: string;
  title: string;
  missingEvidence: string;
  priority: "high" | "medium" | "low";
  assigneeId: string;
  assigneeName: string;
  verifyCondition: string;
  status: "open" | "verified" | "returned" | "deferred";
  evidenceNote?: string;
  sourceCommentIds: string[];
  createdAt: string;
}

export interface RejectedOpinion {
  id: string;
  projectId: string;
  reviewSessionId: string;
  sourceCommentIds: string[];
  decision: "rejected" | "deferred";
  reason: string;
  decidedBy: string;
  decidedAt: string;
}

export interface FinalConfirmation {
  id: string;
  projectId: string;
  reviewSessionId: string;
  optionId: string;
  optionVersionId: string;
  ruleVersionId: string;
  status: "pending" | "confirmed" | "returned";
  requiredApprovers: {
    userId: string;
    name: string;
    role: Role;
    status: "pending" | "accepted" | "returned";
    note?: string;
    decidedAt?: string;
  }[];
  nonBlockingExceptions: {
    title: string;
    acceptReason: string;
    owner: string;
    plan: string;
  }[];
  initiatedBy: string;
  initiatedAt: string;
  confirmedAt?: string;
}

export interface DeliveryRecord {
  id: string;
  projectId: string;
  finalConfirmationId: string;
  optionId: string;
  optionVersionId: string;
  optionName: string;
  versionLabel: string;
  imageUrl: string;
  designNote: string;
  sharedConclusionSummary: string;
  nonBlockingNotes: string[];
  deliveredBy: string;
  deliveredAt: string;
  status: "delivered";
}

export type CanvasCardType =
  | "brief"
  | "material"
  | "keyword"
  | "concept"
  | "reference"
  | "element"
  | "direction"
  | "task"
  | "option"
  | "conclusion"
  | "rule";

export interface CanvasNode {
  id: string;
  cardType: CanvasCardType;
  entityId: string;
  x: number;
  y: number;
  w: number;
  collapsed?: boolean;
  groupId?: string;
}

export interface CanvasEdge {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  relationLabel?: string;
}

export interface CanvasGroup {
  id: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

export interface CanvasVersion {
  id: string;
  projectId: string;
  stage: StageId;
  versionNumber: number;
  name: string;
  status: "draft" | "frozen";
  parentId?: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  groups: CanvasGroup[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  projectKind?: "showcase" | "walkthrough" | "custom";
  status: ProjectStatus;
  reopenReason?: string;
  activeBriefVersionId: string;
  activeStage1CanvasId: string;
  activeStage2CanvasId: string;
  activeReviewSessionId?: string;
  members: ProjectMember[];
  briefVersions: BriefVersion[];
  materials: MaterialCard[];
  keywords: KeywordCard[];
  concepts: ConceptCard[];
  internalReviews: InternalReview[];
  references: ReferenceCard[];
  elements: ElementCard[];
  visualDirections: VisualDirectionCard[];
  creativeTasks: CreativeTaskCard[];
  options: DesignOption[];
  submissions: Stage2Submission[];
  ruleVersions: RuleVersion[];
  reviewSessions: ReviewSession[];
  comments: CommentItem[];
  consensusItems: ConsensusItem[];
  revisionTasks: RevisionTask[];
  designRules: ProjectDesignRule[];
  verifyIssues: VerifyIssue[];
  rejectedOpinions: RejectedOpinion[];
  finalConfirmations: FinalConfirmation[];
  deliveries: DeliveryRecord[];
  canvasVersions: CanvasVersion[];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface AISettings {
  mode: "mock" | "real";
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel: string;
  visionBaseUrl?: string;
  visionApiKey?: string;
}

export interface DatabaseState {
  users: UserAccount[];
  projects: Project[];
  aiSettings: AISettings;
  extensionTokens: {
    token: string;
    userId: string;
    createdAt: string;
  }[];
  updatedAt: string;
}

export interface AuthContext {
  realUser: UserAccount;
  effectiveUser: UserAccount;
  isSimulating: boolean;
}
