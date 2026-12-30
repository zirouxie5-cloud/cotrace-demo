const CAT_META = {
  user_need: { label: "用户需求", bg: "#E0F2FE", color: "#0C4A6E" },
  design_trend: { label: "设计趋势", bg: "#D1FAE5", color: "#065F46" },
  opportunity: { label: "机会点", bg: "#FEF3C7", color: "#92400E" },
  concept_keyword: { label: "概念关键词", bg: "#EDE9FE", color: "#5B21B6" },
  custom: { label: "自定义", bg: "#F5F5F4", color: "#44403C" },
};

const state = {
  projects: [],
  currentProjectId: "",
  sourceUrl: "",
  sourceTitle: "",
  highlights: [],
  idempotencyKey: "",
};

const elApiBase = document.getElementById("apiBase");
const elAuthToken = document.getElementById("authToken");
const elConnBadge = document.getElementById("connBadge");
const elProjectSelect = document.getElementById("projectSelect");
const elGroupSelect = document.getElementById("groupSelect");
const elBriefHint = document.getElementById("briefHint");
const elSourceInfo = document.getElementById("sourceInfo");
const elExcerptInput = document.getElementById("excerptInput");
const elResultSection = document.getElementById("resultSection");
const elHighlightReader = document.getElementById("highlightReader");
const elKeywordList = document.getElementById("keywordList");
const elPageHlStatus = document.getElementById("pageHlStatus");
const elStatusBanner = document.getElementById("statusBanner");

function showStatus(html, isError = false) {
  elStatusBanner.className = `status-banner ${isError ? "status-err" : "status-ok"}`;
  elStatusBanner.innerHTML = html;
  elStatusBanner.classList.remove("hidden");
}

function hideStatus() {
  elStatusBanner.classList.add("hidden");
}

function apiHeaders() {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${elAuthToken.value.trim()}`,
  };
}

function baseUrl() {
  return elApiBase.value.trim().replace(/\/+$/, "");
}

async function saveConfig() {
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    chrome.storage.local.set({
      packflowApiBase: baseUrl(),
      packflowToken: elAuthToken.value.trim(),
      packflowProjectId: state.currentProjectId,
    });
  }
}

async function loadProjects() {
  hideStatus();
  try {
    const res = await fetch(`${baseUrl()}/api/projects?writableOnly=1`, {
      headers: apiHeaders(),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "认证失败，请检查令牌与平台地址");
    }
    state.projects = data.projects || [];
    elConnBadge.textContent = "已授权连接";
    elConnBadge.className = "badge badge-ok";

    elProjectSelect.innerHTML = "";
    if (state.projects.length === 0) {
      elProjectSelect.innerHTML = `<option value="">暂无有写入权限的进行中项目</option>`;
      return;
    }

    for (const p of state.projects) {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `${p.name} (${p.myRole})`;
      elProjectSelect.appendChild(opt);
    }

    if (state.currentProjectId && state.projects.some((p) => p.id === state.currentProjectId)) {
      elProjectSelect.value = state.currentProjectId;
    } else {
      state.currentProjectId = state.projects[0].id;
      elProjectSelect.value = state.currentProjectId;
    }
    renderGroupsForSelectedProject();
    saveConfig();
  } catch (err) {
    elConnBadge.textContent = "连接失败";
    elConnBadge.className = "badge badge-muted";
    showStatus(err.message || "无法连接本地平台，请确认 Next.js 服务已启动", true);
  }
}

function renderGroupsForSelectedProject() {
  const proj = state.projects.find((p) => p.id === state.currentProjectId);
  elGroupSelect.innerHTML = `<option value="">默认目标分组（阶段一调研区）</option>`;
  if (!proj) {
    elBriefHint.textContent = "";
    return;
  }
  elBriefHint.textContent = `当前绑定语境：${proj.activeBriefLabel || "Brief V1"}`;
  for (const g of proj.stage1Groups || []) {
    const opt = document.createElement("option");
    opt.value = g.id;
    opt.textContent = g.title;
    elGroupSelect.appendChild(opt);
  }
}

// PRD 6.2.2 #7: Switching project prompts about unsynced selections & never silently syncs to wrong project!
elProjectSelect.addEventListener("change", () => {
  const nextId = elProjectSelect.value;
  const hasUnsynced = state.highlights.some((h) => h.selected);
  if (hasUnsynced) {
    const ok = window.confirm(
      "当前有尚未同步的已选关键词。切换目标项目后将清空旧识别结果，避免误同步到新项目，是否继续？"
    );
    if (!ok) {
      elProjectSelect.value = state.currentProjectId;
      return;
    }
    state.highlights = [];
    elResultSection.classList.add("hidden");
  }
  state.currentProjectId = nextId;
  renderGroupsForSelectedProject();
  saveConfig();
});

async function grabSelectionFromActiveTab() {
  hideStatus();
  if (typeof chrome === "undefined" || !chrome.tabs) {
    showStatus("当前不在 Chrome 扩展上下文，可直接粘贴文段测试。", false);
    return;
  }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    chrome.tabs.sendMessage(tab.id, { type: "GET_SELECTION" }, (resp) => {
      if (chrome.runtime.lastError || !resp) {
        state.sourceUrl = tab.url || "";
        state.sourceTitle = tab.title || "受限网页（侧栏降级模式）";
        elSourceInfo.textContent = `来源：${state.sourceTitle}（页面不支持脚本注入，可粘贴文字到下方）`;
        return;
      }
      state.sourceUrl = resp.pageUrl || tab.url || "";
      state.sourceTitle = resp.pageTitle || tab.title || "外部网页";
      elSourceInfo.textContent = `来源：${state.sourceTitle} (${state.sourceUrl})`;
      if (resp.selectedText) {
        elExcerptInput.value = resp.selectedText;
      } else {
        showStatus("未检测到网页划选文本：请先用鼠标选中一段文字再点抓取，或直接粘贴到文本框。", true);
      }
    });
  } catch {
    showStatus("无法读取当前标签页选段，请使用下方文本框粘贴降级模式。", true);
  }
}

function renderHighlightsUI() {
  const excerpt = elExcerptInput.value.trim();
  let html = excerpt
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  for (const hl of state.highlights) {
    const meta = CAT_META[hl.category] || CAT_META.custom;
    const escaped = hl.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    html = html.replace(
      new RegExp(escaped),
      `<mark style="background:${meta.bg};color:${meta.color};padding:0 3px;border-radius:3px;font-weight:600">${hl.text}</mark>`
    );
  }
  elHighlightReader.innerHTML = html;

  elKeywordList.innerHTML = "";
  state.highlights.forEach((hl, idx) => {
    const meta = CAT_META[hl.category] || CAT_META.custom;
    const row = document.createElement("label");
    row.className = `kw-item ${hl.selected ? "selected" : ""}`;
    row.innerHTML = `
      <input type="checkbox" data-idx="${idx}" ${hl.selected ? "checked" : ""} style="width:auto;margin-top:2px" />
      <div style="flex:1;min-width:0">
        <div>
          <strong>${hl.text}</strong>
          <span class="kw-tag" style="background:${meta.bg};color:${meta.color}">${meta.label}</span>
        </div>
        <div class="kw-reason">${hl.reason || "关联当前项目 Brief"}</div>
      </div>
    `;
    row.querySelector("input").addEventListener("change", (e) => {
      state.highlights[idx].selected = e.target.checked;
      row.classList.toggle("selected", e.target.checked);
      updateSyncButtonLabel();
    });
    elKeywordList.appendChild(row);
  });
  updateSyncButtonLabel();
}

function updateSyncButtonLabel() {
  const count = state.highlights.filter((h) => h.selected).length;
  const btn = document.getElementById("btnSync");
  btn.textContent = `同步已选关键词卡至阶段一画布（已选 ${count} 项）`;
  btn.disabled = count === 0;
}

async function analyzeExcerpt() {
  hideStatus();
  const text = elExcerptInput.value.trim();
  if (!state.currentProjectId) {
    showStatus("请先连接平台并选择目标项目。", true);
    return;
  }
  if (!text) {
    showStatus("请先划选或粘贴要识别的外部资料文本。", true);
    return;
  }

  const btn = document.getElementById("btnAnalyze");
  btn.disabled = true;
  btn.textContent = "结合 Brief 识别中…";

  try {
    const res = await fetch(`${baseUrl()}/api/extension/analyze`, {
      method: "POST",
      headers: apiHeaders(),
      body: JSON.stringify({
        projectId: state.currentProjectId,
        selectedText: text,
        sourceUrl: state.sourceUrl,
        sourceTitle: state.sourceTitle,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "识别失败");

    state.highlights = (data.highlights || []).map((h) => ({ ...h, selected: true }));
    state.idempotencyKey = `ext_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    elResultSection.classList.remove("hidden");
    renderHighlightsUI();

    // Try applying live highlights on webpage DOM, graceful fallback to popup reader
    if (typeof chrome !== "undefined" && chrome.tabs) {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        chrome.tabs.sendMessage(
          tab.id,
          { type: "APPLY_HIGHLIGHTS", highlights: state.highlights },
          (resp) => {
            if (chrome.runtime.lastError || !resp || !resp.highlighted) {
              elPageHlStatus.textContent = "插件侧栏高亮模式";
            } else {
              elPageHlStatus.textContent = `已在原网页高亮 ${resp.highlighted} 处`;
            }
          }
        );
      }
    } else {
      elPageHlStatus.textContent = "阅读区高亮模式";
    }
  } catch (err) {
    showStatus(`${err.message}（仍可手动添加关键词后同步）`, true);
    elResultSection.classList.remove("hidden");
    renderHighlightsUI();
  } finally {
    btn.disabled = false;
    btn.textContent = "结合当前 Brief 识别设计信息";
  }
}

async function syncSelectedToCanvas() {
  hideStatus();
  const chosen = state.highlights.filter((h) => h.selected);
  if (chosen.length === 0) {
    showStatus("请至少勾选 1 个关键词后再同步。", true);
    return;
  }

  const btn = document.getElementById("btnSync");
  btn.disabled = true;
  btn.textContent = "正在同步至画布…";

  try {
    const res = await fetch(`${baseUrl()}/api/extension/sync`, {
      method: "POST",
      headers: apiHeaders(),
      body: JSON.stringify({
        projectId: state.currentProjectId,
        groupId: elGroupSelect.value || undefined,
        sourceUrl: state.sourceUrl || "插件手动粘贴",
        sourceTitle: state.sourceTitle || "外部调研网页",
        selectedText: elExcerptInput.value.trim(),
        idempotencyKey: state.idempotencyKey,
        keywords: chosen.map((c) => ({
          text: c.text,
          category: c.category,
          reason: c.reason,
          relatedBriefItemIds: c.relatedBriefItemIds || [],
        })),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "同步失败");

    const openLink = `${baseUrl()}/`;
    showStatus(
      `<strong>同步成功！</strong>已向项目「${data.projectName}」新增 <strong>${data.createdCount}</strong> 张关键词卡` +
        (data.skippedCount ? `（跳过重复 ${data.skippedCount} 项）` : "") +
        `。<br/><a href="${openLink}" target="_blank" style="color:#14532d;font-weight:700;text-decoration:underline">打开画布查看新增卡片 →</a>（当前网页不会自动跳走）`
    );
  } catch (err) {
    // PRD 6.2.2 #6: Keep staged selections on failure so user can retry safely with same idempotencyKey!
    showStatus(`同步失败：${err.message}。已保留勾选暂存项，可点击按钮幂等重试。`, true);
  } finally {
    btn.disabled = false;
    updateSyncButtonLabel();
  }
}

document.getElementById("btnConnect").addEventListener("click", loadProjects);
document.getElementById("btnGrab").addEventListener("click", grabSelectionFromActiveTab);
document.getElementById("btnAnalyze").addEventListener("click", analyzeExcerpt);
document.getElementById("btnSync").addEventListener("click", syncSelectedToCanvas);

document.getElementById("btnAddManual").addEventListener("click", () => {
  const input = document.getElementById("manualKwText");
  const cat = document.getElementById("manualKwCat").value;
  const text = input.value.trim();
  if (!text) return;
  state.highlights.push({
    id: `manual_${Date.now()}`,
    text,
    category: cat,
    reason: "设计师在插件中手动补充摘录",
    relatedBriefItemIds: [],
    selected: true,
  });
  if (!state.idempotencyKey) {
    state.idempotencyKey = `ext_${Date.now().toString(36)}`;
  }
  input.value = "";
  renderHighlightsUI();
});

document.getElementById("btnClearPageHl").addEventListener("click", async () => {
  if (typeof chrome !== "undefined" && chrome.tabs) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      chrome.tabs.sendMessage(tab.id, { type: "CLEAR_HIGHLIGHTS" });
    }
  }
});

// Restore saved config & auto-connect on open
if (typeof chrome !== "undefined" && chrome.storage?.local) {
  chrome.storage.local.get(["packflowApiBase", "packflowToken", "packflowProjectId"], (res) => {
    if (res.packflowApiBase) elApiBase.value = res.packflowApiBase;
    if (res.packflowToken) elAuthToken.value = res.packflowToken;
    if (res.packflowProjectId) state.currentProjectId = res.packflowProjectId;
    loadProjects();
    grabSelectionFromActiveTab();
  });
} else {
  loadProjects();
}
