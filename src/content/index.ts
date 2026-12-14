import { shouldBufferKeystrokesForComposer } from "../lib/composer-field";
import {
  buildDraft,
  fieldHasConflict,
  resolveFlushText,
  resolveUnloadText,
  shouldClearDraftOnTaskLeave,
  shouldDeleteOnPublish,
  shouldFlushImmediately,
  shouldRemoveDraftWhenEmpty,
  shouldRestore,
  shouldSkipFlushWhileSendPending,
  shouldTreatEmptyAsPublishClear,
  type Draft,
  type Settings,
} from "../lib/draft";
import type { PersistDraftMessage } from "../lib/messages";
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
  isUsableCommentComposer,
  readComposer,
  showConflictBanner,
  writeComposer,
  type ComposerEl,
} from "./composer";

const DEBOUNCE_MS = 250;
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
let suppressEmptyFlush = false;
let locationPollId: number | null = null;
let harvestPollId: number | null = null;
let stopped = false;

function isExtensionContextValid(): boolean {
  try {
    return Boolean(chrome?.runtime?.id);
  } catch {
    return false;
  }
}

function stopRuntime(): void {
  if (stopped) {
    return;
  }
  stopped = true;
  cancelDebounce();
  if (locationPollId !== null) {
    window.clearInterval(locationPollId);
    locationPollId = null;
  }
  if (harvestPollId !== null) {
    window.clearInterval(harvestPollId);
    harvestPollId = null;
  }
  composerObserver?.disconnect();
  composerObserver = null;
}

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
  if (isUsableCommentComposer(observingComposer)) {
    return observingComposer;
  }
  if (observingComposer) {
    observingComposer = null;
  }
  return findComposer();
}

function persistDraftViaWorker(draft: Draft): void {
  if (!isExtensionContextValid()) {
    stopRuntime();
    return;
  }
  const message: PersistDraftMessage = { type: "persist-draft", draft };
  try {
    // Callback acknowledges chrome.runtime.lastError so unload does not spam
    // "message port closed before a response was received" in the console.
    chrome.runtime.sendMessage(message, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    stopRuntime();
  }
  // Best-effort local write too — pagehide often kills async SW roundtrips.
  void saveDraft(draft).catch(() => {
    if (!isExtensionContextValid()) {
      stopRuntime();
    }
  });
}

function withSuppressedEmptyFlush(run: () => void): void {
  suppressEmptyFlush = true;
  try {
    run();
  } finally {
    window.setTimeout(() => {
      suppressEmptyFlush = false;
    }, 0);
  }
}

async function flush(
  taskId: string | null = lastTaskId,
  options: { allowRemoveOnEmpty?: boolean; viaWorker?: boolean } = {},
): Promise<void> {
  if (stopped || !isExtensionContextValid()) {
    stopRuntime();
    return;
  }
  const allowRemoveOnEmpty = options.allowRemoveOnEmpty !== false;
  let current: Settings;
  try {
    current = settings ?? (await refreshSettings());
  } catch {
    stopRuntime();
    return;
  }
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
  if (!composer && !keyBuffer.trim() && !lastFlushedText.trim()) {
    await reportStatus(false, null, 0, "sem-composer");
    return;
  }
  if (harvested.el) {
    observingComposer = harvested.el;
  }
  const text = allowRemoveOnEmpty
    ? resolveFlushText(harvested.text, keyBuffer, Boolean(composer))
    : resolveUnloadText(harvested.text, keyBuffer, lastFlushedText);
  const built = buildDraft(taskId, text, current.ttlMs);
  if (built === "empty") {
    if (!shouldRemoveDraftWhenEmpty(allowRemoveOnEmpty, lastFlushedText)) {
      // First paint / unload / pre-restore empty must keep storage intact.
      return;
    }
    await removeDraft(taskId);
    lastFlushedText = "";
    keyBuffer = "";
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
  keyBuffer = built.text;
  if (options.viaWorker) {
    persistDraftViaWorker(built);
    void reportStatus(true, built.updatedAt, built.text.length, "ok");
    return;
  }
  await saveDraft(built);
  await reportStatus(true, built.updatedAt, built.text.length, "ok");
}

function scheduleFlush(): void {
  const composer = currentComposer();
  const harvested = harvestTypedComment(composer);
  const nextText = resolveFlushText(
    harvested.text,
    keyBuffer,
    Boolean(harvested.el ?? composer),
  );
  if (shouldFlushImmediately(lastFlushedText, nextText)) {
    cancelDebounce();
    void flush();
    return;
  }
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
    withSuppressedEmptyFlush(() => {
      writeComposer(composer, draft.text);
    });
    lastFlushedText = draft.text;
    keyBuffer = draft.text;
    hideConflictBanner();
  } else if (fieldHasConflict(draft, text)) {
    showConflictBanner(composer, () => {
      withSuppressedEmptyFlush(() => {
        writeComposer(composer, draft.text);
      });
      lastFlushedText = draft.text;
      keyBuffer = draft.text;
      hideConflictBanner();
    });
  } else {
    lastFlushedText = draft.text;
    keyBuffer = draft.text;
    hideConflictBanner();
  }
  await reportStatus(true, draft.updatedAt, draft.text.length, "restaurado");
}

async function maybeDeleteAfterPublish(): Promise<void> {
  if (!sendArmed || !lastTaskId) {
    return;
  }
  const composer = findComposer();
  const empty = !composer || readComposer(composer).trim().length === 0;
  if (!shouldDeleteOnPublish(sendArmed, empty)) {
    return;
  }
  cancelDebounce();
  sendArmed = false;
  lastFlushedText = "";
  keyBuffer = "";
  await removeDraft(lastTaskId);
  hideConflictBanner();
}

function onComposerInput(options: { allowEmptyFlush?: boolean } = {}): void {
  const current = settings;
  if (current && !current.enabled) {
    cancelDebounce();
    return;
  }
  const composer = currentComposer();
  const domText = composer ? readComposer(composer) : "";
  const composerEmpty = domText.trim().length === 0;

  if (shouldSkipFlushWhileSendPending(sendArmed, composerEmpty)) {
    // Clicked send but SPA still shows text — do not disarm or re-save yet.
    return;
  }

  if (shouldTreatEmptyAsPublishClear(sendArmed, composerEmpty)) {
    keyBuffer = "";
    lastFlushedText = "";
    cancelDebounce();
    void maybeDeleteAfterPublish();
    return;
  }

  // Only disarm after publish settled; fresh typing means a new draft session.
  sendArmed = false;
  const allowEmptyFlush = options.allowEmptyFlush !== false;
  if (domText.trim()) {
    keyBuffer = domText;
  }
  // keydown fires before the DOM updates — never treat that as "user cleared".
  if (
    allowEmptyFlush &&
    !suppressEmptyFlush &&
    composer &&
    composerEmpty
  ) {
    if (!lastFlushedText.trim()) {
      return;
    }
    keyBuffer = "";
    cancelDebounce();
    void flush();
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
  cancelDebounce();
  // SPA may clear the composer late — retry instead of a single 300ms check.
  for (const delay of [200, 500, 1000, 1800]) {
    window.setTimeout(() => {
      void maybeDeleteAfterPublish();
    }, delay);
  }
  // If text never cleared, treat as failed send and resume normal autosave.
  window.setTimeout(() => {
    if (sendArmed) {
      sendArmed = false;
    }
  }, 2500);
}

async function onTaskChange(nextId: string | null): Promise<void> {
  cancelDebounce();
  const previous = lastTaskId;
  const leaveAfterSend = shouldClearDraftOnTaskLeave(sendArmed);
  if (previous && previous !== nextId) {
    if (leaveAfterSend) {
      lastFlushedText = "";
      keyBuffer = "";
      await removeDraft(previous);
    } else {
      await flush(previous);
    }
  }
  lastTaskId = nextId;
  restoredForTask = null;
  lastFlushedText = "";
  keyBuffer = "";
  hideConflictBanner();
  sendArmed = false;
  bindComposer();
}

function onKeyBuffer(event: KeyboardEvent): void {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    const editor =
      editorFromEvent(event.target) ?? editorFromEvent(document.activeElement);
    // Never arm send from Branch/GTM or other sidebar fields.
    if (shouldBufferKeystrokesForComposer(Boolean(editor))) {
      onSendClick();
    }
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }
  const editor = editorFromEvent(event.target) ?? editorFromEvent(document.activeElement);
  // Critical: do NOT buffer keystrokes from non-comment fields.
  // Typing in "Link da branch ou GTM" used to fill keyBuffer and flush as a comment draft.
  if (!shouldBufferKeystrokesForComposer(Boolean(editor))) {
    return;
  }
  if (event.key === "Backspace") {
    keyBuffer = keyBuffer.slice(0, -1);
    onComposerInput({ allowEmptyFlush: false });
    return;
  }
  if (event.key === "Enter") {
    keyBuffer += "\n";
    onComposerInput({ allowEmptyFlush: false });
    return;
  }
  if (event.key.length === 1) {
    keyBuffer += event.key;
    onComposerInput({ allowEmptyFlush: false });
  }
}
function watchLocation(): void {
  locationPollId = window.setInterval(() => {
    if (!isExtensionContextValid()) {
      stopRuntime();
      return;
    }
    const nextId = currentTaskId();
    if (nextId !== lastTaskId) {
      void onTaskChange(nextId);
    } else {
      bindComposer();
    }
  }, LOCATION_POLL_MS);

  const observer = new MutationObserver(() => {
    if (stopped) {
      return;
    }
    if (!observingComposer) {
      bindComposer();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  const onEdit = (event: Event) => {
    if (stopped || !isExtensionContextValid()) {
      stopRuntime();
      return;
    }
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
      if (stopped) {
        return;
      }
      const editor = editorFromEvent(event.target);
      if (editor) {
        bindComposer(editor);
      }
    },
    true,
  );
  harvestPollId = window.setInterval(() => {
    if (!isExtensionContextValid()) {
      stopRuntime();
      return;
    }
    if (!lastTaskId || suppressEmptyFlush) {
      return;
    }
    const harvested = harvestTypedComment(currentComposer());
    const composer = harvested.el ?? currentComposer();
    const liveText = harvested.text;
    const composerEmpty = liveText.trim().length === 0;

    if (shouldTreatEmptyAsPublishClear(sendArmed, composerEmpty)) {
      if (harvested.el) {
        observingComposer = harvested.el;
      }
      void maybeDeleteAfterPublish();
      return;
    }
    if (shouldSkipFlushWhileSendPending(sendArmed, composerEmpty)) {
      return;
    }

    const text = resolveFlushText(
      liveText,
      keyBuffer,
      Boolean(composer),
    );
    if (text !== lastFlushedText) {
      if (harvested.el) {
        observingComposer = harvested.el;
      }
      onComposerInput({ allowEmptyFlush: text.trim().length > 0 });
    }
  }, 700);
}

try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (stopped || area !== "local" || !changes.settings) {
      return;
    }
    void refreshSettings()
      .then((next) => {
        if (!next.enabled) {
          cancelDebounce();
        }
      })
      .catch(() => {
        stopRuntime();
      });
  });
} catch {
  stopRuntime();
}

const handleUnloadPersist = (): void => {
  if (stopped || !isExtensionContextValid()) {
    return;
  }
  cancelDebounce();
  void flush(lastTaskId, { allowRemoveOnEmpty: false, viaWorker: true });
};

window.addEventListener("pagehide", handleUnloadPersist);
window.addEventListener("beforeunload", handleUnloadPersist);

void refreshSettings()
  .then(() => {
    if (stopped || !isExtensionContextValid()) {
      return;
    }
    bindComposer();
    watchLocation();
  })
  .catch(() => {
    stopRuntime();
  });
