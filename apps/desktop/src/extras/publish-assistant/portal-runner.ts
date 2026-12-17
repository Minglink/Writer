import { BrowserWindow } from "electron";
import type {
  PublishMode,
  PublishPlatformAdapter,
  PublishPortalInspectResult,
  PublishPreflightItem,
  PublishRunItemState,
  PublishRunState,
  PublishScheduleConfig
} from "@writer/contracts";
import { validatePortalUrl } from "./builtin-adapters";

interface ActiveRunContext {
  runId: string;
  adapter: PublishPlatformAdapter;
  bookId: string;
  bookTitle: string;
  mode: PublishMode;
  schedule: PublishScheduleConfig;
  items: PublishPreflightItem[];
  itemStates: PublishRunItemState[];
  currentIndex: number;
  status: PublishRunState["status"];
  pauseReason: string | null;
  stopped: boolean;
  onChapterCompleted: (item: PublishPreflightItem, mode: PublishMode) => void;
}

function nowIso(): string {
  return new Date().toISOString();
}

function randomDelayMs(minMs: number, maxMs: number): number {
  const low = Math.max(1000, Math.min(minMs, maxMs));
  const high = Math.max(low, maxMs);
  return Math.floor(low + Math.random() * (high - low + 1));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class PortalPublishRunner {
  private portalWindow: BrowserWindow | null = null;
  private portalPlatformId: string | null = null;
  private activeRun: ActiveRunContext | null = null;
  private runningLoop = false;

  getState(): PublishRunState {
    const portalOpen = Boolean(
      this.portalWindow && !this.portalWindow.isDestroyed()
    );
    const portalUrl = portalOpen
      ? this.portalWindow!.webContents.getURL() || null
      : null;

    if (!this.activeRun) {
      return {
        runId: null,
        platformId: this.portalPlatformId,
        bookId: null,
        mode: "draft",
        status: "idle",
        portalOpen,
        portalUrl,
        currentIndex: 0,
        pauseReason: null,
        items: [],
        updatedAt: nowIso()
      };
    }

    return {
      runId: this.activeRun.runId,
      platformId: this.activeRun.adapter.id,
      bookId: this.activeRun.bookId,
      mode: this.activeRun.mode,
      status: this.activeRun.status,
      portalOpen,
      portalUrl,
      currentIndex: this.activeRun.currentIndex,
      pauseReason: this.activeRun.pauseReason,
      items: this.activeRun.itemStates.map((item) => ({ ...item })),
      updatedAt: nowIso()
    };
  }

  async openPortal(adapter: PublishPlatformAdapter): Promise<PublishRunState> {
    validatePortalUrl(adapter.portalUrl);

    if (
      this.portalWindow &&
      !this.portalWindow.isDestroyed() &&
      this.portalPlatformId === adapter.id
    ) {
      if (this.portalWindow.isMinimized()) {
        this.portalWindow.restore();
      }
      this.portalWindow.show();
      this.portalWindow.focus();
      return this.getState();
    }

    if (this.portalWindow && !this.portalWindow.isDestroyed()) {
      this.portalWindow.close();
      this.portalWindow = null;
    }

    const win = new BrowserWindow({
      width: 1220,
      height: 840,
      show: true,
      title: `Writer 平台发布 · ${adapter.name}`,
      autoHideMenuBar: true,
      webPreferences: {
        partition: `persist:writer-publish-${adapter.id}`,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });

    this.portalWindow = win;
    this.portalPlatformId = adapter.id;

    win.on("closed", () => {
      if (this.portalWindow === win) {
        this.portalWindow = null;
        this.portalPlatformId = null;
        if (this.activeRun && this.activeRun.status === "running") {
          this.activeRun.status = "paused_for_user";
          this.activeRun.pauseReason =
            "平台窗口已关闭，请重新打开窗口后点击继续。";
        }
      }
    });

    await win.loadURL(adapter.portalUrl).catch(() => {
      // Allow user to inspect or retry inside the visible window.
    });
    return this.getState();
  }

  async inspectPortal(
    adapter: PublishPlatformAdapter
  ): Promise<PublishPortalInspectResult> {
    if (!this.portalWindow || this.portalWindow.isDestroyed()) {
      throw new Error("请先打开平台作家后台窗口，再执行页面选择器探测。");
    }
    const selectorsJson = JSON.stringify(adapter.selectors);
    const script = `(() => {
      const sel = ${selectorsJson};
      const count = (q) => {
        if (!q || typeof q !== "string") return 0;
        let total = 0;
        for (const part of q.split(",")) {
          const t = part.trim();
          if (!t || t.includes(":has-text(")) continue;
          try { total += document.querySelectorAll(t).length; } catch {}
        }
        return total;
      };
      const pauseHits = [];
      for (const p of sel.pauseIndicators || []) {
        try {
          const el = document.querySelector(p);
          if (el && el.offsetParent !== null) pauseHits.push(p);
        } catch {}
      }
      const suggestTitle = [];
      for (const el of document.querySelectorAll("input[type='text'], input:not([type])")) {
        if (el.offsetParent === null) continue;
        const ph = el.getAttribute("placeholder") || "";
        const nm = el.getAttribute("name") || "";
        const id = el.getAttribute("id") || "";
        if (id) suggestTitle.push("#" + id);
        else if (nm) suggestTitle.push("input[name='" + nm + "']");
        else if (ph) suggestTitle.push("input[placeholder*='" + ph.slice(0, 12) + "']");
        if (suggestTitle.length >= 6) break;
      }
      const suggestBody = [];
      for (const el of document.querySelectorAll("textarea, [contenteditable='true']")) {
        if (el.offsetParent === null) continue;
        const id = el.getAttribute("id") || "";
        const cls = (el.className || "").toString().trim().split(/\\s+/).filter(Boolean)[0] || "";
        const tag = el.tagName.toLowerCase();
        if (id) suggestBody.push("#" + id);
        else if (el.getAttribute("contenteditable") === "true") {
          suggestBody.push(cls ? "." + cls + "[contenteditable='true']" : "[contenteditable='true']");
        } else if (cls) suggestBody.push(tag + "." + cls);
        else suggestBody.push(tag);
        if (suggestBody.length >= 6) break;
      }
      return {
        url: location.href,
        pageTitle: document.title || "",
        matched: {
          createChapterButton: count(sel.createChapterButton),
          titleInput: count(sel.titleInput),
          bodyEditor: count(sel.bodyEditor),
          saveDraftButton: count(sel.saveDraftButton),
          scheduleToggle: count(sel.scheduleToggle),
          scheduleTimeInput: count(sel.scheduleTimeInput),
          publishButton: count(sel.publishButton),
          confirmModalButton: count(sel.confirmModalButton),
          pauseIndicators: pauseHits
        },
        suggestedTitleSelectors: Array.from(new Set(suggestTitle)).slice(0, 8),
        suggestedBodySelectors: Array.from(new Set(suggestBody)).slice(0, 8)
      };
    })()`;

    return (await this.portalWindow.webContents.executeJavaScript(
      script,
      true
    )) as PublishPortalInspectResult;
  }

  async startRun(input: {
    runId: string;
    adapter: PublishPlatformAdapter;
    bookId: string;
    bookTitle: string;
    items: PublishPreflightItem[];
    schedule: PublishScheduleConfig;
    onChapterCompleted: (item: PublishPreflightItem, mode: PublishMode) => void;
  }): Promise<PublishRunState> {
    if (this.activeRun && this.activeRun.status === "running") {
      throw new Error("当前已有正在执行的发布任务，请先停止或等待完成。");
    }

    await this.openPortal(input.adapter);

    this.activeRun = {
      runId: input.runId,
      adapter: input.adapter,
      bookId: input.bookId,
      bookTitle: input.bookTitle,
      mode: input.schedule.mode,
      schedule: input.schedule,
      items: input.items,
      itemStates: input.items.map((item) => ({
        chapterId: item.chapterId,
        title: item.title,
        wordCount: item.wordCount,
        scheduledAt: item.scheduledAt,
        status: "pending"
      })),
      currentIndex: 0,
      status: "running",
      pauseReason: null,
      stopped: false,
      onChapterCompleted: input.onChapterCompleted
    };

    void this.driveLoop();
    return this.getState();
  }

  resumeRun(): PublishRunState {
    if (!this.activeRun) {
      return this.getState();
    }
    if (this.activeRun.status === "paused_for_user") {
      const current = this.activeRun.itemStates[this.activeRun.currentIndex];
      if (current && current.status === "paused_for_user") {
        current.status = "pending";
        current.message = undefined;
      }
      this.activeRun.status = "running";
      this.activeRun.pauseReason = null;
      void this.driveLoop();
    }
    return this.getState();
  }

  skipCurrent(): PublishRunState {
    if (!this.activeRun) {
      return this.getState();
    }
    const current = this.activeRun.itemStates[this.activeRun.currentIndex];
    if (current && current.status !== "done") {
      current.status = "skipped";
      current.message = "已由作者手动跳过";
    }
    this.activeRun.currentIndex += 1;
    if (this.activeRun.currentIndex >= this.activeRun.items.length) {
      this.activeRun.status = "completed";
      this.activeRun.pauseReason = null;
    } else if (this.activeRun.status === "paused_for_user") {
      this.activeRun.status = "running";
      this.activeRun.pauseReason = null;
      void this.driveLoop();
    }
    return this.getState();
  }

  stopRun(): PublishRunState {
    if (this.activeRun) {
      this.activeRun.stopped = true;
      this.activeRun.status = "stopped";
      this.activeRun.pauseReason = null;
    }
    return this.getState();
  }

  dispose(): void {
    this.stopRun();
    if (this.portalWindow && !this.portalWindow.isDestroyed()) {
      this.portalWindow.destroy();
    }
    this.portalWindow = null;
    this.portalPlatformId = null;
  }

  private pause(reason: string): void {
    if (!this.activeRun) return;
    this.activeRun.status = "paused_for_user";
    this.activeRun.pauseReason = reason;
    const current = this.activeRun.itemStates[this.activeRun.currentIndex];
    if (current && current.status !== "done") {
      current.status = "paused_for_user";
      current.message = reason;
    }
  }

  private async driveLoop(): Promise<void> {
    if (this.runningLoop || !this.activeRun) {
      return;
    }
    this.runningLoop = true;
    try {
      while (
        this.activeRun &&
        !this.activeRun.stopped &&
        this.activeRun.status === "running" &&
        this.activeRun.currentIndex < this.activeRun.items.length
      ) {
        const run = this.activeRun;
        const item = run.items[run.currentIndex]!;
        const stateItem = run.itemStates[run.currentIndex]!;

        if (!this.portalWindow || this.portalWindow.isDestroyed()) {
          this.pause("平台窗口已关闭，请重新打开窗口后点击继续。");
          break;
        }

        stateItem.status = "running";
        stateItem.message = "正在检查页面状态并填充章节...";

        const currentUrl = this.portalWindow.webContents.getURL();
        const isLoginPage = run.adapter.loginUrlHints.some((hint) =>
          currentUrl.toLowerCase().includes(hint.toLowerCase())
        );
        if (isLoginPage) {
          this.pause(
            "检测到平台处于登录页，请在可见窗口完成登录后进入「新建章节」页面，再点击继续。"
          );
          break;
        }

        const fillOutcome = await this.fillChapterInPortal(
          run.adapter,
          item,
          run.mode
        );

        if (fillOutcome.status === "pause") {
          this.pause(fillOutcome.reason);
          break;
        }

        if (fillOutcome.status === "error") {
          stateItem.status = "failed";
          stateItem.message = fillOutcome.reason;
          this.pause(fillOutcome.reason);
          break;
        }

        stateItem.status = "done";
        stateItem.message = fillOutcome.message;
        run.onChapterCompleted(item, run.mode);
        run.currentIndex += 1;

        if (
          !run.stopped &&
          run.status === "running" &&
          run.currentIndex < run.items.length
        ) {
          const waitMs = randomDelayMs(
            run.schedule.minDelayMs,
            run.schedule.maxDelayMs
          );
          await sleep(waitMs);
        }
      }

      if (
        this.activeRun &&
        !this.activeRun.stopped &&
        this.activeRun.status === "running" &&
        this.activeRun.currentIndex >= this.activeRun.items.length
      ) {
        this.activeRun.status = "completed";
        this.activeRun.pauseReason = null;
      }
    } finally {
      this.runningLoop = false;
    }
  }

  private async fillChapterInPortal(
    adapter: PublishPlatformAdapter,
    item: PublishPreflightItem,
    mode: PublishMode
  ): Promise<
    | { status: "ok"; message: string }
    | { status: "pause"; reason: string }
    | { status: "error"; reason: string }
  > {
    if (!this.portalWindow || this.portalWindow.isDestroyed()) {
      return { status: "pause", reason: "平台窗口不可用。" };
    }

    const payload = JSON.stringify({
      selectors: adapter.selectors,
      title: item.title,
      body: item.cleanedBody,
      mode,
      scheduledAt: item.scheduledAt ?? ""
    });

    const script = `(() => {
      const cfg = ${payload};
      const findFirst = (selectorList) => {
        if (!selectorList) return null;
        for (const raw of selectorList.split(",")) {
          const q = raw.trim();
          if (!q || q.includes(":has-text(")) continue;
          try {
            const el = document.querySelector(q);
            if (el) return el;
          } catch {}
        }
        return null;
      };

      for (const p of cfg.selectors.pauseIndicators || []) {
        try {
          const el = document.querySelector(p);
          if (el && el.offsetParent !== null) {
            return {
              status: "pause",
              reason: "检测到验证码、滑块或弹窗提示（" + p + "），请在平台窗口内手动处理后点击继续。"
            };
          }
        } catch {}
      }

      const titleEl = findFirst(cfg.selectors.titleInput);
      const bodyEl = findFirst(cfg.selectors.bodyEditor);
      if (!titleEl || !bodyEl) {
        return {
          status: "pause",
          reason: "未在当前页面找到章节标题或正文输入框。请在平台窗口打开「新建章节」页面（或在规则编辑器探测选择器）后点击继续。"
        };
      }

      const setInputValue = (el, val) => {
        el.focus();
        const proto = el.tagName === "TEXTAREA"
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
        if (setter) setter.call(el, val);
        else el.value = val;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      };

      setInputValue(titleEl, cfg.title);

      if (bodyEl.tagName === "TEXTAREA" || bodyEl.tagName === "INPUT") {
        setInputValue(bodyEl, cfg.body);
      } else {
        bodyEl.focus();
        bodyEl.textContent = cfg.body;
        bodyEl.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
      }

      if (cfg.mode === "scheduled" && cfg.scheduledAt) {
        const toggleEl = findFirst(cfg.selectors.scheduleToggle);
        if (toggleEl && toggleEl.type === "checkbox" && !toggleEl.checked) {
          toggleEl.click();
        }
        const timeEl = findFirst(cfg.selectors.scheduleTimeInput);
        if (timeEl) {
          setInputValue(timeEl, cfg.scheduledAt);
        } else {
          return {
            status: "pause",
            reason: "已填充标题与正文，但未自动定位到定时时间框。请在窗口确认定时时间（" + cfg.scheduledAt + "）并提交后点击继续或跳过。"
          };
        }
      }

      const actionBtn = cfg.mode === "draft"
        ? findFirst(cfg.selectors.saveDraftButton)
        : findFirst(cfg.selectors.publishButton);
      if (actionBtn) {
        actionBtn.click();
        return {
          status: "ok",
          message: cfg.mode === "draft" ? "已填充并触发存草稿" : "已填充并触发定时发布"
        };
      }

      return {
        status: "pause",
        reason: "已将净化后的标题与正文填入编辑器，请核对后在平台窗口手动点击保存/发布，再点「跳过」进入下一章。"
      };
    })()`;

    try {
      const outcome = (await this.portalWindow.webContents.executeJavaScript(
        script,
        true
      )) as
        { status: "ok"; message: string } | { status: "pause"; reason: string };
      return outcome;
    } catch (error) {
      return {
        status: "error",
        reason: error instanceof Error ? error.message : "页面填充脚本执行失败"
      };
    }
  }
}
