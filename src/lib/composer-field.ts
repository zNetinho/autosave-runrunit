/**
 * Runrun.it comment composer placeholders (internal comments + client/guest chat
 * share the same "Digite uma mensagem..." Quill editor).
 */
const COMMENT_HINT =
  /digite uma mensagem|escreva um coment|write a comment|add a comment|new[_ -]?comment|task-comment|comment-input|coment[aá]rio/i;

/** Loose match still useful for send-button labels / ancestry text. */
const COMMENT_LOOSE_HINT = /coment|comment|mensagem/i;

/**
 * Task description + metadata that must never bind as the comment composer.
 * Real description placeholder on Runrun.it: "Digite aqui os detalhes da tarefa".
 */
const EXCLUDED_FIELD_HINT =
  /branch|gtm|custom[_\s-]?field|link da branch|descri[cç][aã]o|description|detalhes da tarefa|details of the task|edi[cç][aã]o com ia|\bt[ií]tulo\b|\btitle\b|estimativ|estimate|prazo|due date|desired date|assignee|respons[aá]vel|\btags?\b|checklist|anexo|attach|follower|seguidor|\badicionar\b/i;

export function isCommentHint(hint: string): boolean {
  return COMMENT_HINT.test(hint) || COMMENT_LOOSE_HINT.test(hint);
}

/** Strict allowlist for binding an editor as the comment draft target. */
export function isCommentComposerHint(hint: string): boolean {
  return COMMENT_HINT.test(hint);
}

export function isExcludedFieldHint(hint: string): boolean {
  if (!hint.trim()) {
    return false;
  }
  if (isCommentComposerHint(hint)) {
    return false;
  }
  return EXCLUDED_FIELD_HINT.test(hint);
}

/**
 * Single-line inputs are almost always task metadata (branch/GTM/title/…).
 * Nearby send buttons must NOT promote them.
 */
export function isLikelyMetadataInput(
  tagName: string,
  inputType: string | null | undefined,
  hint: string,
  _hasCommentSendControl = false,
): boolean {
  if (tagName.toUpperCase() !== "INPUT") {
    return false;
  }
  const type = (inputType || "text").toLowerCase();
  if (!["text", "search", "url", ""].includes(type)) {
    return true;
  }
  if (isCommentComposerHint(hint)) {
    return false;
  }
  return true;
}

/**
 * Only bind with a positive comment signal (placeholder/testid) or a real
 * comment send control. Generic contenteditable / Quill description must not pass.
 */
export function shouldBindAsCommentComposer(args: {
  hint: string;
  tagName: string;
  inputType?: string | null;
  hasSendControl: boolean;
}): boolean {
  if (isExcludedFieldHint(args.hint)) {
    return false;
  }
  if (
    isLikelyMetadataInput(
      args.tagName,
      args.inputType,
      args.hint,
      args.hasSendControl,
    )
  ) {
    return false;
  }
  return isCommentComposerHint(args.hint) || args.hasSendControl;
}

/**
 * Keydown buffering must only run inside a validated comment composer.
 * Otherwise typing in Branch/GTM pollutes keyBuffer and gets flushed as a comment draft.
 */
export function shouldBufferKeystrokesForComposer(
  isValidatedCommentComposer: boolean,
): boolean {
  return isValidatedCommentComposer;
}

/**
 * Falling back to every textbox and picking the longest value is how
 * description / branch fields hijack the comment draft.
 */
export function shouldHarvestUnhintedFields(): boolean {
  return false;
}

/** Description Quill uses ql-snow + "detalhes da tarefa"; comments use ql-bubble + mensagem. */
export function isDescriptionEditorSignal(args: {
  hint: string;
  quillTheme: string | null | undefined;
}): boolean {
  if (isCommentComposerHint(args.hint)) {
    return false;
  }
  if (/detalhes da tarefa|details of the task|descri[cç][aã]o|description/i.test(args.hint)) {
    return true;
  }
  const theme = args.quillTheme ?? "";
  return /\bql-snow\b/.test(theme) && !/\bmensagem\b|\bcoment/i.test(args.hint);
}
