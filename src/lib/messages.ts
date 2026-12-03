import type { Draft } from "./draft";

export type PersistDraftMessage = {
  type: "persist-draft";
  draft: Draft;
};

export type RemoveDraftMessage = {
  type: "remove-draft";
  taskId: string;
};

export type ExtensionMessage = PersistDraftMessage | RemoveDraftMessage;

export function isPersistDraftMessage(
  value: unknown,
): value is PersistDraftMessage {
  if (!value || typeof value !== "object") {
    return false;
  }
  const message = value as Partial<PersistDraftMessage>;
  return message.type === "persist-draft" && Boolean(message.draft);
}

export function isRemoveDraftMessage(
  value: unknown,
): value is RemoveDraftMessage {
  if (!value || typeof value !== "object") {
    return false;
  }
  const message = value as Partial<RemoveDraftMessage>;
  return message.type === "remove-draft" && typeof message.taskId === "string";
}
