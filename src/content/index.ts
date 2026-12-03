import {
  buildDraft,
  fieldHasConflict,
  shouldDeleteOnPublish,
  shouldRestore,
  type Settings,
} from "../lib/draft";
import {
  getDraft,
  getSettings,
  removeDraft,
  saveDraft,
  setRuntimeStatus,
} from "../lib/storage";
import { currentTaskId } from "../lib/task-url";
import {
  editorFromEvent,
  findComposer,
  findSendControl,
  harvestTypedComment,
  hideConflictBanner,
  readComposer,
  showConflictBanner,
  writeComposer,
  type ComposerEl,
} from "./composer";

const DEBOUNCE_MS = 500;
const LOCATION_POLL_MS = 400;

let debounceTimer: number | null = null;
let sendArmed = false;
let lastTaskId: string | null = currentTaskId();
let keyBuffer = "";
let settings: Settings | null = null;
let observingComposer: ComposerEl | null = null;
let sendControl: HTMLElement | null = null;
let composerObserver: MutationObserver | null = null;
let lastFlushedText = "";
let restoredForTask: string | null = null;

function cancelDebounce(): void {
  if (debounceTimer !== null) {
    window.clearTimeout(debounceTimer);
    debounceTimer = null;
  }
}

async function refreshSettings(): Promise<Settings> {
  settings = await getSettings();
  return settings;
}

async function reportStatus(
  composerFound: boolean,
  lastSavedAt: number | null,
  lastChars = 0,
  lastSkip: string | null = null,
): Promise<void> {
  await setRuntimeStatus({
    composerFound,
    taskId: lastTaskId,
    lastSavedAt,
    lastChars,
    lastSkip,
  });
}

function currentComposer(): ComposerEl | null {
  if (observingComposer?.isConnected) {
    return observingComposer;
  }
  return findComposer();
}

async function flush(taskId: string | null = lastTaskId): Promise<void> {
  const current = settings ?? (await refreshSettings());
  if (!current.enabled) {
    await reportStatus(Boolean(currentComposer()), null, 0, "desligada");
    return;
  }
  if (!taskId) {
    await reportStatus(false, null, 0, "sem-task");
    return;
  }
  const harvested = harvestTypedComment(currentComposer());
  const composer = harvested.el ?? currentComposer();
  if (!composer && !keyBuffer.trim()) {
    await reportStatus(false, null, 0, "sem-composer");
    return;
  }
  if (harvested.el) {
    observingComposer = harvested.el;
  }
  const text = harvested.text.trim() ? harvested.text : keyBuffer;
  const built = buildDraft(taskId, text, current.ttlMs);
  if (built === "empty") {
    if (lastFlushedText.length > 0) {
      await removeDraft(taskId);
      lastFlushedText = "";
    }
    try {
      if (window.self === window.top) {
        await reportStatus(true, null, 0, "vazio");
      }
    } catch {
      await reportStatus(true, null, 0, "vazio");
    }
    return;
  }
  if (built === "too_large") {
    await reportStatus(true, null, text.length, "grande");
    return;
  }
  lastFlushedText = built.text;
  await saveDraft(built);
  await reportStatus(true, built.updatedAt, built.text.length, "ok");
}

function scheduleFlush(): void {
  cancelDebounce();
  debounceTimer = window.setTimeout(() => {
    debounceTimer = null;
    void flush();
  }, DEBOUNCE_MS);
}

async function restoreIfNeeded(taskId: string): Promise<void> {
  const current = settings ?? (await refreshSettings());
  if (!current.enabled) {
    hideConflictBanner();
    return;
  }
  const composer = currentComposer();
  if (!composer) {
    await reportStatus(false, null, 0, "sem-composer");
    return;
  }
  const draft = await getDraft(taskId);
  if (!draft) {
    hideConflictBanner();
    await reportStatus(true, null, 0, "sem-rascunho");
    return;
  }
  const text = readComposer(composer);
  if (shouldRestore(draft, text)) {
    writeComposer(composer, draft.text);
    hideConflictBanner();
  } else if (fieldHasConflict(draft, text)) {
    showConflictBanner(composer, () => {
      writeComposer(composer, draft.text);
      hideConflictBanner();
    });
  } else {
    hideConflictBanner();
  }
  await reportStatus(true, draft.updatedAt, draft.text.length, "restaurado");
}

async function maybeDeleteAfterPublish(): Promise<void> {
  const composer = findComposer();
  if (!composer || !lastTaskId) {
    return;
  }
  const empty = readComposer(composer).trim().length === 0;
  if (!shouldDeleteOnPublish(sendArmed, empty)) {
    return;
  }
  cancelDebounce();
  sendArmed = false;
  await removeDraft(lastTaskId);
  hideConflictBanner();
}

function onComposerInput(): void {
  sendArmed = false;
  const current = settings;
  if (current && !current.enabled) {
    cancelDebounce();
    return;
  }
  scheduleFlush();
}

function watchComposerDom(composer: ComposerEl): void {
  composerObserver?.disconnect();
  composerObserver = new MutationObserver(() => {
    onComposerInput();
  });
  composerObserver.observe(composer, {
    characterData: true,
    childList: true,
    subtree: true,
  });
}

function bindComposer(preferred?: ComposerEl | null): void {
  const composer = preferred ?? findComposer();
  if (composer && composer === observingComposer && observingComposer.isConnected) {
    return;
  }
  if (sendControl) {
    sendControl.removeEventListener("click", onSendClick);
    sendControl = null;
  }
  observingComposer = composer;
  if (!composer) {
    composerObserver?.disconnect();
    void reportStatus(false, null, 0, "sem-composer");
    return;
  }
  watchComposerDom(composer);
  sendControl = findSendControl(composer);
  sendControl?.addEventListener("click", onSendClick);
  const form = composer.closest("form");
  form?.addEventListener("submit", onSendClick);
  if (lastTaskId && restoredForTask !== lastTaskId) {
    restoredForTask = lastTaskId;
    void restoreIfNeeded(lastTaskId);
  } else {
    void reportStatus(true, null, lastFlushedText.length, lastFlushedText ? "ok" : null);
  }
}

function onSendClick(): void {
  sendArmed = true;
  window.setTimeout(() => {
    void maybeDeleteAfterPublish();
  }, 300);
}

async function onTaskChange(nextId: string | null): Promise<void> {
  cancelDebounce();
  const previous = lastTaskId;
  if (previous && previous !== nextId) {
    await flush(previous);
  }
  lastTaskId = nextId;
  restoredForTask = null;
  lastFlushedText = "";
  hideConflictBanner();
  sendArmed = false;
  bindComposer();
}

function onKeyBuffer(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }
  const editor = editorFromEvent(event.target) ?? editorFromEvent(document.activeElement);
  if (!editor && document.activeElement !== document.body) {
    const active = document.activeElement;
    if (
      !(active instanceof HTMLElement) ||
      (!active.isContentEditable &&
        !(active instanceof HTMLTextAreaElement) &&
        !(active instanceof HTMLInputElement))
    ) {
      return;
    }
  }
  if (event.key === "Backspace") {
    keyBuffer = keyBuffer.slice(0, -1);
    onComposerInput();
    return;
  }
  if (event.key === "Enter") {
    keyBuffer += "\n";
    onComposerInput();
    return;
  }
  if (event.key.length === 1) {
    keyBuffer += event.key;
    onComposerInput();
  }
}

function watchLocation(): void {
  window.setInterval(() => {
    const nextId = currentTaskId();
    if (nextId !== lastTaskId) {
      void onTaskChange(nextId);
    } else {
      bindComposer();
    }
  }, LOCATION_POLL_MS);

  const observer = new MutationObserver(() => {
    if (!observingComposer) {
      bindComposer();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  const onEdit = (event: Event) => {
    const editor = editorFromEvent(event.target);
    if (!editor) {
      return;
    }
    bindComposer(editor);
    onComposerInput();
  };
  for (const type of ["input", "keyup", "paste", "compositionend", "beforeinput"] as const) {
    document.addEventListener(type, onEdit, true);
  }
  document.addEventListener("keydown", onKeyBuffer, true);
  document.addEventListener(
    "focusin",
    (event) => {
      const editor = editorFromEvent(event.target);
      if (editor) {
        bindComposer(editor);
      }
    },
    true,
  );
  window.setInterval(() => {
    if (!lastTaskId) {
      return;
    }
    const harvested = harvestTypedComment(currentComposer());
    const text = harvested.text.trim() ? harvested.text : keyBuffer;
    if (text !== lastFlushedText) {
      if (harvested.el) {
        observingComposer = harvested.el;
      }
      onComposerInput();
    }
  }, 700);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes.settings) {
    return;
  }
  void refreshSettings().then((next) => {
    if (!next.enabled) {
      cancelDebounce();
    }
  });
});

window.addEventListener("pagehide", () => {
  cancelDebounce();
  void flush();
});

void refreshSettings().then(() => {
  bindComposer();
  watchLocation();
});
