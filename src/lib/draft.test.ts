import { describe, expect, it } from "vitest";
import {
  DEFAULT_TTL_MS,
  MAX_DRAFT_BYTES,
  MAX_TTL_MS,
  MIN_TTL_MS,
  buildDraft,
  clampTtlMs,
  draftKey,
  fieldHasConflict,
  pickWinner,
  resolveFlushText,
  resolveUnloadText,
  shouldClearDraftOnTaskLeave,
  shouldDeleteOnPublish,
  shouldFlushImmediately,
  shouldRemoveDraftWhenEmpty,
  shouldRestore,
  shouldSkipFlushWhileSendPending,
  shouldTreatEmptyAsPublishClear,
  ttlFromUi,
  ttlToUi,
  type Draft,
} from "./draft";
import { parseTaskId } from "./task-url";

function draft(overrides: Partial<Draft> = {}): Draft {
  return {
    taskId: "1696",
    field: "comment",
    text: "hello",
    updatedAt: 1_000,
    expiresAt: 1_000 + DEFAULT_TTL_MS,
    ...overrides,
  };
}

describe("draftKey", () => {
  it("namespaces comment by task id", () => {
    expect(draftKey("1696")).toBe("draft:comment:1696");
  });
});

describe("clampTtlMs", () => {
  it("defaults 24h, floors at 1h, caps at 30 days", () => {
    expect(clampTtlMs(Number.NaN)).toBe(DEFAULT_TTL_MS);
    expect(clampTtlMs(1)).toBe(MIN_TTL_MS);
    expect(clampTtlMs(MAX_TTL_MS + 1)).toBe(MAX_TTL_MS);
  });
});

describe("ttl UI", () => {
  it("keeps 24 hours in hour unit", () => {
    expect(ttlToUi(DEFAULT_TTL_MS)).toEqual({ amount: 24, unit: "hour" });
  });

  it("accepts 1 hour and 1 day", () => {
    expect(ttlFromUi(1, "hour")).toBe(MIN_TTL_MS);
    expect(ttlFromUi(1, "day")).toBe(24 * 60 * 60 * 1000);
  });
});

describe("buildDraft", () => {
  it("removes empty and rejects oversized text", () => {
    expect(buildDraft("1", "   ", DEFAULT_TTL_MS)).toBe("empty");
    const huge = "a".repeat(MAX_DRAFT_BYTES + 1);
    expect(buildDraft("1", huge, DEFAULT_TTL_MS)).toBe("too_large");
  });

  it("sets expiresAt from ttl", () => {
    const now = 10_000;
    const result = buildDraft("1", "ok", MIN_TTL_MS, now);
    expect(result).toMatchObject({
      taskId: "1",
      field: "comment",
      text: "ok",
      updatedAt: now,
      expiresAt: now + MIN_TTL_MS,
    });
  });
});

describe("shouldRestore", () => {
  it("restores only into an empty field with a live draft", () => {
    const live = draft({ expiresAt: 5_000 });
    expect(shouldRestore(live, "", 1_000)).toBe(true);
    expect(shouldRestore(live, "typed", 1_000)).toBe(false);
    expect(shouldRestore(live, "", 5_000)).toBe(false);
    expect(shouldRestore(null, "", 1_000)).toBe(false);
  });
});

describe("fieldHasConflict", () => {
  it("detects occupied field with different text", () => {
    expect(fieldHasConflict(draft(), "other")).toBe(true);
    expect(fieldHasConflict(draft(), "hello")).toBe(false);
    expect(fieldHasConflict(draft(), "  ")).toBe(false);
  });
});

describe("shouldDeleteOnPublish", () => {
  it("deletes only after send and empty composer", () => {
    expect(shouldDeleteOnPublish(true, true)).toBe(true);
    expect(shouldDeleteOnPublish(true, false)).toBe(false);
    expect(shouldDeleteOnPublish(false, true)).toBe(false);
  });
});

describe("shouldTreatEmptyAsPublishClear", () => {
  it("forces empty flush when send is armed and composer cleared", () => {
    expect(shouldTreatEmptyAsPublishClear(true, true)).toBe(true);
    expect(shouldTreatEmptyAsPublishClear(true, false)).toBe(false);
    expect(shouldTreatEmptyAsPublishClear(false, true)).toBe(false);
  });
});

describe("shouldSkipFlushWhileSendPending", () => {
  it("blocks re-save from keyBuffer while send is pending and text remains", () => {
    expect(shouldSkipFlushWhileSendPending(true, false)).toBe(true);
    expect(shouldSkipFlushWhileSendPending(true, true)).toBe(false);
    expect(shouldSkipFlushWhileSendPending(false, false)).toBe(false);
  });
});

describe("shouldClearDraftOnTaskLeave", () => {
  it("drops draft on task change if send was armed", () => {
    expect(shouldClearDraftOnTaskLeave(true)).toBe(true);
    expect(shouldClearDraftOnTaskLeave(false)).toBe(false);
  });
});

describe("resolveFlushText", () => {
  it("prefers DOM text, then interim keyBuffer while DOM is still empty", () => {
    expect(resolveFlushText("live", "stale buffer", true)).toBe("live");
    expect(resolveFlushText("", "typed ahead", true)).toBe("typed ahead");
    expect(resolveFlushText("", "", true)).toBe("");
  });

  it("falls back to keyBuffer without a readable composer", () => {
    expect(resolveFlushText("", "typed offline", false)).toBe("typed offline");
    expect(resolveFlushText("from dom", "typed offline", false)).toBe("from dom");
  });
});

describe("resolveUnloadText", () => {
  it("keeps last flushed text when unload tears down an empty composer", () => {
    expect(resolveUnloadText("", "", "saved draft")).toBe("saved draft");
    expect(resolveUnloadText("", "buffer", "saved draft")).toBe("buffer");
    expect(resolveUnloadText("live", "buffer", "saved draft")).toBe("live");
  });
});

describe("shouldRemoveDraftWhenEmpty", () => {
  it("blocks delete on first paint so restore is not raced", () => {
    expect(shouldRemoveDraftWhenEmpty(true, "")).toBe(false);
    expect(shouldRemoveDraftWhenEmpty(true, "had text")).toBe(true);
    expect(shouldRemoveDraftWhenEmpty(false, "had text")).toBe(false);
  });
});

describe("shouldFlushImmediately", () => {
  it("flushes the first non-empty snapshot without waiting debounce", () => {
    expect(shouldFlushImmediately("", "hi")).toBe(true);
    expect(shouldFlushImmediately("hi", "hi!")).toBe(false);
  });
});

describe("pickWinner", () => {
  it("last write wins by updatedAt", () => {
    const older = draft({ text: "a", updatedAt: 1 });
    const newer = draft({ text: "b", updatedAt: 2 });
    expect(pickWinner(older, newer).text).toBe("b");
    expect(pickWinner(newer, older).text).toBe("b");
  });
});

describe("parseTaskId", () => {
  it("reads numeric id from locale task URLs", () => {
    expect(parseTaskId("https://runrun.it/pt-BR/tasks/1696")).toBe("1696");
    expect(parseTaskId("https://runrun.it/en-US/tasks/1696/")).toBe("1696");
    expect(parseTaskId("https://runrun.it/en-US")).toBeNull();
    expect(parseTaskId("https://runrun.it/pt-BR/projects/1")).toBeNull();
  });
});

describe("currentTaskId", () => {
  it("parses nested task paths the same as parseTaskId", async () => {
    const { parseTaskId: parse } = await import("./task-url");
    expect(parse("https://runrun.it/pt-BR/tasks/15473?tab=comments")).toBe("15473");
  });
});
