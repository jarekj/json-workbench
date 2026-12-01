(() => {
  const state = {
    mode: "edit", // "edit" | "diff"
    panes: {
      left: {
        input: document.getElementById("left-input"),
        backdrop: document.getElementById("left-backdrop"),
        gutter: document.getElementById("left-gutter"),
        linesLabel: document.getElementById("left-lines"),
        status: document.getElementById("left-status"),
        editorContainer: document.getElementById("left-editor-container"),
        diffView: document.getElementById("left-diff-view"),
        indentSelect: document.getElementById("left-indent"),
      },
      right: {
        input: document.getElementById("right-input"),
        backdrop: document.getElementById("right-backdrop"),
        gutter: document.getElementById("right-gutter"),
        linesLabel: document.getElementById("right-lines"),
        status: document.getElementById("right-status"),
        editorContainer: document.getElementById("right-editor-container"),
        diffView: document.getElementById("right-diff-view"),
        indentSelect: document.getElementById("right-indent"),
      },
    },
    toggleBtn: document.getElementById("toggle-mode-btn"),
    diffSummary: document.getElementById("diff-summary"),
  };

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function getJsonErrorIndex(text, errorMessage) {
    const posMatch = errorMessage.match(/position\s+(\d+)/i);
    if (posMatch) {
      return Math.min(parseInt(posMatch[1], 10), text.length);
    }

    const lineColMatch = errorMessage.match(/line\s+(\d+)\s+column\s+(\d+)/i);
    if (lineColMatch) {
      const targetLine = parseInt(lineColMatch[1], 10);
      const targetCol = parseInt(lineColMatch[2], 10);
      const lines = text.split("\n");
      let offset = 0;
      for (let i = 0; i < Math.min(targetLine - 1, lines.length); i++) {
        offset += lines[i].length + 1;
      }
      return Math.min(offset + Math.max(0, targetCol - 1), text.length);
    }

    return text.length > 0 ? text.length - 1 : 0;
  }

  function highlightTokens(rawSegment) {
    const tokenRegex =
      /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?|[{}\[\],:])/g;

    let result = "";
    let lastIndex = 0;
    let match;

    while ((match = tokenRegex.exec(rawSegment)) !== null) {
      if (match.index > lastIndex) {
        result += escapeHtml(rawSegment.slice(lastIndex, match.index));
      }

      const token = match[0];
      let cls = "tok-punct";

      if (token.startsWith('"')) {
        cls = match[2] ? "tok-key" : "tok-string";
      } else if (token === "true" || token === "false") {
        cls = "tok-bool";
      } else if (token === "null") {
        cls = "tok-null";
      } else if (/^-?\d/.test(token)) {
        cls = "tok-number";
      }

      result += `<span class="${cls}">${escapeHtml(token)}</span>`;
      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < rawSegment.length) {
      result += escapeHtml(rawSegment.slice(lastIndex));
    }

    return result;
  }

  function renderHighlightedCode(text, errorIndex) {
    if (!text) return "";

    if (errorIndex === null) {
      return highlightTokens(text) + (text.endsWith("\n") ? " " : "");
    }

    const safeIdx = Math.max(0, Math.min(errorIndex, text.length));
    const before = text.slice(0, safeIdx);
    const badChar = text[safeIdx] || " ";
    const after = safeIdx < text.length ? text.slice(safeIdx + 1) : "";

    const errorSpan = `<span class="json-error-underline">${escapeHtml(
      badChar === "\n" ? " \n" : badChar
    )}</span>`;

    return (
      highlightTokens(before) +
      errorSpan +
      highlightTokens(after) +
      (text.endsWith("\n") ? " " : "")
    );
  }

  function validateAndRenderPane(side) {
    const pane = state.panes[side];
    const text = pane.input.value;

    const lineCount = text === "" ? 1 : text.split("\n").length;
    pane.linesLabel.textContent = `${lineCount} ${lineCount === 1 ? "line" : "lines"}`;
    pane.gutter.textContent = Array.from({ length: lineCount }, (_, i) => i + 1).join("\n");

    if (!text.trim()) {
      pane.status.textContent = "Empty";
      pane.status.className = "status-bar empty-state";
      pane.backdrop.innerHTML = "";
      return { valid: true, empty: true };
    }

    try {
      JSON.parse(text);
      pane.status.textContent = "Valid JSON";
      pane.status.className = "status-bar";
      pane.backdrop.innerHTML = renderHighlightedCode(text, null);
      return { valid: true, empty: false };
    } catch (err) {
      const errIdx = getJsonErrorIndex(text, err.message);
      pane.status.textContent = err.message;
      pane.status.className = "status-bar invalid";
      pane.backdrop.innerHTML = renderHighlightedCode(text, errIdx);
      return { valid: false, empty: false };
    }
  }

  function syncScroll(side) {
    const pane = state.panes[side];
    pane.backdrop.scrollTop = pane.input.scrollTop;
    pane.backdrop.scrollLeft = pane.input.scrollLeft;
    pane.gutter.scrollTop = pane.input.scrollTop;
  }

  function getIndentValue(side) {
    const mode = state.panes[side].indentSelect.value;
    if (mode === "tab") return "\t";
    return Number(mode);
  }

  function getIndentUnitString(side) {
    const mode = state.panes[side].indentSelect.value;
    if (mode === "tab") return "\t";
    return " ".repeat(Number(mode));
  }

  function applyTabSize(side) {
    const pane = state.panes[side];
    const mode = pane.indentSelect.value;
    const size = mode === "4" ? "4" : "2";
    pane.input.style.tabSize = size;
    pane.backdrop.style.tabSize = size;
    pane.diffView.style.tabSize = size;
  }

  function sortJsonKeys(value, direction = "asc") {
    if (Array.isArray(value)) {
      return value.map((item) => sortJsonKeys(item, direction));
    }

    if (value !== null && typeof value === "object") {
      const sortedObj = {};
      const keys = Object.keys(value).sort((a, b) =>
        direction === "asc" ? a.localeCompare(b) : b.localeCompare(a)
      );

      for (const key of keys) {
        sortedObj[key] = sortJsonKeys(value[key], direction);
      }
      return sortedObj;
    }

    return value;
  }

  async function pasteFromClipboard(side) {
    const pane = state.panes[side];
    try {
      const clipText = await navigator.clipboard.readText();
      pane.input.value = clipText;
      validateAndRenderPane(side);
      if (state.mode === "diff") renderDiff();
    } catch (_) {
      pane.status.textContent = "Clipboard access denied — use Ctrl+V / Cmd+V in editor";
      pane.status.className = "status-bar invalid";
      pane.input.focus();
    }
  }

  function downloadJson(side) {
    const text = state.panes[side].input.value;
    const blob = new Blob([text], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${side}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleToolbarAction(side, action) {
    const pane = state.panes[side];

    if (action === "paste") {
      await pasteFromClipboard(side);
      return;
    }

    if (action === "download") {
      downloadJson(side);
      return;
    }

    if (action === "clear") {
      pane.input.value = "";
      validateAndRenderPane(side);
      if (state.mode === "diff") renderDiff();
      return;
    }

    const raw = pane.input.value;
    if (!raw.trim()) return;

    try {
      const parsed = JSON.parse(raw);
      const indent = getIndentValue(side);

      if (action === "format") {
        pane.input.value = JSON.stringify(parsed, null, indent);
      } else if (action === "minify") {
        pane.input.value = JSON.stringify(parsed);
      } else if (action === "sort-asc") {
        const sorted = sortJsonKeys(parsed, "asc");
        pane.input.value = JSON.stringify(sorted, null, indent);
      } else if (action === "sort-desc") {
        const sorted = sortJsonKeys(parsed, "desc");
        pane.input.value = JSON.stringify(sorted, null, indent);
      }

      validateAndRenderPane(side);
      if (state.mode === "diff") renderDiff();
    } catch (_) {
      validateAndRenderPane(side);
    }
  }

  function computeLineDiff(leftLines, rightLines) {
    const m = leftLines.length;
    const n = rightLines.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (leftLines[i] === rightLines[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    const leftRows = [];
    const rightRows = [];
    let i = 0;
    let j = 0;
    let additions = 0;
    let deletions = 0;

    while (i < m || j < n) {
      if (i < m && j < n && leftLines[i] === rightLines[j]) {
        leftRows.push({ type: "equal", num: i + 1, text: leftLines[i] });
        rightRows.push({ type: "equal", num: j + 1, text: rightLines[j] });
        i++;
        j++;
      } else if (j < n && (i === m || dp[i][j + 1] >= dp[i + 1][j])) {
        leftRows.push({ type: "empty", num: "", text: "" });
        rightRows.push({ type: "add", num: j + 1, text: rightLines[j] });
        additions++;
        j++;
      } else {
        leftRows.push({ type: "del", num: i + 1, text: leftLines[i] });
        rightRows.push({ type: "empty", num: "", text: "" });
        deletions++;
        i++;
      }
    }

    return { leftRows, rightRows, additions, deletions };
  }

  function buildDiffHtml(rows) {
    return rows
      .map((row) => {
        const codeHtml =
          row.type === "empty" ? "&nbsp;" : highlightTokens(row.text) || "&nbsp;";
        return `
          <div class="diff-row ${row.type}">
            <div class="diff-line-num">${row.num}</div>
            <div class="diff-line-code">${codeHtml}</div>
          </div>
        `;
      })
      .join("");
  }

  function renderDiff() {
    const leftText = state.panes.left.input.value;
    const rightText = state.panes.right.input.value;

    const leftLines = leftText === "" ? [] : leftText.split("\n");
    const rightLines = rightText === "" ? [] : rightText.split("\n");

    const { leftRows, rightRows, additions, deletions } = computeLineDiff(
      leftLines,
      rightLines
    );

    state.panes.left.diffView.innerHTML = buildDiffHtml(leftRows);
    state.panes.right.diffView.innerHTML = buildDiffHtml(rightRows);

    state.diffSummary.innerHTML = `
      <span class="stat-add">+${additions} added</span>
      <span class="stat-del">-${deletions} removed</span>
    `;
    state.diffSummary.classList.remove("hidden");
  }

  function toggleMode() {
    state.mode = state.mode === "edit" ? "diff" : "edit";
    const isDiff = state.mode === "diff";

    state.toggleBtn.textContent = isDiff ? "EDIT" : "DIFF";
    state.toggleBtn.classList.toggle("active-edit", isDiff);

    ["left", "right"].forEach((side) => {
      const pane = state.panes[side];
      pane.editorContainer.classList.toggle("hidden", isDiff);
      pane.diffView.classList.toggle("hidden", !isDiff);
      pane.input.readOnly = isDiff;
      pane.indentSelect.disabled = isDiff;
    });

    document
      .querySelectorAll(
        '[data-action="paste"], [data-action="format"], [data-action="minify"], [data-action="sort-asc"], [data-action="sort-desc"]'
      )
      .forEach((btn) => {
        btn.disabled = isDiff;
      });

    if (isDiff) {
      renderDiff();
    } else {
      state.diffSummary.classList.add("hidden");
      validateAndRenderPane("left");
      validateAndRenderPane("right");
    }
  }

  ["left", "right"].forEach((side) => {
    const pane = state.panes[side];

    pane.input.addEventListener("input", () => validateAndRenderPane(side));
    pane.input.addEventListener("scroll", () => syncScroll(side));

    pane.indentSelect.addEventListener("change", () => {
      applyTabSize(side);
      if (pane.input.value.trim()) {
        handleToolbarAction(side, "format");
      }
    });

    pane.input.addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        const indentStr = getIndentUnitString(side);
        const start = pane.input.selectionStart;
        const end = pane.input.selectionEnd;
        pane.input.value =
          pane.input.value.substring(0, start) +
          indentStr +
          pane.input.value.substring(end);
        pane.input.selectionStart = pane.input.selectionEnd = start + indentStr.length;
        validateAndRenderPane(side);
      }
    });

    pane.diffView.addEventListener("scroll", () => {
      const otherSide = side === "left" ? "right" : "left";
      state.panes[otherSide].diffView.scrollTop = pane.diffView.scrollTop;
      state.panes[otherSide].diffView.scrollLeft = pane.diffView.scrollLeft;
    });
  });

  document.querySelectorAll("[data-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      handleToolbarAction(btn.dataset.target, btn.dataset.action);
    });
  });

  state.toggleBtn.addEventListener("click", toggleMode);

  // Sample starter JSON formatted with Tabs
  state.panes.left.input.value = JSON.stringify(
    { version: 1, name: "Widget", tags: ["alpha", "beta"], active: true },
    null,
    getIndentValue("left")
  );
  state.panes.right.input.value = JSON.stringify(
    { active: true, name: "Widget Pro", version: 2, tags: ["alpha", "release"] },
    null,
    getIndentValue("right")
  );

  applyTabSize("left");
  applyTabSize("right");
  validateAndRenderPane("left");
  validateAndRenderPane("right");
})();