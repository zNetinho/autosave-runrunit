import {
  isPersistDraftMessage,
  isRemoveDraftMessage,
} from "./lib/messages";
import { getDraft, getRuntimeStatus, removeDraft, saveDraft } from "./lib/storage";

const IDLE_ICONS = {
  16: "icons/icon-idle-16.png",
  32: "icons/icon-idle-32.png",
  48: "icons/icon-idle-48.png",
  128: "icons/icon-idle-128.png",
} as const;

const SAVED_ICONS = {
  16: "icons/icon-saved-16.png",
  32: "icons/icon-saved-32.png",
  48: "icons/icon-saved-48.png",
  128: "icons/icon-saved-128.png",
} as const;

async function refreshActionIcon(): Promise<void> {
  try {
    const status = await getRuntimeStatus();
    const draft = status.taskId ? await getDraft(status.taskId) : null;
    const hasDraft = Boolean(draft?.text?.trim());
    await chrome.action.setIcon({
      path: hasDraft ? { ...SAVED_ICONS } : { ...IDLE_ICONS },
    });
    await chrome.action.setTitle({
      title: hasDraft
        ? `Autosave Runrun.it — rascunho salvo (${draft!.text.length} chars)`
        : "Autosave Runrun.it",
    });
  } catch {
    await chrome.action.setIcon({ path: { ...IDLE_ICONS } });
  }
}

chrome.runtime.onMessage.addListener((message) => {
  // Fire-and-forget: do not return `true` / call sendResponse.
  // Persist runs on pagehide — async responses cause
  // "The message port closed before a response was received".
  if (isPersistDraftMessage(message)) {
    void saveDraft(message.draft)
      .then(() => refreshActionIcon())
      .catch(() => {
        /* ignore */
      });
    return false;
  }
  if (isRemoveDraftMessage(message)) {
    void removeDraft(message.taskId)
      .then(() => refreshActionIcon())
      .catch(() => {
        /* ignore */
      });
    return false;
  }
  return false;
});

chrome.runtime.onInstalled.addListener(() => {
  void refreshActionIcon();
});

chrome.runtime.onStartup.addListener(() => {
  void refreshActionIcon();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") {
    return;
  }
  const touchedDraft =
    Object.keys(changes).some((key) => key.startsWith("draft:")) ||
    Boolean(changes.runtimeStatus) ||
    Boolean(changes.draftIndex);
  if (touchedDraft) {
    void refreshActionIcon();
  }
});

void refreshActionIcon();
