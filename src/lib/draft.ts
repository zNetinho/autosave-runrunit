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
