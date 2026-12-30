import type {
  BriefGap,
  BriefItem,
  DesignOption,
  KeywordCategory,
  LocalStyleTag,
  MaterialHighlight,
  Project,
  Role,
  StageId,
  StyleTag,
  Visibility,
} from "./types";

/**
 * Single source of truth for the "双喜·春天" 8-step walkthrough demo case.
 * All visual assets live under /demo/shuangxi-spring-v2/ so legacy history stays intact.
 */
export const SHUANGXI_WALKTHROUGH_ID = "proj_shuangxi_spring_demo";
export const LEGACY_WALKTHROUGH_ID = "proj_walkthrough_yuzu";

export const SHUANGXI_ASSETS = {
  whiteModel: "/demo/shuangxi-spring-v2/01-white-model.png",
  brandLogo: "/demo/shuangxi-spring-v2/02-brand-logo.png",
  dimensions: "/demo/shuangxi-spring-v2/03-dimensions.svg",
  refXizi: "/demo/shuangxi-spring-v2/ref-01-xizi-type.png",
  refChunchuang: "/demo/shuangxi-spring-v2/ref-02-chunchuang.png",
  refDiejuan: "/demo/shuangxi-spring-v2/ref-03-diejuan.png",
  refYulan: "/demo/shuangxi-spring-v2/ref-04-yulan.png",
  optAV1: "/demo/shuangxi-spring-v2/opt-a-chunchuang-v1.png",
  optBV1: "/demo/shuangxi-spring-v2/opt-b-diejuan-v1.png",
  optCV1: "/demo/shuangxi-spring-v2/opt-c-yulan-v1.png",
  optAV2: "/demo/shuangxi-spring-v2/opt-a-chunchuang-v2.png",
} as const;

export const SHUANGXI_PROJECT_META = {
  title: "双喜·春天",
  subtitle: "从双喜字标到三套包装方案，再到改版复评",
  description:
    "从双喜字标到三套包装方案，再到改版复评：围绕 72 mm 规格硬盒（正背面 55 × 75 mm，侧宽 11.5 mm），以 A 春窗、B 叠绢、C 玉兰开展同一品牌的三种纸面表达，并完成 A 春窗 V2 改版对比。",
  coverUrl: SHUANGXI_ASSETS.optAV1,
};

export function isShuangxiWalkthroughProject(
  project?: { id?: string; projectKind?: string } | null
): boolean {
  if (!project) return false;
  if (project.id === SHUANGXI_WALKTHROUGH_ID) return true;
  return project.projectKind === "walkthrough" && project.id !== LEGACY_WALKTHROUGH_ID;
}

export function isLegacyWalkthroughProject(
  project?: { id?: string } | null
): boolean {
  return Boolean(project && project.id === LEGACY_WALKTHROUGH_ID);
}

/**
 * Strictly identify whether an option is the "A 春窗" option of the new Shuangxi Spring case.
 * Never matches B 叠绢, C 玉兰, or arbitrary custom options that happen to share code "A".
 */
export function isShuangxiChunchuangOption(
  project: Pick<Project, "id" | "projectKind"> | null | undefined,
  option: Pick<DesignOption, "code" | "name" | "versions"> | null | undefined
): boolean {
  if (!isShuangxiWalkthroughProject(project) || !option) return false;
  const byName = /春窗/.test(option.name);
  const byAsset = option.versions.some((v) =>
    (v.imageUrl || "").includes("opt-a-chunchuang")
  );
  return byName || byAsset;
}

export type ShuangxiDirectionKey = "A" | "B" | "C" | null;

export function detectShuangxiOptionDirection(
  option?: Pick<DesignOption, "code" | "name" | "versions"> | null
): ShuangxiDirectionKey {
  if (!option) return null;
  const text = `${option.name || ""} ${(option.versions || []).map((v) => v.imageUrl).join(" ")}`;
  if (/春窗|opt-a-chunchuang/i.test(text)) return "A";
  if (/叠绢|opt-b-diejuan/i.test(text)) return "B";
  if (/玉兰|opt-c-yulan/i.test(text)) return "C";
  return null;
}

export const SHUANGXI_BRIEF_SUGGESTED_FIELDS = {
  category: "双喜·春天（Spring）72 mm 规格硬盒包装",
  audience: "20–40 岁成年女性",
  priceBand: "模拟零售价 25 元/包 · 单盒包装成本上限 1.2 元（模拟演示数据）",
  competitorBenchmark: "南京系列（品类参照）",
  mandatoryElements:
    "囍字图形、中文品牌“双喜”（优先于英文）、系列名“春天 Spring”标准字文件已提供（模拟演示数据）",
  dimensions: "正背面 55 × 75 mm（48.75 mm 设计区 + 26.25 mm 警语区），侧宽 11.5 mm",
  noticeSummary:
    "正背面下部各预留 35%（26.25 mm）黑字浅底独立警语区，装饰/烫印/纹理不遮挡；背面及侧面信息清单、印刷标准与工艺要求已确认（模拟演示数据，非真实法规或印前认证）",
};

// ==================== STEP 1: BRIEF ====================
export const SHUANGXI_BRIEF = {
  rawDemandText:
    "为“双喜·春天（Spring）”设计一套 72 mm 规格的硬盒包装。面向 20–40 岁成年女性，以南京系列为品类参照，本次重点解决系列辨识问题。无论颜色和材质怎么变，正面都应看见囍字图形、中文品牌“双喜”和系列名“春天 Spring”，其中“双喜”优先于英文。沿用现有品牌图形关系，尝试用纸面压纹、叠绢折面或玉兰浮雕表现春天，画面简洁、避免无关的跨品类图案。\n正背面各宽 55 mm、高 75 mm，侧面宽 11.5 mm；正背面下部各预留 35%（26.25 mm）警语区，黑字浅底、独立排版，不允许装饰、烫印或纹理遮挡。提交同角度三套正面效果图，评审后选一套改为第二版。\n【模拟演示数据 · 已补齐前置资料，仅用于平台演示，不代表真实调研或法规认证】\n1. 价格带：模拟零售价 25 元/包。\n2. 正式字标：模拟客户已提供双喜、囍字、春天 Spring 标准字矢量文件。\n3. 背面及侧面内容：模拟客户已确认背面信息清单、条码位及侧面标注排版要求。\n4. 材料预算：模拟单盒包装成本上限 1.2 元。\n5. 印刷规范：模拟客户已提供专色印刷标准、烫金细线（≥0.25 mm）与纸面压纹工艺要求。",
  visualSpec: {
    whiteModelImageUrl: SHUANGXI_ASSETS.whiteModel,
    whiteModelCaption: "72 mm 规格硬盒白模（正背面 55 × 75 mm，侧宽 11.5 mm）",
    noticeTitle: "正背面与侧面尺寸分区",
    noticeSummary:
      "正背面 55 × 75 mm、侧宽 11.5 mm；每面划分 48.75 mm 设计区与 26.25 mm（35%）独立警语区，黑字浅底且装饰不遮挡；背面/侧面清单与印刷规范已确认（模拟演示数据，非真实法规认证）",
    noticeImageUrl: SHUANGXI_ASSETS.dimensions,
    designElementsTitle: "双喜字标标准文件参考（模拟演示数据）",
    designElementsImageUrl: SHUANGXI_ASSETS.brandLogo,
  },
  suggestedFields: SHUANGXI_BRIEF_SUGGESTED_FIELDS,
  buildMockExtraction(uid: (prefix: string) => string): {
    items: BriefItem[];
    gaps: BriefGap[];
    suggestedFields: typeof SHUANGXI_BRIEF_SUGGESTED_FIELDS;
  } {
    return {
      items: [
        {
          id: uid("bi"),
          category: "brand",
          title: "核心识别三要素同屏且中文优先（已提供标准字文件·模拟）",
          content:
            "正面须同时出现囍字图形、中文品牌“双喜”和系列名“春天 Spring”，其中“双喜”优先于英文。【模拟演示数据】客户已提供双喜、囍字、春天 Spring 标准字矢量文件。",
          constraintType: "hard",
          sourceText: "模拟客户已提供双喜、囍字、春天 Spring 标准字矢量文件；“双喜”优先于英文。",
          sourceType: "ai_extracted",
          confirmed: false,
          visibility: "shared",
        },
        {
          id: uid("bi"),
          category: "constraint",
          title: "盒型规格、背面与侧面排版要求（已确认·模拟）",
          content:
            "正背面 55 × 75 mm、侧宽 11.5 mm（72 mm 规格硬盒）。【模拟演示数据】客户已确认背面信息清单、条码位及侧面标注排版要求。",
          constraintType: "hard",
          sourceText: "正背面各宽 55 mm、高 75 mm，侧面宽 11.5 mm；模拟客户已确认背面及侧面信息清单与排版要求。",
          sourceType: "ai_extracted",
          confirmed: false,
          visibility: "shared",
        },
        {
          id: uid("bi"),
          category: "constraint",
          title: "每面 35%（26.25 mm）独立警语区",
          content:
            "正背面下部各预留 35%（26.25 mm）警语区，黑字浅底、独立排版，不允许装饰、烫印或纹理遮挡（演示评审依据，非真实法规签样）。",
          constraintType: "hard",
          sourceText: "正背面下部各预留 35%（26.25 mm）警语区，黑字浅底、独立排版，不允许装饰、烫印或纹理遮挡。",
          sourceType: "ai_extracted",
          confirmed: false,
          visibility: "shared",
        },
        {
          id: uid("bi"),
          category: "constraint",
          title: "价格带与单盒包材预算上限（25元/包 · 成本≤1.2元·模拟）",
          content:
            "【模拟演示数据】定位模拟零售价 25 元/包，单盒包装材料与工艺总成本上限 1.2 元，所有方案须在预算与印刷规范内评估可行性。",
          constraintType: "hard",
          sourceText: "价格带：模拟零售价 25 元/包；材料预算：模拟单盒包装成本上限 1.2 元。",
          sourceType: "ai_extracted",
          confirmed: false,
          visibility: "shared",
        },
        {
          id: uid("bi"),
          category: "constraint",
          title: "印刷标准与工艺要求（已提供·模拟）",
          content:
            "【模拟演示数据】客户已提供专色印刷标准、烫金细线（≥0.25 mm）与纸面压纹工艺要求；同角度提交三套首轮正面图并选一套改版复评。",
          constraintType: "hard",
          sourceText: "模拟客户已提供专色印刷标准、烫金细线与纸面压纹工艺要求。",
          sourceType: "ai_extracted",
          confirmed: false,
          visibility: "shared",
        },
        {
          id: uid("bi"),
          category: "preference",
          title: "设计偏好：红色识别与纸面质感表达",
          content:
            "保留红色作为共同识别色（可作底色、字色或印章色）；尝试用纸面压纹、叠绢折面或玉兰浮雕表现春天，拟物只用于纸面质感，画面简洁。",
          constraintType: "preference",
          sourceText: "尝试用纸面压纹、叠绢折面或玉兰浮雕表现春天，画面简洁、避免无关的跨品类图案。",
          sourceType: "ai_extracted",
          confirmed: false,
          visibility: "shared",
        },
        {
          id: uid("bi"),
          category: "audience",
          title: "目标人群与品类参照",
          content: "面向 20–40 岁成年女性，以南京系列为品类参照，兼顾 25 元/包档位的日常自用与精致感。",
          constraintType: "preference",
          sourceText: "面向 20–40 岁成年女性，以南京系列为品类参照。",
          sourceType: "ai_extracted",
          confirmed: false,
          visibility: "shared",
        },
      ],
      gaps: [
        {
          id: uid("gap"),
          title: "大货量产前实物色差复核与正式法规签样（补充参考，不影响本轮评审）",
          description:
            "本案例中价格带、字标、背侧清单、预算及印刷规范均已补齐为【模拟演示数据】，已满足本轮五维评审要求；正式量产前仍需完成真实印厂追色签样与法规复核（非阻塞补充项）。",
          severity: "unconfirmed",
          impact: "supplementary",
          resolved: false,
        },
      ],
      suggestedFields: { ...SHUANGXI_BRIEF_SUGGESTED_FIELDS },
    };
  },
};

// ==================== STEP 2: RESEARCH MATERIALS & KEYWORDS ====================
export const SHUANGXI_MATERIALS = {
  sourceLabel: "项目字标资料 + 【模拟演示数据】市场调研与打样报价",
  merged: {
    title: "品牌元素、模拟市场调研与供应商打样反馈（演示完整包）",
    sourceUrl: "【模拟演示数据】字标整理 · 模拟客群调研 · 模拟供应商报价反馈",
    content:
      "【资料一 · 品牌元素观察】\n项目提供的双喜设计元素（已含标准字矢量文件·模拟）里，中文品牌字、并列囍字、红金配色与“春天 Spring”同时存在。囍字作为图形标记，中文“双喜”明示名称，“春天”区分系列。三条探索路线保持相同垂直读字顺序，分别用金色圆窗、米白留白与青绿色花瓣测试轮廓、留白和明暗识别，并确保警语保持独立。\n\n【资料二 · 模拟市场与目标客群调研（模拟演示数据，非真实调研）】\n针对 20–40 岁成年女性与 25 元/包价格带的模拟小图认读与偏好测试反馈（N=60 模拟样本）：\n1. 红金配色与纸面轻压纹（A 春窗）在 1.5 米货架与手机缩略图中品牌辨识最快，但初版圆章偏大导致“双喜”中文名偏弱；缩小圆章并放大中文品牌名后好感度与清晰度明显提升。\n2. 米白留白配对角红绢折面（B 叠绢）显得干净克制，符合偏好极简审美的女性群体，但情感温度与节日/礼赠气场略低于朱红底。\n3. 青绿玉兰浮雕配朱红囍印（C 玉兰）视觉差异化与春日联想最强，但深绿底与传统双喜系列的家族关联度略弱，依赖红印建立品牌认知。\n\n【资料三 · 模拟供应商报价、材料参数与打样反馈（模拟演示数据，非真实报价或合规认证）】\n对照模拟单盒包装成本上限 1.2 元与客户印刷规范（350g 烟卡/特种纸、专色印刷、烫金细线≥0.25 mm、局部压纹）的模拟打样反馈：\n- A 春窗（V1 模拟报价 1.08 元/盒，V2 精简密集花瓣后约 1.02 元/盒）：朱红专色+细金环烫金+花瓣压纹，成本在 1.2 元上限内；V1 外围密集花瓣模压损耗略高，V2 改为底部两道浅弧后压纹良率与字标清晰度显著提升。\n- B 叠绢（模拟报价 0.96 元/盒）：米白卡纸+四色/专色平印仿绢折光+局部光油，无需深压纹开模，成本最低、量产良率最稳。\n- C 玉兰（模拟报价 1.18 元/盒）：青绿特种纸+多层次浮雕压纹+朱红专色印章，单盒成本紧贴 1.2 元红线，且深绿纸面深压纹在折盒边角存在轻微爆色风险，需严格控制压纹深度。",
  },
  part1: {
    title: "品牌元素观察与纸面假设",
    sourceUrl: "项目字标资料整理",
    content:
      "项目提供的双喜设计元素里，中文品牌字、并列囍字、红金配色与“春天 Spring”同时存在。它们承担三层信息：囍字作为图形标记，中文“双喜”明示名称，“春天”区分系列。同一囍字可放入金色圆窗、印在米白留白底上，或落在青绿色花瓣间的一方红印上。三条路线保持相同垂直读字顺序，并确保底部 35% 警语是否保持独立。",
  },
  part2: {
    title: "【模拟演示数据】市场与目标客群偏好调研",
    sourceUrl: "【模拟演示数据】女性客群小图认读与偏好调研（非真实调研）",
    content:
      "【声明：以下为平台演示用模拟调研资料，非真实市场调研数据】\n针对 20–40 岁成年女性、模拟零售价 25 元/包档位的模拟偏好与小图认读反馈（模拟样本 N=60）：\n1. A 春窗（朱红金环）：红金辨识度与 25 元档精致感突出；首轮反馈指出圆章偏大、密集花瓣分散注意力，若放大中文“双喜”与“春天 Spring”则购买意向最高。\n2. B 叠绢（米白留白）：清新简洁、读字清晰，偏好极简风格的年轻受众认可度高，但视觉冲击力偏温和。\n3. C 玉兰（青绿浮雕）：春日气息与差异化辨识最强，在货架中极具新鲜感，但部分受访者需借助红印才能快速联想到双喜品牌。",
  },
  part3: {
    title: "【模拟演示数据】供应商报价、材料参数与打样反馈",
    sourceUrl: "【模拟演示数据】包材厂模拟报价与打样单（非真实报价或合规认证）",
    content:
      "【声明：以下为平台演示用模拟生产资料，不代表真实量产报价或法规/印前认证】\n基准参数：72 mm 规格硬盒（55×75×11.5 mm），350g 环保白卡/特种纸，模拟单盒成本上限 1.2 元，专色印刷+烫金细线（≥0.25 mm）+局部压纹。\n1. A 春窗：V1 模拟报价 1.08 元/盒（密集花瓣压纹模压调试耗时略高）；V2 精简为底部两道浅弧后模拟报价 1.02 元/盒，良率稳定、套印精度高。\n2. B 叠绢：模拟报价 0.96 元/盒，以平印仿绢折光+局部触感油替代复杂压纹，成本余量最大、交期最快。\n3. C 玉兰：模拟报价 1.18 元/盒，青绿特种纸叠加多阶玉兰浮雕紧贴 1.2 元预算上限，折边处压纹深浅需打样控压防露白。",
  },
  mockKeywordRules: [
    {
      phrase: "囍字",
      category: "concept_keyword" as KeywordCategory,
      reason: "品牌核心图形标记，三套方案须共同保留其对称识别轮廓",
    },
    {
      phrase: "中文品牌字",
      category: "user_need" as KeywordCategory,
      reason: "中文“双喜”明示品牌名称，缩小后仍须优先清晰读出",
    },
    {
      phrase: "春天 Spring",
      category: "concept_keyword" as KeywordCategory,
      reason: "区分系列的核心文字层，须与品牌名形成稳定垂直顺序",
    },
    {
      phrase: "金色圆窗",
      category: "design_trend" as KeywordCategory,
      reason: "方向 A（春窗）的轮廓聚焦手法，用来框住金囍并建立视觉中心",
    },
    {
      phrase: "留白",
      category: "design_trend" as KeywordCategory,
      reason: "方向 B（叠绢）利用米白底留白突出红囍与品牌字形",
    },
    {
      phrase: "青绿色花瓣",
      category: "design_trend" as KeywordCategory,
      reason: "方向 C（玉兰）以青绿纸面浮雕起伏托住朱红囍字印章",
    },
    {
      phrase: "25 元/包",
      category: "user_need" as KeywordCategory,
      reason: "【模拟演示数据】明确 25 元/包零售价格带，指导精致度与目标客群定位",
    },
    {
      phrase: "1.2 元",
      category: "opportunity" as KeywordCategory,
      reason: "【模拟演示数据】单盒包装成本上限 1.2 元，直接约束特种纸与压纹工艺复杂度",
    },
    {
      phrase: "警语保持独立",
      category: "opportunity" as KeywordCategory,
      reason: "底端 35% 警语区必须与上部纹理完全隔离，方便并排核对",
    },
  ],
};

export function extractShuangxiMaterialHighlights(
  text: string,
  defaultBriefIds: string[],
  uid: (prefix: string) => string
): MaterialHighlight[] | null {
  if (!/双喜|囍字|圆窗|纸面纹理|春天\s*Spring/.test(text)) {
    return null;
  }
  const results: MaterialHighlight[] = [];
  for (const rule of SHUANGXI_MATERIALS.mockKeywordRules) {
    const idx = text.indexOf(rule.phrase);
    if (idx !== -1) {
      results.push({
        id: uid("hl"),
        text: rule.phrase,
        category: rule.category,
        reason: rule.reason,
        relatedBriefItemIds: defaultBriefIds,
        startOffset: idx,
        endOffset: idx + rule.phrase.length,
        selected: false,
      });
    }
  }
  return results.length > 0 ? results : null;
}

// ==================== STEP 3: CONCEPT & INTERNAL REVIEW ====================
export const SHUANGXI_CONCEPT = {
  title: "双喜·春天｜一枚囍字，三种纸上春意",
  interpretation:
    "固定囍字、中文品牌和系列名的垂直顺序，把春天藏进纸张。A 用圆窗圈住金囍，外围压出花瓣。B 让两道红绢折面让出中间的米白纸，直接印红囍。C 用同色玉兰花瓣托住红印。三款都保留红色，文字与警语各有完整空间。",
  designGoals: [
    "固定囍字、中文“双喜”与“春天 Spring”的垂直读字顺序，保持三款同系列归属",
    "分别以圆窗花瓣压纹、米白叠绢折面、青绿玉兰浮雕三种纸面语言表达春意",
    "保证同角度对比及下部 35%（26.25 mm）浅底黑字警语区独立不被遮挡",
  ],
  internalReviewLeadExample:
    "同意探索三套。最想检验的是，装饰减到什么程度还能保留春天的感觉。首轮请固定观察角度、盒体高度和底部警语，把不同意见落到图形、字号或纹理上。",
  internalReviewDesignerExample:
    "我会把圆窗外的底纹、米白底的折面、青绿色的浮雕分开测试，不将三种处理堆在一个画面里。成图后并排检查小图阅读顺序。",
  defaultMustKeep: "固定囍字、中文“双喜”与“春天 Spring”垂直顺序，底部 35% 警语区保持独立",
};

// ==================== STEP 4: 4 VISUAL REFERENCES & DIRECTION ====================
export interface ShuangxiReferencePreset {
  key: "01" | "02" | "03" | "04";
  chipLabel: string;
  title: string;
  imageUrl: string;
  directionNote: string;
  palette: string[];
  overallStyles: Omit<StyleTag, "id">[];
  localTags: Omit<LocalStyleTag, "id">[];
  uncertainties: string[];
}

export const SHUANGXI_REFERENCES: ShuangxiReferencePreset[] = [
  {
    key: "01",
    chipLabel: "01 囍字与字形",
    title: "共用元素 · 红色囍字与字形轮廓",
    imageUrl: SHUANGXI_ASSETS.refXizi,
    directionNote:
      "观察两侧笔画是否成对、中央连接和方形留白是否清楚。提取“朱红、方形留白、左右对称”。此纸样仅用于看构图，正式字形以品牌方核准文件为准。",
    palette: ["#B92A24", "#F4EFE6", "#8B1F1B", "#D9CBB8"],
    overallStyles: [
      {
        label: "朱红对称囍字轮廓",
        category: "graphic",
        role: "primary",
        explanation: "左右笔画成对、中央连接稳定，方形留白清晰，适合作为三套方案的共同品牌视觉锚点。",
      },
      {
        label: "纸面字形构图基准",
        category: "typography",
        role: "accent",
        explanation: "用于在构图阶段核对图形与中文“双喜”、系列名之间的比例关系。",
      },
    ],
    localTags: [
      {
        label: "左右对称笔画",
        category: "graphic",
        role: "primary",
        explanation: "囍字双侧笔画对仗齐整，缩小后仍保持独立轮廓识别。",
        x: 50,
        y: 42,
      },
      {
        label: "方形内留白",
        category: "layout",
        role: "accent",
        explanation: "内部方形留白区决定印刷或压纹时是否糊字，须保留干净边缘。",
        x: 50,
        y: 58,
      },
      {
        label: "朱红共同识别色",
        category: "color",
        role: "primary",
        explanation: "高饱和朱红色可作底色、字色或印章色，贯穿三条方向。",
        x: 34,
        y: 48,
      },
    ],
    uncertainties: [
      "当前纸样仅用于构图与比例观察，正式囍字及中文标准字形须以品牌方核准源文件为准。",
    ],
  },
  {
    key: "02",
    chipLabel: "02 红纸金环（春窗）",
    title: "方向 A 春窗 · 红纸金环与花瓣压纹",
    imageUrl: SHUANGXI_ASSETS.refChunchuang,
    directionNote:
      "拾取金环边缘、朱红纸面和外围花瓣暗纹。圆环包住金囍，双喜和系列名位于圆外下方，暗纹不穿过字心。",
    palette: ["#B52721", "#D8B268", "#8F1E1A", "#EBD5A3"],
    overallStyles: [
      {
        label: "朱红纸面与金环圆窗",
        category: "style",
        role: "primary",
        explanation: "朱红特种纸底配细金环聚焦视觉中心，延续原品牌红金辨识度。",
      },
      {
        label: "外围花瓣压纹暗纹",
        category: "material",
        role: "accent",
        explanation: "以克制的纸面起伏表现春意，须注意与字标周边保持安全留白。",
      },
    ],
    localTags: [
      {
        label: "金色圆环边缘",
        category: "graphic",
        role: "primary",
        explanation: "圆窗结构用来框住金色囍字，聚焦第一视觉落点。",
        x: 50,
        y: 42,
      },
      {
        label: "外围花瓣压纹",
        category: "material",
        role: "accent",
        explanation: "花瓣暗纹仅布置于圆环外围，避免穿过文字中心干扰认读。",
        x: 72,
        y: 34,
      },
      {
        label: "字标下方净红区",
        category: "layout",
        role: "accent",
        explanation: "圆窗下方需留出干净朱红纸面承接“双喜”与“春天 Spring”。",
        x: 50,
        y: 72,
      },
    ],
    uncertainties: [
      "烫金细线宽度、压纹深度与朱红特种纸克重须以实际纸样打样核对。",
    ],
  },
  {
    key: "03",
    chipLabel: "03 红绸折面（叠绢）",
    title: "方向 B 叠绢 · 红绸折面与米白留白",
    imageUrl: SHUANGXI_ASSETS.refDiejuan,
    directionNote:
      "拾取左上与右下两条绢面折光以及中间米白纸。保留红色对角折面和中央留白，用印刷图形模拟绢感，不要求粘贴真实布料。",
    palette: ["#F3EEE3", "#B92823", "#D83C34", "#DCD3C2"],
    overallStyles: [
      {
        label: "米白纸面大留白",
        category: "layout",
        role: "primary",
        explanation: "中央大面积米白纸为红囍、双喜与系列名提供极高明暗对比度。",
      },
      {
        label: "对角红绢折面图形",
        category: "material",
        role: "accent",
        explanation: "左上与右下两道红绸折光通过印刷图形模拟柔和绢感，不贴真布。",
      },
    ],
    localTags: [
      {
        label: "左上红绢折光",
        category: "graphic",
        role: "accent",
        explanation: "对角斜向折面形成开合构图引导，保留红色品牌识别。",
        x: 24,
        y: 26,
      },
      {
        label: "中央米白留白区",
        category: "layout",
        role: "primary",
        explanation: "洁净米白底纸让红色囍字与品牌字形清晰独立。",
        x: 50,
        y: 50,
      },
      {
        label: "右下折面边界",
        category: "layout",
        role: "accent",
        explanation: "需控制右下红绢斜边与“Spring”文字末尾之间的安全距离。",
        x: 76,
        y: 74,
      },
    ],
    uncertainties: [
      "纸面模拟绢感的印刷光油/珠光工艺效果及耐脏性须在打样阶段核验。",
    ],
  },
  {
    key: "04",
    chipLabel: "04 青绿压纹（玉兰）",
    title: "方向 C 玉兰 · 青绿玉兰浮雕与红印",
    imageUrl: SHUANGXI_ASSETS.refYulan,
    directionNote:
      "拾取青绿色花瓣起伏、纸面阴影和朱红色圆片。让红片成为囍字章，花瓣绕开文字，需核对打样后花瓣边界能否保留。",
    palette: ["#2E6354", "#4A8070", "#C12E25", "#E5EAE3"],
    overallStyles: [
      {
        label: "青绿玉兰纸面浮雕",
        category: "material",
        role: "primary",
        explanation: "以同色系玉兰花瓣起伏和柔和光影表现春日气息，差异化最强。",
      },
      {
        label: "朱红圆片囍字印章",
        category: "color",
        role: "accent",
        explanation: "在青绿底色上以一方朱红圆印承接囍字，维系双喜品牌系列归属。",
      },
    ],
    localTags: [
      {
        label: "玉兰花瓣起伏阴影",
        category: "material",
        role: "primary",
        explanation: "花瓣走向围绕文字留出通道，避免浮雕阴影压迫字形边缘。",
        x: 32,
        y: 38,
      },
      {
        label: "朱红圆印落点",
        category: "color",
        role: "primary",
        explanation: "朱红圆片作为视觉焦点与系列识别连接器，对比鲜明。",
        x: 52,
        y: 44,
      },
      {
        label: "压纹边界清晰度（待核对）",
        category: "structure",
        role: "accent",
        explanation: "深绿特种纸压纹后的折痕与边界保留度需实样对照平印替代样。",
        uncertain: true,
        x: 70,
        y: 66,
      },
    ],
    uncertainties: [
      "青绿特种纸压纹深度、折痕耐受度及平印替代方案成本均须实样与报价验证。",
    ],
  },
];

export function matchShuangxiReferencePreset(
  title?: string,
  imageUrl?: string
): ShuangxiReferencePreset | null {
  const url = (imageUrl || "").toLowerCase();
  const t = title || "";
  if (url.includes("ref-01-xizi") || /囍字与字形|红色囍字/.test(t)) {
    return SHUANGXI_REFERENCES[0];
  }
  if (url.includes("ref-02-chunchuang") || /红纸金环|方向\s*A|春窗/.test(t)) {
    return SHUANGXI_REFERENCES[1];
  }
  if (url.includes("ref-03-diejuan") || /红绸折面|方向\s*B|叠绢/.test(t)) {
    return SHUANGXI_REFERENCES[2];
  }
  if (url.includes("ref-04-yulan") || /青绿压纹|方向\s*C|玉兰/.test(t)) {
    return SHUANGXI_REFERENCES[3];
  }
  return null;
}

export const SHUANGXI_DIRECTION = {
  title: "双喜·春天｜固定字序 × 三种纸面表达方向",
  visualNotes:
    "统一正视小角度与上部垂直读字顺序（囍字 → 中文“双喜” → “春天 Spring”）：A 春窗用朱红纸面与金环圆窗聚焦金囍、外围配克制花瓣压纹；B 叠绢以米白留白承托红囍与品牌字、两角配红绢斜向折面；C 玉兰以青绿玉兰浮雕衬托朱红囍字印章。下部 35%（26.25 mm）固定白底黑字独立警语区。",
  materialCraft:
    "拟物仅用于纸面质感：A 探索朱红特种纸 + 细金环与克制花瓣压纹；B 以印刷图形模拟绢面折光，不粘贴真实布料；C 须以同色压纹纸样与平印替代样核对细节、折痕与成本。正式字标及印前规范待客户核准。",
};

// ==================== STEP 5: CREATIVE TASK & 3 CANDIDATE OPTIONS ====================
export const SHUANGXI_CREATIVE_TASK = {
  title: "双喜·春天 72 mm 硬盒｜同一品牌的三种纸面表现",
  requirements:
    "制作 A 春窗、B 叠绢、C 玉兰各一张单盒正面图。保持暖灰背景、接近正视的小角度、相同字标顺序与白底黑字警语。上部使用同一套囍字、双喜、春天 Spring，分别测试金环、折面和浮雕。不要加入道具、人物、场景文案或其他品牌。",
  constraints:
    "正背面 55 × 75 mm，侧宽 11.5 mm；每面划分 48.75 mm 设计区与 26.25 mm（35%）独立警语区，黑字浅底且装饰不遮挡。",
  promptText:
    "Single 72mm rigid flip-top pack front view on warm neutral gray studio background, consistent near-frontal camera angle. Preserve vertical brand hierarchy: Xi graphic mark on top, Chinese brand name 双喜 larger than English, series name 春天 Spring below. Lower 35% reserved for clean light-background black-text warning zone untouched by decoration. Three paper-craft directions: (A) Vermilion paper with gold circular window & subtle petal emboss; (B) Off-white paper with diagonal red silk-fold graphic corners; (C) Celadon green magnolia relief paper with vermilion round seal. No props, no people, no unrelated motifs.",
};

export interface ShuangxiOptionPreset {
  code: "A" | "B" | "C";
  name: string;
  imageUrl: string;
  sourceNote: string;
  shortlistNote: string;
}

export const SHUANGXI_OPTIONS_V1: ShuangxiOptionPreset[] = [
  {
    code: "A",
    name: "A 春窗",
    imageUrl: SHUANGXI_ASSETS.optAV1,
    sourceNote: "首轮正面概念效果图 V1（朱红纸面 + 金色圆窗 + 花瓣压纹）",
    shortlistNote:
      "朱红底与金色圆窗最接近原始红金元素。圆形囍章明显，周围的密集花瓣压纹与较小的中文品牌字是首轮观察点。",
  },
  {
    code: "B",
    name: "B 叠绢",
    imageUrl: SHUANGXI_ASSETS.optBV1,
    sourceNote: "首轮正面概念效果图 V1（米白留白 + 红色对角折面）",
    shortlistNote:
      "把红色从底色移到囍字、品牌文字和两角。用米白留出字形空间，观察下方折面的斜边是否靠“Spring”太近。",
  },
  {
    code: "C",
    name: "C 玉兰",
    imageUrl: SHUANGXI_ASSETS.optCV1,
    sourceNote: "首轮正面概念效果图 V1（青绿玉兰浮雕 + 朱红囍印）",
    shortlistNote:
      "以玉兰起伏表现春意，红印保留系列关系。重点比较深绿底和其他两款放在一起是否仍像同一系列，另查压纹深度与实际纸样。",
  },
];

// ==================== STEP 6: EVIDENCE-DRIVEN SCORING (DEMO FALLBACK + REAL AI HELPER) ====================
export interface ShuangxiEvidenceStatus {
  hasMarketEvidence: boolean;
  hasProductionEvidence: boolean;
  hasFormalSpecEvidence: boolean;
  missingMarketReason?: string;
  missingProductionReason?: string;
  missingFormalSpecReason?: string;
}

/**
 * Inspect actual Brief + Materials + unresolved blocking gaps for the Shuangxi case.
 * - When complete simulated demo materials are present: all 5 dimensions & hard checks can score normally!
 * - When genuine evidence is missing (e.g., blocking gaps unresolved or market/production materials absent):
 *   returns false for the missing dimension so the authentic "待验证" mechanism still triggers.
 */
export function evaluateShuangxiEvidence(
  project: Project,
  activeBriefId?: string
): ShuangxiEvidenceStatus {
  const brief =
    project.briefVersions.find((b) => b.id === (activeBriefId || project.activeBriefVersionId)) ||
    project.briefVersions[project.briefVersions.length - 1];
  const fields = brief?.visualSpec?.fields;
  const briefText = [
    brief?.rawSourceText || "",
    fields?.category || "",
    fields?.audience || "",
    fields?.priceBand || "",
    fields?.competitorBenchmark || "",
    fields?.mandatoryElements || "",
    fields?.dimensions || "",
    brief?.visualSpec?.noticeSummary || "",
    ...(brief?.items || []).map((i) => `${i.title} ${i.content}`),
  ].join("\n");
  const materialsText = (project.materials || [])
    .map((m) => `${m.title} ${m.sourceTitle || ""} ${m.content}`)
    .join("\n");
  const allText = `${briefText}\n${materialsText}`;

  const unresolvedBlockingGaps = (brief?.gaps || []).filter(
    (g) =>
      !g.resolved &&
      g.impact !== "supplementary" &&
      !/非阻塞|不影响本轮|补充参考|大货|色差复核/.test(`${g.title} ${g.description}`)
  );

  const hasMarketBlockingGap = unresolvedBlockingGaps.some((g) =>
    /市场调研|客群.*偏好|价格带/.test(`${g.title} ${g.description}`)
  );
  const hasMarketMaterial =
    /市场.*调研|客群.*偏好|小图认读|受众调研|偏好测试|模拟样本/.test(allText) &&
    !/均未调查/.test(materialsText);
  const hasMarketEvidence = Boolean(hasMarketMaterial && !hasMarketBlockingGap);

  const hasProdBlockingGap = unresolvedBlockingGaps.some((g) =>
    /材料预算|工艺预算|成本上限|印刷规范|印刷标准|供应商报价|打样/.test(`${g.title} ${g.description}`)
  );
  const hasBudgetSpec =
    /(?:单盒|包装|包材).{0,10}(?:成本|预算).{0,10}1\.2\s*元|1\.2\s*元/.test(allText) ||
    (/成本上限[^\n。；]*\d+/.test(allText) && !/预算.*(?:未确认|待确认|尚未提供)/.test(briefText));
  const hasPrintingOrSupplierSpec =
    /供应商报价|打样反馈|材料参数|模拟报价|印刷标准|工艺要求/.test(allText) &&
    !/最终印刷规范[^。\n]{0,10}(?:未确认|待确认|尚未)/.test(briefText);
  const hasProductionEvidence = Boolean(
    hasBudgetSpec && hasPrintingOrSupplierSpec && !hasProdBlockingGap
  );

  const hasFormalBlockingGap = unresolvedBlockingGaps.some((g) =>
    /正式字标|背面|侧面|尺寸/.test(`${g.title} ${g.description}`)
  );
  const hasFormalSpecEvidence = Boolean(!hasFormalBlockingGap && (brief?.items?.length || 0) > 0);

  return {
    hasMarketEvidence,
    hasProductionEvidence,
    hasFormalSpecEvidence,
    missingMarketReason: hasMarketEvidence
      ? undefined
      : hasMarketBlockingGap
        ? "Brief 中仍有未解决的价格带或市场调研待确认项，市场吸引力按规则标为待验证。"
        : "尚未导入市场与目标客群调研资料（或原资料标注未调查），市场吸引力按规则标为待验证（不以 0 分替代）。",
    missingProductionReason: hasProductionEvidence
      ? undefined
      : hasProdBlockingGap
        ? "Brief 中仍有未解决的材料预算或印刷规范待确认项，生产可行性按规则标为待验证。"
        : "缺少单盒包材成本预算（如 1.2 元上限）、印刷工艺标准或供应商报价打样反馈，生产可行性按规则标为待验证（不以 0 分替代）。",
    missingFormalSpecReason: hasFormalSpecEvidence
      ? undefined
      : "正式字标文件、背面及侧面内容或盒型规格仍存在未解决的待确认项，相关硬性检查按规则标为待验证。",
  };
}

export const SHUANGXI_MOCK_SCORES: Record<
  "A" | "B" | "C",
  {
    brand: number;
    market: number;
    prod: number;
    diff: number;
    expr: number;
    brandV2?: number;
    marketV2?: number;
    prodV2?: number;
    exprV2?: number;
    visualObsV1: string;
    visualObsV2?: string;
    marketFactV1: string;
    marketFactV2?: string;
    prodFactV1: string;
    prodFactV2?: string;
    strengthsV1: string[];
    weaknessesV1: string[];
  }
> = {
  A: {
    // V1 weighted (30/25/20/15/10): 24 + 20 + 16 + 9 + 8 = 77 (#2)
    // V2 weighted (30/25/20/15/10): 30 + 25 + 20 + 9 + 10 = 94 (#1, +17 vs V1!)
    brand: 4,
    market: 4,
    prod: 4,
    diff: 3,
    expr: 4,
    brandV2: 5,
    marketV2: 5,
    prodV2: 5,
    exprV2: 5,
    visualObsV1:
      "朱红底色与金色圆窗高度呼应原品牌红金元素，正面清晰可见囍字、双喜与春天 Spring；但圆窗外围花瓣压纹较密集，缩小后“双喜”中文名相对圆章偏弱。",
    visualObsV2:
      "V2 保留朱红纸面、金囍圆章与底部三行独立警语；缩小圆章并放大中文“双喜”与“春天 Spring”，移除外围密集花瓣纹仅留底部两道浅弧，小图识别层级显著改善。",
    marketFactV1:
      "【模拟演示数据】25 元/包价格带女性客群模拟调研（N=60）显示红金春窗品牌辨识最快，但初版“双喜”小图认读略弱于圆章。",
    marketFactV2:
      "【模拟演示数据】V2 放大中文“双喜”与“春天 Spring”后，25 元/包客群小图认读清晰度与精致礼赠好感度跃居三款首位。",
    prodFactV1:
      "【模拟演示数据】供应商模拟报价约 1.08 元/盒（低于 1.2 元上限），350g 特种纸+烫金+压纹可行，但外围密集花瓣模压损耗偏高。",
    prodFactV2:
      "【模拟演示数据】V2 精简密集花瓣为底部两道浅弧后，模拟报价降至约 1.02 元/盒，模压良率与烫金套印稳定性显著提升。",
    strengthsV1: [
      "最贴近原始红金品牌资产，囍字圆章辨识度高",
      "模拟成本 1.08 元/盒符合 1.2 元预算上限，底部 35% 警语独立清晰",
    ],
    weaknessesV1: [
      "外围密集花瓣压纹与圆环争抢视线，小图下中文“双喜”和“春天 Spring”偏弱",
    ],
  },
  B: {
    // V1 weighted (30/25/20/15/10): 24 + 15 + 20 + 12 + 8 = 79 (#1 in R1!)
    brand: 4,
    market: 3,
    prod: 5,
    diff: 4,
    expr: 4,
    visualObsV1:
      "米白底面大面积留白使红色囍字与中文“双喜”对比清晰，左上与右下对角红绢折面保持红色识别；右下折面斜边与“Spring”末尾间距偏紧。",
    marketFactV1:
      "【模拟演示数据】模拟客群调研显示 B 叠绢清新克制、读字清晰，适合偏好极简风格的女性受众，但 25 元/包档位的视觉气场略显温和。",
    prodFactV1:
      "【模拟演示数据】供应商模拟报价约 0.96 元/盒（远低于 1.2 元上限），平印仿绢折光+局部光油无需深压纹开模，量产良率最稳。",
    strengthsV1: [
      "模拟成本 0.96 元/盒具备最高生产可行性与成本余量",
      "米白留白清晰克制，三层品牌文字垂直顺序明确",
    ],
    weaknessesV1: [
      "右下角红绢斜边贴近“Spring”末尾，且 25 元档情感冲击力略弱于红金款",
    ],
  },
  C: {
    // V1 weighted (30/25/20/15/10): 18 + 20 + 12 + 15 + 8 = 73 (#3 in R1)
    brand: 3,
    market: 4,
    prod: 3,
    diff: 5,
    expr: 4,
    visualObsV1:
      "青绿玉兰浮雕搭配朱红囍字圆印具有最高视觉差异化，花瓣绕开文字排布；深绿底色与传统双喜红金系列的家族归属感相对偏弱。",
    marketFactV1:
      "【模拟演示数据】模拟客群调研显示青绿玉兰春日联想与新鲜感最强，货架差异化突出，但部分受众需借助红印才能识别为双喜系列。",
    prodFactV1:
      "【模拟演示数据】供应商模拟报价约 1.18 元/盒，紧贴 1.2 元预算红线；深绿特种纸多阶浮雕折边存在轻微爆色风险，需严格控压。",
    strengthsV1: [
      "纸面玉兰浮雕表现春意独特，创意差异化最高（5 分）",
      "朱红囍印在青绿底上形成强对比视觉锚点",
    ],
    weaknessesV1: [
      "模拟报价 1.18 元/盒逼近 1.2 元上限且深绿压纹折边控压要求高，品牌系列延续度弱于 A/B",
    ],
  },
};

export const SHUANGXI_SCORING_NOTES = {
  marketUnassessableReason:
    "缺少目标客群调研与偏好观察资料，市场吸引力按规则标为待验证（不以 0 分替代）。",
  prodUnassessableReason:
    "缺少单盒材料预算、印刷工艺标准或供应商报价打样反馈，生产可行性按规则标为待验证（不以 0 分替代）。",
  hardDimensionPendingReason:
    "尚有未补齐的盒型/字标/预算/印刷规范待确认项，该硬性约束按规则标为待验证。",
  hardSimulatedPassReason:
    "依据正面效果图及已补齐的【模拟演示数据】规格（55×75×11.5 mm、35% 独立警语区、标准字文件、1.2 元预算上限与印刷规范）核验通过（演示评估，非真实法规或印前签样）。",
};

// ==================== STEP 7: COMMENTS (ROLE + OPTION + VISIBILITY AWARE) & TASKS ====================
export function getShuangxiSampleComment(params: {
  stage: StageId;
  userRole: Role;
  visibility: Visibility;
  option?: Pick<DesignOption, "code" | "name" | "versions"> | null;
  optionCode?: string;
  optionName?: string;
}): string {
  // Stage 1 is strictly internal exploration
  if (params.stage === "stage1") {
    if (params.userRole === "lead") {
      return SHUANGXI_CONCEPT.internalReviewLeadExample;
    }
    return SHUANGXI_CONCEPT.internalReviewDesignerExample;
  }

  // Stage 2: enforce visibility isolation (internal-only notes NEVER prefilled when shared or client!)
  const effectiveVisibility: Visibility =
    params.userRole === "client" ? "shared" : params.visibility;

  const dir: ShuangxiDirectionKey =
    detectShuangxiOptionDirection(params.option) ||
    (/春窗/.test(params.optionName || "")
      ? "A"
      : /叠绢/.test(params.optionName || "")
        ? "B"
        : /玉兰/.test(params.optionName || "")
          ? "C"
          : params.optionCode === "B"
            ? "B"
            : params.optionCode === "C"
              ? "C"
              : "A");

  if (dir === "B") {
    if (effectiveVisibility === "internal") {
      return "如果继续深化 B，红绢上缘向右下退开，给 Spring 末尾多留一点空白。此项留作备选，不关联到 A。";
    }
    return "米白底色让红囍与中文“双喜”非常清晰，建议核对右下角红绢斜边与“Spring”末尾的留白距离，保留作留白与字色对照。";
  }

  if (dir === "C") {
    if (effectiveVisibility === "internal") {
      return "请提供同色压纹纸样与平印替代样，对照细节、折痕和成本。未拿到样张与报价前，生产可行性保留待验证。";
    }
    return "青绿玉兰浮雕搭配朱红囍印差异化清晰，建议并排对照三款系列感，并在后续纸样阶段确认花瓣压纹细节。";
  }

  // Option A 春窗
  if (params.userRole === "client") {
    return "第一眼看见的是金色囍章，缩小后“双喜”两个字显得弱。能否让中文名更清楚，同时把“春天”留在它下面？";
  }
  if (params.userRole === "lead") {
    return "圆窗保留。四周压纹跟圆环都在争注意力，建议只在红色区域下方两角各留一道弧线。底部三行警语不要动。";
  }
  if (params.userRole === "designer") {
    return "我将缩小圆章、放大中文品牌和系列名，把花瓣减到两侧各一笔。下版会和原图等高并排，便于核对。";
  }
  return "优先把 A 做成第二版，缩小金囍圆章并放大中文“双喜”与“春天 Spring”，精简外围密集花瓣纹、保持底部三行警语独立，以验证小图认读效果。";
}

export const SHUANGXI_STEP7_REFERENCE_TASKS = [
  {
    code: "A-01",
    title: "任务 A-01 · 品牌层级：缩小金色圆章，放大“双喜”",
    detail: "缩小金色圆章，放大“双喜”。两版等高比较，第二版“双喜”整行宽度应超过圆章直径。",
  },
  {
    code: "A-02",
    title: "任务 A-02 · 装饰边界：移除外围密集花瓣纹，仅留底部两道浅弧",
    detail: "移除圆窗外围密集花瓣纹，只保留红色区域下方两条浅弧。字标周围留出完整红底。",
  },
  {
    code: "A-03",
    title: "任务 A-03 · 系列与警语：增强“春天 Spring”并保持警语独立",
    detail: "增强“春天 Spring”的亮度与字号。保持三行警语原顺序、浅底黑字与独立分区，不让弧线越界。",
  },
];

export const SHUANGXI_DESIGN_RULE_EXAMPLE =
  "同一系列的品牌名、系列名及警语顺序保持一致。主图不得替代中文品牌名。所有装饰止于设计区，警语区独立核验。";

// ==================== STEP 8: V2 UPLOAD & RE-REVIEW (STRICTLY A 春窗 ONLY) ====================
export const SHUANGXI_V2 = {
  imageUrl: SHUANGXI_ASSETS.optAV2,
  changeSummary:
    "沿用朱红纸面、金色囍章和底部三行警语。缩小圆章，放大“双喜”，提高“春天 Spring”的亮度和字号，移除大面积花瓣压纹，只在红色区域下方保留两道浅弧。",
  noSampleMessage: "本方案暂无示例修改版，可自行上传",
  reviewConclusionExample:
    "V2 缩小金囍圆章并放大中文“双喜”与“春天 Spring”，在同规则复评中综合得分较 V1 明显提升且模拟成本更具优势，建议定稿为推荐方向；量产前再完成真实印厂实物色差复核与正式法规签样。",
};
