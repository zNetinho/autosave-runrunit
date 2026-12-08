export const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
export const MIN_TTL_MS = 60 * 60 * 1000;
export const MAX_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_DRAFT_BYTES = 100 * 1024;
export const SETTINGS_KEY = "settings";
export const DRAFT_INDEX_KEY = "draftIndex";
export const RUNTIME_STATUS_KEY = "runtimeStatus";

export type DraftField = "comment";
export type TtlUnit = "hour" | "day";

export type Draft = {
  taskId: string;
  field: DraftField;
  text: string;
  updatedAt: number;
  expiresAt: number;
};

export type Settings = {
  enabled: boolean;
  ttlMs: number;
};

export type RuntimeStatus = {
  composerFound: boolean;
  taskId: string | null;
  lastSavedAt: number | null;
  lastChars: number;
  lastSkip: string | null;
};

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  ttlMs: DEFAULT_TTL_MS,
};

export function draftKey(taskId: string, field: DraftField = "comment"): string {
  return `draft:${field}:${taskId}`;
}

export function clampTtlMs(ttlMs: number): number {
  if (!Number.isFinite(ttlMs)) {
    return DEFAULT_TTL_MS;
  }
  return Math.min(MAX_TTL_MS, Math.max(MIN_TTL_MS, Math.floor(ttlMs)));
}

export function byteLengthUtf8(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function isExpired(draft: Draft, now = Date.now()): boolean {
  return draft.expiresAt <= now;
}

export function shouldRestore(
  draft: Draft | null,
  fieldText: string,
  now = Date.now(),
): boolean {
  if (!draft || isExpired(draft, now)) {
    return false;
  }
  return fieldText.trim().length === 0;
}

export function fieldHasConflict(draft: Draft, fieldText: string): boolean {
  const current = fieldText.trim();
  return current.length > 0 && current !== draft.text.trim();
}

export function shouldDeleteOnPublish(
  sendWasTriggered: boolean,
  composerEmpty: boolean,
): boolean {
  return sendWasTriggered && composerEmpty;
}

/**
 * Harvest/keydown may call flush with allowEmptyFlush=false while the DOM is
 * already empty after publish. Keep treating that as a publish clear.
 */
export function shouldTreatEmptyAsPublishClear(
  sendArmed: boolean,
  composerEmpty: boolean,
): boolean {
  return sendArmed && composerEmpty;
}

/**
 * Between click and composer clear, skip flushes that would re-persist keyBuffer.
 */
export function shouldSkipFlushWhileSendPending(
  sendArmed: boolean,
  composerEmpty: boolean,
): boolean {
  return sendArmed && !composerEmpty;
}

/** Leaving the task right after send must drop the draft, not flush it back. */
export function shouldClearDraftOnTaskLeave(sendArmed: boolean): boolean {
  return sendArmed;
}

/**
 * Prefer live DOM text when the composer is readable.
 * If the DOM is still empty (keydown before paint), keep keyBuffer as interim.
 * Callers must clear keyBuffer before flush when the field was intentionally wiped.
 */
export function resolveFlushText(
  harvestedText: string,
  keyBuffer: string,
  composerReadable: boolean,
): string {
  if (!composerReadable) {
    return harvestedText.trim() ? harvestedText : keyBuffer;
  }
  if (harvestedText.trim().length > 0) {
    return harvestedText;
  }
  return keyBuffer;
}

/**
 * On unload/hard refresh the composer often reads empty while tearing down.
 * Prefer live text, then the last successfully flushed snapshot — never invent "".
 */
export function resolveUnloadText(
  harvestedText: string,
  keyBuffer: string,
  lastFlushedText: string,
): string {
  const live = harvestedText.trim() ? harvestedText : keyBuffer;
  if (live.trim()) {
    return live;
  }
  return lastFlushedText;
}

/**
 * Empty composer on first paint must NOT wipe storage (restore race).
 * Only delete after this session already had a non-empty snapshot.
 */
export function shouldRemoveDraftWhenEmpty(
  allowRemoveOnEmpty: boolean,
  lastFlushedText: string,
): boolean {
  return allowRemoveOnEmpty && lastFlushedText.trim().length > 0;
}

/** First keystrokes should persist immediately; later edits can debounce. */
export function shouldFlushImmediately(
  lastFlushedText: string,
  nextText: string,
): boolean {
  return lastFlushedText.trim().length === 0 && nextText.trim().length > 0;
}

export function buildDraft(
  taskId: string,
  text: string,
  ttlMs: number,
  now = Date.now(),
): Draft | "empty" | "too_large" {
  if (text.trim().length === 0) {
    return "empty";
  }
  if (byteLengthUtf8(text) > MAX_DRAFT_BYTES) {
    return "too_large";
  }
  const ttl = clampTtlMs(ttlMs);
  return {
    taskId,
    field: "comment",
    text,
    updatedAt: now,
    expiresAt: now + ttl,
  };
}

export function pickWinner(a: Draft, b: Draft): Draft {
  return a.updatedAt >= b.updatedAt ? a : b;
}

export function ttlFromUi(amount: number, unit: TtlUnit): number {
  const n = Number.isFinite(amount) ? Math.floor(amount) : 1;
  const ms =
    unit === "day" ? n * 24 * 60 * 60 * 1000 : n * 60 * 60 * 1000;
  return clampTtlMs(ms);
}

export function ttlToUi(ttlMs: number): { amount: number; unit: TtlUnit } {
  const clamped = clampTtlMs(ttlMs);
  const hourMs = 60 * 60 * 1000;
  const hours = clamped / hourMs;
  if (hours % 24 === 0 && hours !== 24) {
    return { amount: hours / 24, unit: "day" };
  }
  return { amount: Math.round(hours), unit: "hour" };
}

export function normalizeSettings(raw: unknown): Settings {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_SETTINGS };
  }
  const value = raw as Partial<Settings>;
  return {
    enabled: value.enabled !== false,
    ttlMs: clampTtlMs(
      typeof value.ttlMs === "number" ? value.ttlMs : DEFAULT_TTL_MS,
    ),
  };
}

export function isDraftRecord(value: unknown): value is Draft {
  if (!value || typeof value !== "object") {
    return false;
  }
  const draft = value as Draft;
  return (
    typeof draft.taskId === "string" &&
    draft.field === "comment" &&
    typeof draft.text === "string" &&
    typeof draft.updatedAt === "number" &&
    typeof draft.expiresAt === "number"
  );
}
