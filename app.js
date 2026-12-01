(() => {
  const createPaneState = (side) => ({
    input: document.getElementById(`${side}-input`),
    backdrop: document.getElementById(`${side}-backdrop`),
    gutter: document.getElementById(`${side}-gutter`),
    linesLabel: document.getElementById(`${side}-lines`),
    status: document.getElementById(`${side}-status`),
    editorContainer: document.getElementById(`${side}-editor-container`),
    diffView: document.getElementById(`${side}-diff-view`),
    indentSelect: document.getElementById(`${side}-indent`),
    findBar: document.getElementById(`${side}-find-bar`),
    findInput: document.getElementById(`${side}-find-input`),
    replaceInput: document.getElementById(`${side}-replace-input`),
    replaceRow: document.getElementById(`${side}-replace-row`),
    findCount: document.getElementById(`${side}-find-count`),
    caseBtn: document.getElementById(`${side}-case-btn`),
    toggleFindBtn: document.querySelector(`[data-target="${side}"][data-action="toggle-find"]`),
    findOpen: false,
    caseSensitive: false,
    matches: [], // Array of { start, end }
    currentMatchIndex: -1,
  });

  const state = {
    mode: "edit", // "edit" | "diff"
    panes: {
      left: createPaneState("left"),
      right: createPaneState("right"),
    },
    toggleBtn: document.getElementById("toggle-mode-btn"),
    copyL2RBtn: document.getElementById("copy-left-to-right"),
    copyR2LBtn: document.getElementById("copy-right-to-left"),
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

  // Highlight valid/partial JSON tokens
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

  // Render syntax highlighting + search match highlights + wavy error underline
  function renderHighlightedCode(text, errorIndex, pane) {
    if (!text) return "";

    // Build boundary points so syntax highlighting, search matches, and error underlines compose cleanly
    const boundaries = new Set([0, text.length]);

    const hasMatches = pane.findOpen && pane.matches.length > 0;
    if (hasMatches) {
      pane.matches.forEach((m) => {
        boundaries.add(m.start);
        boundaries.add(m.end);
      });
    }

    let errIdx = null;
    if (errorIndex !== null) {
      errIdx = Math.max(0, Math.min(errorIndex, text.length));
      boundaries.add(errIdx);
      if (errIdx < text.length) boundaries.add(errIdx + 1);
    }

    // Fast path when no search highlights or errors exist
    if (boundaries.size === 2) {
      return highlightTokens(text) + (text.endsWith("\n") ? " " : "");
    }

    const sortedPoints = Array.from(boundaries).sort((a, b) => a - b);
    let html = "";

    for (let i = 0; i < sortedPoints.length - 1; i++) {
      const start = sortedPoints[i];
      const end = sortedPoints[i + 1];
      const slice = text.slice(start, end);

      let segmentHtml = highlightTokens(slice);

      if (hasMatches) {
        const matchIdx = pane.matches.findIndex((m) => start >= m.start && end <= m.end);
        if (matchIdx !== -1) {
          const matchCls =
            matchIdx === pane.currentMatchIndex ? "find-match-current" : "find-match";
          segmentHtml = `<span class="${matchCls}">${segmentHtml}</span>`;
        }
      }

      if (errIdx !== null && start === errIdx) {
        segmentHtml = `<span class="json-error-underline">${segmentHtml}</span>`;
      }

      html += segmentHtml;
    }

    // Handle syntax error at exact end-of-file
    if (errIdx === text.length) {
      html += `<span class="json-error-underline"> </span>`;
    }

    return html + (text.endsWith("\n") ? " " : "");
  }

  // Compute all search matches in a pane
  function updateMatches(side, preserveIndex = false) {
    const pane = state.panes[side];
    const query = pane.findInput.value;
    const text = pane.input.value;

    pane.matches = [];

    if (!pane.findOpen || !query) {
      pane.currentMatchIndex = -1;
      pane.findCount.textContent = "0 / 0";
      return;
    }

    const haystack = pane.caseSensitive ? text : text.toLowerCase();
    const needle = pane.caseSensitive ? query : query.toLowerCase();

    let pos = 0;
    while (pos <= haystack.length - needle.length) {
      const idx = haystack.indexOf(needle, pos);
      if (idx === -1) break;
      pane.matches.push({ start: idx, end: idx + needle.length });
      pos = idx + Math.max(1, needle.length);
    }

    if (pane.matches.length === 0) {
      pane.currentMatchIndex = -1;
      pane.findCount.textContent = "0 / 0";
    } else {
      if (!preserveIndex || pane.currentMatchIndex < 0) {
        pane.currentMatchIndex = 0;
      } else if (pane.currentMatchIndex >= pane.matches.length) {
        pane.currentMatchIndex = pane.matches.length - 1;
      }
      pane.findCount.textContent = `${pane.currentMatchIndex + 1} / ${pane.matches.length}`;
    }
  }

  function scrollToCurrentMatch(side) {
    const pane = state.panes[side];
    if (pane.currentMatchIndex < 0 || !pane.matches[pane.currentMatchIndex]) return;

    const match = pane.matches[pane.currentMatchIndex];
    const textBefore = pane.input.value.slice(0, match.start);
    const linesBefore = textBefore.split("\n");
    const lineIndex = linesBefore.length - 1;
    const colIndex = linesBefore[linesBefore.length - 1].length;

    if (state.mode === "edit") {
      const lineHeight = 21;
      const targetTop = Math.max(0, lineIndex * lineHeight - pane.input.clientHeight / 2 + lineHeight);
      pane.input.scrollTop = targetTop;

      const approxCharWidth = 8.1;
      const targetLeft = Math.max(0, colIndex * approxCharWidth - pane.input.clientWidth / 2);
      pane.input.scrollLeft = targetLeft;
      syncScroll(side);
    } else {
      const targetLineNum = String(lineIndex + 1);
      const rows = pane.diffView.querySelectorAll(".diff-row");
      for (const row of rows) {
        const numEl = row.querySelector(".diff-line-num");
        if (numEl && numEl.textContent.trim() === targetLineNum) {
          row.scrollIntoView({ block: "center", behavior: "smooth" });
          break;
        }
      }
    }
  }

  function validateAndRenderPane(side, preserveFindIndex = true) {
    const pane = state.panes[side];
    const text = pane.input.value;

    updateMatches(side, preserveFindIndex);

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
      pane.backdrop.innerHTML = renderHighlightedCode(text, null, pane);
      return { valid: true, empty: false };
    } catch (err) {
      const errIdx = getJsonErrorIndex(text, err.message);
      pane.status.textContent = err.message;
      pane.status.className = "status-bar invalid";
      pane.backdrop.innerHTML = renderHighlightedCode(text, errIdx, pane);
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

  // Find & Replace Actions
  function openFindBar(side) {
    const pane = state.panes[side];
    pane.findOpen = true;
    pane.findBar.classList.remove("hidden");
    pane.toggleFindBtn.classList.add("active");
    pane.replaceRow.classList.toggle("hidden", state.mode === "diff");

    // Pre-fill find input if user has text selected in editor
    const selStart = pane.input.selectionStart;
    const selEnd = pane.input.selectionEnd;
    if (state.mode === "edit" && selEnd > selStart) {
      const selected = pane.input.value.slice(selStart, selEnd);
      if (!selected.includes("\n")) {
        pane.findInput.value = selected;
      }
    }

    validateAndRenderPane(side, false);
    if (state.mode === "diff") renderDiff();
    pane.findInput.focus();
    pane.findInput.select();
  }

  function closeFindBar(side) {
    const pane = state.panes[side];
    pane.findOpen = false;
    pane.findBar.classList.add("hidden");
    pane.toggleFindBtn.classList.remove("active");
    validateAndRenderPane(side);
    if (state.mode === "diff") renderDiff();
  }

  function stepMatch(side, delta) {
    const pane = state.panes[side];
    if (pane.matches.length === 0) return;

    pane.currentMatchIndex =
      (pane.currentMatchIndex + delta + pane.matches.length) % pane.matches.length;
    validateAndRenderPane(side, true);
    if (state.mode === "diff") renderDiff();
    scrollToCurrentMatch(side);
  }

  function replaceCurrentMatch(side) {
    if (state.mode === "diff") return;
    const pane = state.panes[side];
    if (pane.matches.length === 0 || pane.currentMatchIndex < 0) return;

    const match = pane.matches[pane.currentMatchIndex];
    const replacement = pane.replaceInput.value;
    const text = pane.input.value;

    pane.input.value = text.slice(0, match.start) + replacement + text.slice(match.end);
    validateAndRenderPane(side, true);
    scrollToCurrentMatch(side);
  }

  function replaceAllMatches(side) {
    if (state.mode === "diff") return;
    const pane = state.panes[side];
    if (pane.matches.length === 0) return;

    const replacement = pane.replaceInput.value;
    const text = pane.input.value;

    let result = "";
    let lastEnd = 0;
    for (const m of pane.matches) {
      result += text.slice(lastEnd, m.start) + replacement;
      lastEnd = m.end;
    }
    result += text.slice(lastEnd);

    pane.input.value = result;
    validateAndRenderPane(side, false);
  }

  async function pasteFromClipboard(side) {
    const pane = state.panes[side];
    try {
      const clipText = await navigator.clipboard.readText();
      pane.input.value = clipText;
      validateAndRenderPane(side, false);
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

  function copyBetweenPanes(fromSide, toSide) {
    state.panes[toSide].input.value = state.panes[fromSide].input.value;
    validateAndRenderPane(toSide, false);
    if (state.mode === "diff") {
      renderDiff();
    }
  }

  async function handleToolbarAction(side, action) {
    const pane = state.panes[side];

    if (action === "toggle-find") {
      if (pane.findOpen) closeFindBar(side);
      else openFindBar(side);
      return;
    }
    if (action === "close-find") {
      closeFindBar(side);
      return;
    }
    if (action === "find-next") {
      stepMatch(side, 1);
      return;
    }
    if (action === "find-prev") {
      stepMatch(side, -1);
      return;
    }
    if (action === "replace-one") {
      replaceCurrentMatch(side);
      return;
    }
    if (action === "replace-all") {
      replaceAllMatches(side);
      return;
    }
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
      validateAndRenderPane(side, false);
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

      validateAndRenderPane(side, false);
      if (state.mode === "diff") renderDiff();
    } catch (_) {
      validateAndRenderPane(side, true);
    }
  }

  // LCS Line-by-Line Diff Algorithm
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

  function highlightDiffLine(lineText, lineIndex, lineStarts, pane) {
    if (!lineText) return "&nbsp;";

    const hasMatches = pane.findOpen && pane.matches.length > 0;
    if (!hasMatches) {
      return highlightTokens(lineText);
    }

    const lineStart = lineStarts[lineIndex];
    const lineEnd = lineStart + lineText.length;

    const lineMatches = [];
    pane.matches.forEach((m, idx) => {
      if (m.end > lineStart && m.start < lineEnd) {
        lineMatches.push({
          start: Math.max(0, m.start - lineStart),
          end: Math.min(lineText.length, m.end - lineStart),
          isCurrent: idx === pane.currentMatchIndex,
        });
      }
    });

    if (lineMatches.length === 0) {
      return highlightTokens(lineText);
    }

    let html = "";
    let cursor = 0;
    for (const lm of lineMatches) {
      if (lm.start > cursor) {
        html += highlightTokens(lineText.slice(cursor, lm.start));
      }
      const cls = lm.isCurrent ? "find-match-current" : "find-match";
      html += `<span class="${cls}">${highlightTokens(lineText.slice(lm.start, lm.end))}</span>`;
      cursor = lm.end;
    }
    if (cursor < lineText.length) {
      html += highlightTokens(lineText.slice(cursor));
    }
    return html;
  }

  function buildDiffHtml(rows, lines, pane) {
    const lineStarts = [];
    let offset = 0;
    for (const line of lines) {
      lineStarts.push(offset);
      offset += line.length + 1;
    }

    return rows
      .map((row) => {
        const codeHtml =
          row.type === "empty"
            ? "&nbsp;"
            : highlightDiffLine(row.text, row.num - 1, lineStarts, pane);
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

    state.panes.left.diffView.innerHTML = buildDiffHtml(leftRows, leftLines, state.panes.left);
    state.panes.right.diffView.innerHTML = buildDiffHtml(rightRows, rightLines, state.panes.right);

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
      pane.replaceRow.classList.toggle("hidden", isDiff);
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
      validateAndRenderPane("left", true);
      validateAndRenderPane("right", true);
    }
  }

  // Event Listeners
  ["left", "right"].forEach((side) => {
    const pane = state.panes[side];

    pane.input.addEventListener("input", () => validateAndRenderPane(side, true));
    pane.input.addEventListener("scroll", () => syncScroll(side));

    pane.indentSelect.addEventListener("change", () => {
      applyTabSize(side);
      if (pane.input.value.trim()) {
        handleToolbarAction(side, "format");
      }
    });

    // Keyboard shortcuts inside editor (Tab indentation, Ctrl/Cmd+F Find)
    pane.input.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        openFindBar(side);
        return;
      }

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
        validateAndRenderPane(side, true);
      }
    });

    // Find bar input & keyboard controls
    pane.findInput.addEventListener("input", () => {
      validateAndRenderPane(side, false);
      if (state.mode === "diff") renderDiff();
      scrollToCurrentMatch(side);
    });

    pane.findInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        stepMatch(side, e.shiftKey ? -1 : 1);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeFindBar(side);
        pane.input.focus();
      }
    });

    pane.replaceInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        replaceCurrentMatch(side);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeFindBar(side);
        pane.input.focus();
      }
    });

    pane.caseBtn.addEventListener("click", () => {
      pane.caseSensitive = !pane.caseSensitive;
      pane.caseBtn.classList.toggle("active", pane.caseSensitive);
      validateAndRenderPane(side, false);
      if (state.mode === "diff") renderDiff();
      scrollToCurrentMatch(side);
    });

    // Synchronized scrolling in Diff view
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
  state.copyL2RBtn.addEventListener("click", () => copyBetweenPanes("left", "right"));
  state.copyR2LBtn.addEventListener("click", () => copyBetweenPanes("right", "left"));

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
  validateAndRenderPane("left", false);
  validateAndRenderPane("right", false);
})();