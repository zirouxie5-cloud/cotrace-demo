(() => {
  const HIGHLIGHT_CLASS = "packflow-ext-highlight";

  const CATEGORY_COLORS = {
    user_need: { bg: "#E0F2FE", border: "#38BDF8", text: "#0C4A6E", label: "用户需求" },
    design_trend: { bg: "#D1FAE5", border: "#34D399", text: "#065F46", label: "设计趋势" },
    opportunity: { bg: "#FEF3C7", border: "#FBBF24", text: "#92400E", label: "机会点" },
    concept_keyword: { bg: "#EDE9FE", border: "#A78BFA", text: "#5B21B6", label: "概念关键词" },
    custom: { bg: "#F5F5F4", border: "#A8A29E", text: "#44403C", label: "自定义" },
  };

  function clearHighlights() {
    document.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`).forEach((el) => {
      const parent = el.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(el.textContent || ""), el);
        parent.normalize();
      }
    });
  }

  function highlightPhrasesInPage(highlights) {
    clearHighlights();
    if (!Array.isArray(highlights) || highlights.length === 0) return { highlighted: 0 };

    let highlightedCount = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.parentElement) return NodeFilter.FILTER_REJECT;
        const tag = node.parentElement.tagName;
        if (["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "NOSCRIPT"].includes(tag)) {
          return NodeFilter.FILTER_REJECT;
        }
        if (node.parentElement.classList.contains(HIGHLIGHT_CLASS)) {
          return NodeFilter.FILTER_REJECT;
        }
        return node.nodeValue && node.nodeValue.trim().length > 1
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT;
      },
    });

    const textNodes = [];
    let current;
    while ((current = walker.nextNode())) {
      textNodes.push(current);
    }

    for (const hl of highlights) {
      const phrase = (hl.text || "").trim();
      if (phrase.length < 2) continue;
      const style = CATEGORY_COLORS[hl.category] || CATEGORY_COLORS.custom;

      for (const node of textNodes) {
        if (!node.parentNode || !node.nodeValue) continue;
        const idx = node.nodeValue.indexOf(phrase);
        if (idx === -1) continue;

        try {
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + phrase.length);
          const mark = document.createElement("mark");
          mark.className = HIGHLIGHT_CLASS;
          mark.title = `[${style.label}] ${hl.reason || "点击插件确认同步"}`;
          mark.style.backgroundColor = style.bg;
          mark.style.color = style.text;
          mark.style.borderBottom = `2px solid ${style.border}`;
          mark.style.borderRadius = "3px";
          mark.style.padding = "0 2px";
          range.surroundContents(mark);
          highlightedCount += 1;
          break;
        } catch {
          // Graceful fallback: popup reader still highlights the excerpt
        }
      }
    }

    return { highlighted: highlightedCount };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "GET_SELECTION") {
      const sel = window.getSelection()?.toString().trim() || "";
      sendResponse({
        selectedText: sel,
        pageUrl: window.location.href,
        pageTitle: document.title || "当前网页",
      });
      return true;
    }

    if (msg.type === "APPLY_HIGHLIGHTS") {
      const res = highlightPhrasesInPage(msg.highlights || []);
      sendResponse(res);
      return true;
    }

    if (msg.type === "CLEAR_HIGHLIGHTS") {
      clearHighlights();
      sendResponse({ ok: true });
      return true;
    }
  });
})();
