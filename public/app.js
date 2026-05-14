const state = {
  rfps: [],
  selectedRfpId: null,
  detail: null,
  selectedSubmissionId: null,
  compareIds: [],
  reviewerName: localStorage.getItem("rfpReviewerName") || "",
  activeView: "home"
};

const els = {
  navButtons: document.querySelectorAll(".nav-button"),
  homeView: document.getElementById("home-view"),
  workspace: document.getElementById("rfp-workspace"),
  rfpList: document.getElementById("rfp-list"),
  detailPanel: document.getElementById("detail-panel"),
  compareView: document.getElementById("compare-view"),
  compareGrid: document.getElementById("compare-grid"),
  publishView: document.getElementById("publish-view"),
  publishForm: document.getElementById("publish-form"),
  publishOutput: document.getElementById("publish-output"),
  refreshButton: document.getElementById("refresh-button"),
  syncScroll: document.getElementById("sync-scroll"),
  commentTemplate: document.getElementById("comment-form-template")
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatDate(value) {
  if (!value) return "No deadline";
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function toast(message) {
  const existing = document.querySelector(".toast");
  if (existing) existing.remove();
  const node = document.createElement("div");
  node.className = "toast";
  node.textContent = message;
  document.body.append(node);
  setTimeout(() => node.remove(), 4200);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "content-type": "application/json", ...(options.headers || {}) },
    ...options
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }
  if (response.status === 204) return null;
  return response.json();
}

function setView(view) {
  state.activeView = view;
  els.navButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.view === view);
  });
  els.homeView.classList.toggle("is-hidden", view !== "home");
  els.workspace.classList.toggle("is-hidden", view !== "home");
  els.compareView.classList.toggle("is-hidden", view !== "compare");
  els.publishView.classList.toggle("is-hidden", view !== "publish");
  if (view === "compare") renderCompare();
}

function tags(tags) {
  if (!Array.isArray(tags) || !tags.length) return "";
  return tags.map((tag) => `<span class="tag-pill">${escapeHtml(tag)}</span>`).join("");
}

async function loadRfps() {
  els.rfpList.innerHTML = `<div class="empty-state"><p>Loading RFPs...</p></div>`;
  state.rfps = await api("/api/rfps");
  if (!state.selectedRfpId && state.rfps.length) {
    state.selectedRfpId = state.rfps[0].id;
  }
  renderRfpList();
  if (state.selectedRfpId) await loadRfpDetail(state.selectedRfpId);
}

function renderRfpList() {
  if (!state.rfps.length) {
    els.rfpList.innerHTML = `<div class="empty-state"><p>No RFPs yet.</p></div>`;
    return;
  }

  els.rfpList.innerHTML = state.rfps
    .map((rfp) => `
      <button class="rfp-item ${state.selectedRfpId === rfp.id ? "is-selected" : ""}" data-rfp-id="${rfp.id}">
        <strong>${escapeHtml(rfp.title)}</strong>
        <div class="meta-line">
          <span class="status-pill ${escapeHtml(rfp.status)}">${escapeHtml(rfp.status)}</span>
          <span>${formatDate(rfp.due_date)}</span>
          <span>${rfp.submission_count} submissions</span>
          <span>${rfp.comment_count} comments</span>
        </div>
      </button>
    `)
    .join("");

  els.rfpList.querySelectorAll("[data-rfp-id]").forEach((button) => {
    button.addEventListener("click", async () => {
      state.selectedRfpId = Number(button.dataset.rfpId);
      state.selectedSubmissionId = null;
      state.compareIds = [];
      renderRfpList();
      await loadRfpDetail(state.selectedRfpId);
    });
  });
}

async function loadRfpDetail(id) {
  state.detail = await api(`/api/rfps/${id}`);
  renderRfpDetail();
}

function renderRfpDetail() {
  const { proposal, submissions, dispatches } = state.detail;
  const selectedSubmission = submissions.find((item) => item.id === state.selectedSubmissionId);
  const openDispatches = dispatches?.length
    ? dispatches
        .map((dispatch) => `${escapeHtml(dispatch.agent_key)}: ${escapeHtml(dispatch.status)}`)
        .join(" / ")
    : "No dispatches recorded";

  els.detailPanel.innerHTML = `
    <div class="detail-heading">
      <div>
        <h2>${escapeHtml(proposal.title)}</h2>
        <div class="meta-line">
          <span class="status-pill ${escapeHtml(proposal.status)}">${escapeHtml(proposal.status)}</span>
          <span>Due ${formatDate(proposal.due_date)}</span>
          <span>${escapeHtml(openDispatches)}</span>
        </div>
      </div>
      <button class="small-button" id="rfp-comment-button">Comment on RFP</button>
    </div>
    <div class="detail-body">
      <p class="rfp-description">${escapeHtml(proposal.description || "")}</p>
      <div class="meta-line">${tags(proposal.tags)}</div>
      <div id="rfp-comment-slot"></div>
      <div class="rendered-rfp">
        <iframe title="Rendered RFP" sandbox="allow-scripts" srcdoc="${escapeHtml(proposal.html_content)}"></iframe>
      </div>
      <div class="section-title-row">
        <h3>Submissions</h3>
        <button class="primary-button" id="compare-selected-button" ${state.compareIds.length === 2 ? "" : "disabled"}>
          Compare Selected
        </button>
      </div>
      <div class="submission-grid">
        ${submissions.map(renderSubmissionCard).join("") || `<div class="empty-state"><p>No submissions yet.</p></div>`}
      </div>
      <div id="reader-slot">
        ${selectedSubmission ? renderSubmissionReader(selectedSubmission) : ""}
      </div>
    </div>
  `;

  els.detailPanel.querySelectorAll("[data-select-submission]").forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedSubmissionId = Number(button.dataset.selectSubmission);
      renderRfpDetail();
      document.getElementById("reader-slot")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  els.detailPanel.querySelectorAll("[data-compare-submission]").forEach((input) => {
    input.addEventListener("change", () => {
      const id = Number(input.dataset.compareSubmission);
      if (input.checked) {
        state.compareIds = [...state.compareIds.filter((value) => value !== id), id].slice(-2);
      } else {
        state.compareIds = state.compareIds.filter((value) => value !== id);
      }
      renderRfpDetail();
    });
  });

  const compareButton = document.getElementById("compare-selected-button");
  if (compareButton) {
    compareButton.addEventListener("click", () => setView("compare"));
  }

  const rfpCommentButton = document.getElementById("rfp-comment-button");
  if (rfpCommentButton) {
    rfpCommentButton.addEventListener("click", () => {
      const slot = document.getElementById("rfp-comment-slot");
      openCommentForm(slot, {
        proposalId: proposal.id,
        anchorType: "overall",
        anchorRef: "rfp"
      });
    });
  }

  bindLineCommentButtons();
}

function renderSubmissionCard(submission) {
  const checked = state.compareIds.includes(submission.id) ? "checked" : "";
  return `
    <article class="submission-card">
      <div class="meta-line">
        <span class="status-pill">${escapeHtml(submission.submitter_name)}</span>
        <span>${escapeHtml(submission.status)}</span>
        <span>${submission.comment_count} comments</span>
      </div>
      <h4>${escapeHtml(submission.title)}</h4>
      <p>${escapeHtml(submission.abstract || "No abstract supplied.")}</p>
      <div class="meta-line">${tags(submission.tags)}</div>
      <div class="card-actions">
        <button class="small-button" data-select-submission="${submission.id}">Open Review</button>
        <label class="toggle">
          <input type="checkbox" data-compare-submission="${submission.id}" ${checked} />
          <span>Compare</span>
        </label>
      </div>
    </article>
  `;
}

function stripHtmlToLines(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, noscript, svg").forEach((node) => node.remove());
  const selectors = "h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,figcaption,td,th";
  const lines = [];
  doc.body.querySelectorAll(selectors).forEach((node) => {
    const text = node.textContent.replace(/\s+/g, " ").trim();
    if (text) lines.push(text);
  });
  if (!lines.length) {
    const fallback = doc.body.textContent.replace(/\n{3,}/g, "\n\n").trim();
    return fallback ? fallback.split("\n").map((line) => line.trim()).filter(Boolean) : [];
  }
  return lines;
}

function commentsFor(submissionId, lineNumber) {
  return (state.detail?.comments || []).filter(
    (comment) => comment.submission_id === submissionId && comment.line_start === lineNumber
  );
}

function renderSubmissionReader(submission) {
  const lines = stripHtmlToLines(submission.html_content);
  return `
    <section class="reader">
      <div class="rendered-rfp">
        <iframe class="submission-frame" title="${escapeHtml(submission.title)}" sandbox="allow-scripts" srcdoc="${escapeHtml(submission.html_content)}"></iframe>
      </div>
      <aside class="review-panel">
        <h3>Review Transcript</h3>
        <div class="line-list">
          ${lines.map((line, index) => renderLineRow(submission, line, index + 1)).join("")}
        </div>
      </aside>
    </section>
  `;
}

function renderLineRow(submission, line, lineNumber) {
  const comments = commentsFor(submission.id, lineNumber);
  return `
    <div class="line-row" data-line-row="${submission.id}:${lineNumber}">
      <span class="line-number">${lineNumber}</span>
      <span class="line-text">${escapeHtml(line)}</span>
      <button class="line-comment-button ${comments.length ? "has-comments" : ""}"
        title="Comment on line ${lineNumber}"
        data-comment-submission="${submission.id}"
        data-comment-line="${lineNumber}">${comments.length || "+"}</button>
      ${comments.length ? `<div class="comment-thread">${comments.map(renderComment).join("")}</div>` : ""}
    </div>
  `;
}

function renderComment(comment) {
  return `
    <div class="comment">
      <strong>${escapeHtml(comment.author_name)} - ${new Date(comment.created_at).toLocaleString()}</strong>
      <p>${escapeHtml(comment.body)}</p>
    </div>
  `;
}

function bindLineCommentButtons(root = document) {
  root.querySelectorAll("[data-comment-submission]").forEach((button) => {
    button.addEventListener("click", () => {
      const submissionId = Number(button.dataset.commentSubmission);
      const lineStart = Number(button.dataset.commentLine);
      const row = button.closest(".line-row");
      openCommentForm(row, {
        proposalId: state.detail.proposal.id,
        submissionId,
        anchorType: "line",
        anchorRef: `line-${lineStart}`,
        lineStart,
        lineEnd: lineStart
      });
    });
  });
}

function openCommentForm(container, payload) {
  if (!container) return;
  container.querySelector(".comment-form")?.remove();
  const form = els.commentTemplate.content.firstElementChild.cloneNode(true);
  form.authorName.value = state.reviewerName;
  form.querySelector("[data-cancel-comment]").addEventListener("click", () => form.remove());
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const body = {
      ...payload,
      authorName: String(formData.get("authorName") || "").trim(),
      body: String(formData.get("body") || "").trim(),
      website: String(formData.get("website") || "").trim()
    };
    state.reviewerName = body.authorName;
    localStorage.setItem("rfpReviewerName", body.authorName);
    await api("/api/comments", {
      method: "POST",
      body: JSON.stringify(body)
    });
    toast("Comment added");
    await loadRfpDetail(state.detail.proposal.id);
    if (state.activeView === "compare") renderCompare();
  });
  container.append(form);
}

function renderCompare() {
  const submissions = state.detail?.submissions || [];
  if (state.compareIds.length !== 2) {
    els.compareGrid.innerHTML = `
      <div class="empty-state">
        <div>
          <h2>No pair selected</h2>
          <p>Choose two submissions from an RFP, then return here.</p>
        </div>
      </div>
    `;
    return;
  }

  const selected = state.compareIds.map((id) => submissions.find((submission) => submission.id === id));
  if (selected.some((item) => !item)) {
    els.compareGrid.innerHTML = `<div class="empty-state"><p>Selected submissions are not available.</p></div>`;
    return;
  }

  els.compareGrid.innerHTML = selected.map(renderComparePane).join("");
  bindLineCommentButtons(els.compareGrid);
  bindSyncScroll();
}

function renderComparePane(submission) {
  const lines = stripHtmlToLines(submission.html_content);
  return `
    <section class="compare-pane">
      <header class="compare-pane-header">
        <div class="meta-line">
          <span class="status-pill">${escapeHtml(submission.submitter_name)}</span>
          <span>${escapeHtml(submission.status)}</span>
        </div>
        <h3>${escapeHtml(submission.title)}</h3>
        <p>${escapeHtml(submission.abstract || "")}</p>
      </header>
      <div class="compare-scroll">
        <div class="line-list">
          ${lines.map((line, index) => renderLineRow(submission, line, index + 1)).join("")}
        </div>
      </div>
    </section>
  `;
}

function bindSyncScroll() {
  const panes = [...els.compareGrid.querySelectorAll(".compare-scroll")];
  if (panes.length !== 2) return;
  panes.forEach((pane, index) => {
    pane.addEventListener("scroll", () => {
      if (!els.syncScroll.checked || pane.dataset.syncing === "true") return;
      const other = panes[index === 0 ? 1 : 0];
      const ratio = pane.scrollTop / Math.max(1, pane.scrollHeight - pane.clientHeight);
      other.dataset.syncing = "true";
      other.scrollTop = ratio * (other.scrollHeight - other.clientHeight);
      requestAnimationFrame(() => {
        other.dataset.syncing = "false";
      });
    });
  });
}

els.navButtons.forEach((button) => {
  button.addEventListener("click", () => setView(button.dataset.view));
});

els.refreshButton.addEventListener("click", () => {
  loadRfps().catch((error) => toast(error.message));
});

els.publishForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(els.publishForm);
  const dueDateRaw = String(formData.get("dueDate") || "");
  const dueDate = dueDateRaw ? new Date(dueDateRaw).toISOString() : null;
  const adminKey = String(formData.get("adminKey") || "").trim();
  const headers = adminKey ? { "x-rfp-admin-key": adminKey } : {};

  try {
    const proposal = await api("/api/rfps", {
      method: "POST",
      headers,
      body: JSON.stringify({
        title: formData.get("title"),
        description: formData.get("description"),
        dueDate,
        tags: formData.get("tags"),
        htmlContent: formData.get("htmlContent"),
        isPublic: true,
        status: "open",
        openForProposals: true
      })
    });

    let dispatchText = "";
    if (formData.get("dispatch")) {
      const dispatch = await api(`/api/rfps/${proposal.id}/dispatch`, {
        method: "POST",
        headers,
        body: JSON.stringify({ dueAt: dueDate, agents: ["claude", "gpt", "gemini"] })
      });
      dispatchText = ` Dispatched ${dispatch.count} agent assignments.`;
    }

    els.publishOutput.textContent = `Published RFP ${proposal.id}.${dispatchText}`;
    state.selectedRfpId = proposal.id;
    await loadRfps();
    setView("home");
  } catch (error) {
    els.publishOutput.textContent = error.message;
  }
});

loadRfps().catch((error) => {
  els.rfpList.innerHTML = `<div class="empty-state"><p>${escapeHtml(error.message)}</p></div>`;
});
