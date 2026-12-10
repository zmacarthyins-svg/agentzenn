(function () {
  const GITHUB_REPO_ISSUES = "https://github.com/zmacarthyins-svg/agentzenn/issues/new";
  const recentErrors = [];

  function logError(label, detail) {
    recentErrors.push({
      time: new Date().toISOString(),
      page: window.location.pathname,
      label,
      detail: String(detail || "")
    });
    if (recentErrors.length > 10) recentErrors.shift();
  }

  window.addEventListener("error", (event) => {
    logError("RuntimeError", `${event.message} (${event.filename}:${event.lineno})`);
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason && event.reason.message ? event.reason.message : event.reason;
    logError("UnhandledPromise", reason);
  });

  const style = document.createElement("style");
  style.textContent = `
    #az-chat-btn {
      position: fixed;
      bottom: 22px;
      right: 22px;
      z-index: 9999;
      background: #111827;
      color: #ffffff;
      border: 1.5px solid #d4af37;
      border-radius: 999px;
      padding: 12px 20px;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 14px;
      font-weight: 600;
      cursor: grab;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
      transition: transform 0.15s ease, background 0.15s ease;
      touch-action: none;
      user-select: none;
    }
    #az-chat-btn:hover {
      background: #1f2937;
      transform: translateY(-1px);
    }
    #az-chat-btn.az-dragging {
      cursor: grabbing;
      transform: none;
    }
    #az-chat-box {
      display: none;
      position: fixed;
      bottom: 78px;
      right: 22px;
      z-index: 9999;
      width: 360px;
      max-width: calc(100vw - 32px);
      height: 480px;
      max-height: calc(100vh - 16px);
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 14px;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.25);
      flex-direction: column;
      overflow: hidden;
      font-family: system-ui, -apple-system, sans-serif;
    }
    #az-chat-header {
      background: #111827;
      color: #ffffff;
      padding: 12px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      border-bottom: 2px solid #d4af37;
    }
    #az-chat-title {
      font-weight: 700;
      font-size: 14.5px;
      white-space: nowrap;
    }
    #az-header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    #az-report-btn {
      background: rgba(212, 175, 55, 0.16);
      color: #f3d26b;
      border: 1px solid rgba(212, 175, 55, 0.55);
      border-radius: 6px;
      padding: 4px 8px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
    }
    #az-report-btn:hover {
      background: rgba(212, 175, 55, 0.28);
    }
    #az-chat-close {
      background: none;
      border: none;
      color: #9ca3af;
      font-size: 20px;
      cursor: pointer;
      line-height: 1;
      padding: 0 2px;
    }
    #az-chat-close:hover { color: #ffffff; }
    #az-chat-messages {
      flex: 1;
      padding: 14px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 10px;
      background: #f9fafb;
    }
    .az-msg {
      max-width: 84%;
      padding: 10px 13px;
      border-radius: 12px;
      font-size: 13.5px;
      line-height: 1.45;
      word-wrap: break-word;
    }
    .az-msg.bot {
      align-self: flex-start;
      background: #ffffff;
      color: #111827;
      border: 1px solid #e5e7eb;
    }
    .az-msg.user {
      align-self: flex-end;
      background: #111827;
      color: #ffffff;
    }
    #az-chat-form {
      display: flex;
      border-top: 1px solid #e5e7eb;
      background: #ffffff;
      padding: 8px;
      gap: 6px;
    }
    #az-chat-input {
      flex: 1;
      border: 1px solid #d1d5db;
      border-radius: 8px;
      padding: 9px 11px;
      font-size: 13.5px;
      outline: none;
    }
    #az-chat-input:focus { border-color: #111827; }
    #az-chat-send {
      background: #111827;
      color: #ffffff;
      border: 1px solid #d4af37;
      border-radius: 8px;
      padding: 0 14px;
      font-weight: 600;
      font-size: 13.5px;
      cursor: pointer;
    }
    #az-chat-send:disabled { opacity: 0.5; cursor: not-allowed; }
  `;
  document.head.appendChild(style);

  const btn = document.createElement("button");
  btn.id = "az-chat-btn";
  btn.type = "button";
  btn.textContent = "Ask Agent Zenn";
  btn.title = "Drag to move, click to open";

  const box = document.createElement("div");
  box.id = "az-chat-box";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Agent Zenn Assistant");
  box.innerHTML = `
    <div id="az-chat-header">
      <span id="az-chat-title">Agent Zenn Assistant</span>
      <div id="az-header-actions">
        <button id="az-report-btn" type="button" title="Open pre-filled GitHub Issue for this page">Report Page</button>
        <button id="az-chat-close" type="button" aria-label="Close chat">&times;</button>
      </div>
    </div>
    <div id="az-chat-messages">
      <div class="az-msg bot">Hi! Ask me about Auto, Home, Life, IULs, or Annuities—or click <strong>Report Page</strong> if something on this screen acts up.</div>
    </div>
    <form id="az-chat-form">
      <input id="az-chat-input" type="text" placeholder="Type your question..." autocomplete="off" required />
      <button id="az-chat-send" type="submit">Send</button>
    </form>
  `;

  document.body.appendChild(btn);
  document.body.appendChild(box);

  const closeBtn = document.getElementById("az-chat-close");
  const reportBtn = document.getElementById("az-report-btn");
  const form = document.getElementById("az-chat-form");
  const input = document.getElementById("az-chat-input");
  const sendBtn = document.getElementById("az-chat-send");
  const messages = document.getElementById("az-chat-messages");
  const positionStorageKey = "az_chat_bubble_position";
  let dragState = null;
  let didDrag = false;

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), Math.max(min, max));
  }

  function getBubblePosition() {
    const rect = btn.getBoundingClientRect();
    return { left: rect.left, top: rect.top };
  }

  function setBubblePosition(left, top) {
    const rect = btn.getBoundingClientRect();
    const maxLeft = window.innerWidth - rect.width;
    const maxTop = window.innerHeight - rect.height;

    btn.style.left = `${clamp(left, 0, maxLeft)}px`;
    btn.style.top = `${clamp(top, 0, maxTop)}px`;
    btn.style.right = "auto";
    btn.style.bottom = "auto";
  }

  function positionChatBox() {
    if (box.style.display !== "flex") return;

    const bubbleRect = btn.getBoundingClientRect();
    const boxWidth = box.offsetWidth;
    const boxHeight = box.offsetHeight;
    const gap = 12;
    const left = bubbleRect.right + gap + boxWidth <= window.innerWidth
      ? bubbleRect.right + gap
      : clamp(bubbleRect.left - boxWidth - gap, 8, window.innerWidth - boxWidth - 8);
    const top = clamp(
      bubbleRect.bottom - boxHeight,
      8,
      window.innerHeight - boxHeight - 8
    );

    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
    box.style.right = "auto";
    box.style.bottom = "auto";
  }

  function restoreBubblePosition() {
    try {
      const saved = JSON.parse(localStorage.getItem(positionStorageKey));
      if (
        saved &&
        Number.isFinite(saved.left) &&
        Number.isFinite(saved.top)
      ) {
        setBubblePosition(saved.left, saved.top);
      }
    } catch {
      localStorage.removeItem(positionStorageKey);
    }
  }

  function saveBubblePosition() {
    const position = getBubblePosition();
    localStorage.setItem(positionStorageKey, JSON.stringify(position));
  }

  restoreBubblePosition();

  function startBubbleDrag(event) {
    if (event.button !== 0) return;

    const position = getBubblePosition();
    dragState = {
      pointerId: event.pointerId,
      offsetX: event.clientX - position.left,
      offsetY: event.clientY - position.top
    };
    didDrag = false;
    event.preventDefault();
    btn.setPointerCapture(event.pointerId);
  }

  function moveBubble(event) {
    if (!dragState || dragState.pointerId !== event.pointerId) return;

    event.preventDefault();
    const position = getBubblePosition();
    const nextLeft = event.clientX - dragState.offsetX;
    const nextTop = event.clientY - dragState.offsetY;
    if (Math.abs(nextLeft - position.left) > 2 || Math.abs(nextTop - position.top) > 2) {
      didDrag = true;
      btn.classList.add("az-dragging");
    }

    setBubblePosition(nextLeft, nextTop);
    positionChatBox();
  }

  function finishBubbleDrag(event) {
    if (!dragState || dragState.pointerId !== event.pointerId) return;

    btn.releasePointerCapture(event.pointerId);
    dragState = null;
    btn.classList.remove("az-dragging");
    saveBubblePosition();
    window.setTimeout(() => {
      didDrag = false;
    }, 0);
  }

  function cancelBubbleDrag() {
    dragState = null;
    didDrag = false;
    btn.classList.remove("az-dragging");
  }

  btn.addEventListener("pointerdown", startBubbleDrag);
  window.addEventListener("pointermove", moveBubble, { passive: false });
  window.addEventListener("pointerup", finishBubbleDrag);
  window.addEventListener("pointercancel", cancelBubbleDrag);

  window.addEventListener("resize", () => {
    const position = getBubblePosition();
    setBubblePosition(position.left, position.top);
    positionChatBox();
  });

  const sessionId =
  localStorage.getItem("az_session_id") ||
  ("az_" + Date.now() + "_" + Math.random().toString(36).slice(2, 9));
localStorage.setItem("az_session_id", sessionId);
  const history = [];

  btn.addEventListener("click", () => {
    if (didDrag) {
      didDrag = false;
      return;
    }

    const isOpen = box.style.display === "flex";
    box.style.display = isOpen ? "none" : "flex";
    if (!isOpen) {
      positionChatBox();
      input.focus();
    }
  });

  closeBtn.addEventListener("click", () => {
    box.style.display = "none";
  });

  reportBtn.addEventListener("click", () => {
    const title = encodeURIComponent(`Page Issue: ${window.location.pathname || "/"}`);
    const errorSummary = recentErrors.length
      ? JSON.stringify(recentErrors, null, 2)
      : "No JS/fetch errors captured automatically on this page.";
    const lastMessages = history
      .slice(-4)
      .map((m) => `- **${m.role}:** ${m.content}`)
      .join("\n") || "None";

    const bodyText = [
      "### Page Details",
      `- **URL:** ${window.location.href}`,
      `- **User Agent:** ${navigator.userAgent}`,
      `- **Timestamp:** ${new Date().toISOString()}`,
      "",
      "### What Happened",
      "Describe what you expected vs. what happened on this page:",
      "",
      "### Recent Chat Context",
      lastMessages,
      "",
      "### Captured Errors",
      "```json",
      errorSummary,
      "```"
    ].join("\n");

    const url = `${GITHUB_REPO_ISSUES}?title=${title}&body=${encodeURIComponent(bodyText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  });

  function appendMessage(text, sender) {
    const div = document.createElement("div");
    div.className = "az-msg " + sender;
    div.textContent = text;
    messages.appendChild(div);
    messages.scrollTop = messages.scrollHeight;
    return div;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;

    appendMessage(text, "user");
    history.push({ role: "user", content: text });
    input.value = "";
    sendBtn.disabled = true;

    const typingBubble = appendMessage("Thinking...", "bot");

    try {
      const token =
        localStorage.getItem("az_token") ||
        localStorage.getItem("token") ||
        localStorage.getItem("agentzenn_token");
      const headers = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = "Bearer " + token;

      const res = await fetch("/api/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({ session_id: sessionId, message: text })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);

      const reply = data.reply || data.message || "No response received.";
      typingBubble.textContent = reply;
      history.push({ role: "assistant", content: reply });
    } catch (err) {
      logError("ChatFetchError", err.message);
      typingBubble.textContent = "Sorry, I hit a connection snag: " + err.message;
    } finally {
      sendBtn.disabled = false;
      input.focus();
    }
  });
})();