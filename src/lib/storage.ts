import {
  DRAFT_INDEX_KEY,
  DEFAULT_SETTINGS,
  RUNTIME_STATUS_KEY,
  SETTINGS_KEY,
  type Draft,
  type RuntimeStatus,
  type Settings,
  draftKey,
  isDraftRecord,
  isExpired,
  normalizeSettings,
} from "./draft";

function storageLocal(): chrome.storage.LocalStorageArea {
  return chrome.storage.local;
}

export async function getSettings(): Promise<Settings> {
  const result = await storageLocal().get(SETTINGS_KEY);
  return normalizeSettings(result[SETTINGS_KEY]);
}

export async function setSettings(settings: Settings): Promise<void> {
  await storageLocal().set({
    [SETTINGS_KEY]: normalizeSettings(settings),
  });
}

async function getIndex(): Promise<string[]> {
  const result = await storageLocal().get(DRAFT_INDEX_KEY);
  const index = result[DRAFT_INDEX_KEY];
  return Array.isArray(index)
    ? index.filter((key): key is string => typeof key === "string")
    : [];
}

async function setIndex(keys: string[]): Promise<void> {
  await storageLocal().set({ [DRAFT_INDEX_KEY]: [...new Set(keys)] });
}

export async function getDraft(taskId: string): Promise<Draft | null> {
  const key = draftKey(taskId);
  const result = await storageLocal().get(key);
  const value = result[key];
  if (!isDraftRecord(value) || isExpired(value)) {
    if (isDraftRecord(value) && isExpired(value)) {
      await removeDraft(taskId);
    }
    return null;
  }
  return value;
}

export async function saveDraft(draft: Draft): Promise<void> {
  await purgeExpired();
  const key = draftKey(draft.taskId);
  const index = await getIndex();
  if (!index.includes(key)) {
    index.push(key);
  }
  await storageLocal().set({ [key]: draft, [DRAFT_INDEX_KEY]: index });
}

export async function removeDraft(taskId: string): Promise<void> {
  const key = draftKey(taskId);
  const index = (await getIndex()).filter((item) => item !== key);
  await storageLocal().remove(key);
  await setIndex(index);
}

export async function purgeExpired(now = Date.now()): Promise<void> {
  const index = await getIndex();
  if (index.length === 0) {
    return;
  }
  const records = await storageLocal().get(index);
  const expired: string[] = [];
  const kept: string[] = [];
  for (const key of index) {
    const value = records[key];
    if (!isDraftRecord(value) || isExpired(value, now)) {
      expired.push(key);
    } else {
      kept.push(key);
    }
  }
  if (expired.length > 0) {
    await storageLocal().remove(expired);
  }
  await setIndex(kept);
}

export async function setRuntimeStatus(status: RuntimeStatus): Promise<void> {
  await storageLocal().set({ [RUNTIME_STATUS_KEY]: status });
}

export async function getRuntimeStatus(): Promise<RuntimeStatus> {
  const result = await storageLocal().get(RUNTIME_STATUS_KEY);
  const value = result[RUNTIME_STATUS_KEY] as RuntimeStatus | undefined;
  return {
    composerFound: Boolean(value?.composerFound),
    taskId: value?.taskId ?? null,
    lastSavedAt: value?.lastSavedAt ?? null,
    lastChars: typeof value?.lastChars === "number" ? value.lastChars : 0,
    lastSkip: value?.lastSkip ?? null,
  };
}

export { DEFAULT_SETTINGS };
