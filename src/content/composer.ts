import {
  isCommentComposerHint,
  isCommentHint,
  isDescriptionEditorSignal,
  shouldBindAsCommentComposer,
  shouldHarvestUnhintedFields,
} from "../lib/composer-field";
import { plainTextFromEditable } from "../lib/composer-text";

const COMPOSER_SELECTORS = [
  '[data-testid="task-comment-composer"]',
  '[data-testid="comment-input"]',
  '[data-testid="new-comment"] [contenteditable="true"]',
  // Runrun.it internal + client/guest chat share this placeholder.
  '[data-placeholder*="Digite uma mensagem" i]',
  '[data-placeholder*="mensagem" i]',
  '[data-placeholder*="coment" i]',
  '[data-placeholder*="comment" i]',
  '[placeholder*="coment" i]',
  '[placeholder*="comment" i]',
  '[aria-label*="coment" i]',
  '[aria-label*="comment" i]',
  'form[class*="comment"] textarea',
  ".task-chat [contenteditable='true']",
  // Prefer bubble (comments). Snow description is filtered out later.
  ".ql-bubble .ql-editor[contenteditable='true']",
  ".ql-editor[contenteditable='true']",
  ".ProseMirror[contenteditable='true']",
  ".public-DraftEditor-content",
];

export type ComposerEl = HTMLTextAreaElement | HTMLInputElement | HTMLElement;

function isVisible(el: Element): boolean {
  const node = el as HTMLElement;
  const style = window.getComputedStyle(node);
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
    return false;
  }
  const rect = node.getBoundingClientRect();
  return rect.width > 2 && rect.height > 2;
}

function isReplyContext(el: Element): boolean {
  return Boolean(
    el.closest(
      '[data-testid*="reply"], [aria-label*="reply" i], [aria-label*="resposta" i], [class*="reply-composer" i], [class*="comment-reply" i]',
    ),
  );
}

function isCustomFieldContext(el: Element): boolean {
  if (
    el.closest(
      '[data-testid="field-value"], [data-testid*="custom-field" i], [data-testid*="custom_field" i], [class*="custom-field" i], [class*="customField" i], [class*="custom_field" i], [id*="custom_field" i], [id*="custom-field" i]',
    )
  ) {
    return true;
  }
  // Runrun.it sidebar fields use <dl><dt>Label</dt><dd>…input…</dd></dl>
  const dd = el.closest("dd");
  const dt = dd?.previousElementSibling;
  return Boolean(dt && dt.tagName === "DT");
}

function quillThemeClass(el: Element): string | null {
  const editor = el.classList?.contains("ql-editor")
    ? el
    : el.closest(".ql-editor");
  const container = (editor ?? el).closest(".ql-container");
  return container ? String(container.className) : null;
}

function isDescriptionContext(el: Element): boolean {
  const labeled = hintText(el);
  if (
    isDescriptionEditorSignal({
      hint: labeled,
      quillTheme: quillThemeClass(el),
    })
  ) {
    return true;
  }
  // "Edição com IA" only appears on the task description panel.
  if (
    el.closest("section, div") &&
    /Edi[cç][aã]o com IA/i.test(
      (el.closest("section")?.innerText ?? "").slice(0, 200),
    ) &&
    !isCommentComposerHint(labeled)
  ) {
    return true;
  }
  return Boolean(
    el.closest(
      '[data-testid*="description"], [class*="description" i], [id*="description" i]',
    ) && !el.closest('[data-testid*="comment"], [class*="task-comment" i], [class*="comment" i]'),
  );
}

function associatedLabelText(el: Element): string {
  const parts: string[] = [];
  const doc = el.ownerDocument;
  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy && doc) {
    for (const id of labelledBy.split(/\s+/)) {
      const node = doc.getElementById(id);
      if (node?.textContent) {
        parts.push(node.textContent);
      }
    }
  }
  const id = el.getAttribute("id");
  if (id && doc) {
    try {
      const label = doc.querySelector(`label[for="${CSS.escape(id)}"]`);
      if (label?.textContent) {
        parts.push(label.textContent);
      }
    } catch {
      // invalid id selector
    }
  }
  const wrapping = el.closest("label");
  if (wrapping?.textContent) {
    parts.push(wrapping.textContent);
  }
  const prev = el.previousElementSibling;
  if (
    prev &&
    (/^LABEL$/i.test(prev.tagName) ||
      /label/i.test(prev.className) ||
      /label/i.test(prev.getAttribute("data-testid") ?? ""))
  ) {
    parts.push(prev.textContent ?? "");
  }
  // Sidebar custom fields: <dt>Link da branch ou GTM</dt><dd>…textarea…</dd>
  const dd = el.closest("dd");
  const dt = dd?.previousElementSibling;
  if (dt?.tagName === "DT" && dt.textContent) {
    parts.push(dt.textContent);
  }
  return parts.join(" ");
}

function hintText(el: Element): string {
  return [
    el.getAttribute("placeholder"),
    el.getAttribute("data-placeholder"),
    el.getAttribute("aria-label"),
    el.getAttribute("data-testid"),
    el.getAttribute("name"),
    el.getAttribute("id"),
    (el as HTMLElement).dataset?.placeholder,
    associatedLabelText(el),
  ]
    .filter(Boolean)
    .join(" ");
}

function isCommentContext(el: Element): boolean {
  return Boolean(
    el.closest(
      '[data-testid*="comment" i], [class*="task-comment" i], [class*="comment" i], .task-chat, form[class*="comment" i]',
    ),
  );
}

export function isUsableCommentComposer(
  el: ComposerEl | null | undefined,
): el is ComposerEl {
  if (!el?.isConnected) {
    return false;
  }
  if (isReplyContext(el) || isDescriptionContext(el) || isCustomFieldContext(el)) {
    return false;
  }
  const hint = hintText(el);
  // Prefer placeholder allowlist; send control is a secondary signal only.
  return shouldBindAsCommentComposer({
    hint,
    tagName: el.tagName,
    inputType: el instanceof HTMLInputElement ? el.type : null,
    hasSendControl: isCommentComposerHint(hint)
      ? true
      : Boolean(findSendControl(el)),
  });
}

function collectFromRoot(root: ParentNode | ShadowRoot): ComposerEl[] {
  const found: ComposerEl[] = [];
  for (const selector of COMPOSER_SELECTORS) {
    try {
      found.push(...(Array.from(root.querySelectorAll(selector)) as ComposerEl[]));
    } catch {
      // invalid selector in this document
    }
  }
  const hosts = Array.from((root as ParentNode).querySelectorAll?.("*") ?? []);
  for (const host of hosts) {
    if (host.shadowRoot) {
      found.push(...collectFromRoot(host.shadowRoot));
    }
  }
  return found;
}

function iframeDocuments(root: Document): Document[] {
  const docs: Document[] = [];
  for (const frame of Array.from(root.querySelectorAll("iframe"))) {
    try {
      const doc = frame.contentDocument;
      if (doc && doc !== root) {
        docs.push(doc);
        docs.push(...iframeDocuments(doc));
      }
    } catch {
      // cross-origin
    }
  }
  return docs;
}

function queryCandidates(): ComposerEl[] {
  const docs = [document, ...iframeDocuments(document)];
  const found: ComposerEl[] = [];
  for (const doc of docs) {
    found.push(...collectFromRoot(doc));
    if (doc.body?.isContentEditable) {
      found.push(doc.body);
    }
  }
  return [...new Set(found)];
}

function bestOf(els: Array<ComposerEl | null | undefined>): {
  el: ComposerEl | null;
  text: string;
} {
  let best: { el: ComposerEl | null; text: string } = { el: null, text: "" };
  for (const el of els) {
    if (!el || !isUsableCommentComposer(el)) {
      continue;
    }
    const text = readComposer(el);
    if (text.trim().length > best.text.trim().length) {
      best = { el, text };
    }
  }
  return best;
}

function commentHintedCandidates(candidates: ComposerEl[]): ComposerEl[] {
  return candidates.filter((el) => {
    if (isDescriptionContext(el) || isReplyContext(el) || isCustomFieldContext(el)) {
      return false;
    }
    const hint = hintText(el);
    if (isCommentComposerHint(hint)) {
      return true;
    }
    if (!isUsableCommentComposer(el)) {
      return false;
    }
    return Boolean(findSendControl(el));
  });
}

export function harvestTypedComment(preferred?: ComposerEl | null): {
  el: ComposerEl | null;
  text: string;
} {
  // Bound composer wins even when empty — otherwise an empty comment field
  // falls through to description/other textboxes and re-saves stale content.
  // Re-validate: a previously hijacked branch/GTM input must not stick.
  if (isUsableCommentComposer(preferred)) {
    return { el: preferred, text: readComposer(preferred) };
  }
  const candidates = queryCandidates();
  const hinted = commentHintedCandidates(candidates);
  const pools = shouldHarvestUnhintedFields()
    ? [hinted, candidates]
    : [hinted];
  for (const pool of pools) {
    const best = bestOf(pool);
    if (best.text.trim()) {
      return best;
    }
  }
  if (hinted[0]) {
    return { el: hinted[0], text: readComposer(hinted[0]) };
  }
  const fallback = findComposer();
  return {
    el: fallback,
    text: fallback ? readComposer(fallback) : "",
  };
}

function score(el: ComposerEl): number {
  let value = 0;
  const hint = hintText(el);
  if (isCommentHint(hint)) {
    value += 8;
  }
  if (el.closest("form")) {
    value += 1;
  }
  if (findSendControl(el)) {
    value += 4;
  }
  const rect = el.getBoundingClientRect();
  if (rect.top > window.innerHeight * 0.45) {
    value += 2;
  }
  if (el instanceof HTMLTextAreaElement) {
    value += 1;
  }
  if (isDescriptionContext(el) || isCustomFieldContext(el)) {
    value -= 12;
  }
  if (isReplyContext(el)) {
    value -= 12;
  }
  if (el instanceof HTMLInputElement) {
    value -= 6;
  }
  return value;
}

export function findComposer(): ComposerEl | null {
  const ranked = queryCandidates()
    .filter((el) => isVisible(el) && isUsableCommentComposer(el))
    .sort((a, b) => score(b) - score(a));
  // Never return a random first textbox — that is how description/branch get bound.
  return (
    ranked.find(
      (el) =>
        isCommentComposerHint(hintText(el)) || Boolean(findSendControl(el)),
    ) ?? null
  );
}

function deepestEditable(el: ComposerEl): HTMLElement {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return el;
  }
  const nested = Array.from(
    el.querySelectorAll("[contenteditable='true']"),
  ) as HTMLElement[];
  return nested.at(-1) ?? el;
}

export function readComposer(el: ComposerEl): string {
  const target = deepestEditable(el);
  let text = "";
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
    text = target.value.replace(/\u00a0/g, " ").replace(/\r\n/g, "\n").replace(/\r/g, "");
  } else {
    text = plainTextFromEditable(target);
  }
  const placeholder = hintText(el) || hintText(target);
  if (placeholder && text.trim() === placeholder.trim()) {
    return "";
  }
  return text;
}

export function editorFromEvent(target: EventTarget | null): ComposerEl | null {
  if (!(target instanceof HTMLElement)) {
    return null;
  }
  const host =
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLInputElement ||
    target.isContentEditable ||
    target.getAttribute("contenteditable") === "true" ||
    target.getAttribute("role") === "textbox"
      ? target
      : (target.closest(
          "textarea, input, [contenteditable='true'], [role='textbox']",
        ) as HTMLElement | null);
  if (!host) {
    return null;
  }
  if (
    host instanceof HTMLInputElement &&
    !["text", "search", ""].includes(host.type)
  ) {
    return null;
  }
  if (isDescriptionContext(host) || isReplyContext(host) || isCustomFieldContext(host)) {
    return null;
  }
  const hint = hintText(host);
  // Focus on description/title must not bind. Comment/client chat uses
  // "Digite uma mensagem..." (same editor for internal + guest channel).
  if (
    !shouldBindAsCommentComposer({
      hint,
      tagName: host.tagName,
      inputType: host instanceof HTMLInputElement ? host.type : null,
      hasSendControl: false,
    })
  ) {
    return null;
  }
  return host as ComposerEl;
}

export function writeComposer(el: ComposerEl, text: string): void {
  const target = deepestEditable(el);
  target.focus();
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
    target.value = text;
    target.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(target);
  selection?.removeAllRanges();
  selection?.addRange(range);
  const inserted = document.execCommand("insertText", false, text);
  if (!inserted) {
    target.textContent = text;
    target.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

export function findSendControl(composer: ComposerEl): HTMLElement | null {
  // Never climb to a generic page-wide <form> — that pairs custom fields
  // (branch/GTM) with the comment "Comentar" button.
  const root =
    composer.closest(
      '[data-testid*="comment" i], [class*="task-comment" i], [class*="comment" i], .task-chat, form[class*="comment" i]',
    ) ??
    composer.closest("footer") ??
    composer.parentElement?.parentElement ??
    composer.parentElement;
  if (!root) {
    return null;
  }
  const inComment = isCommentContext(composer);
  const buttons = Array.from(
    root.querySelectorAll("button, [role='button'], input[type='submit']"),
  );
  const match = buttons.find((button) => {
    const label =
      `${button.textContent ?? ""} ${button.getAttribute("aria-label") ?? ""}`.toLowerCase();
    if (/coment|comment|enviar|send|publicar|post/.test(label)) {
      return true;
    }
    // Runrun.it comment send is a paper-plane icon button (no text/aria).
    if (
      button.querySelector?.(
        '.fa-paper-plane, .fa-paper-plane-top, [class*="paper-plane"]',
      ) ||
      /paper-plane/i.test(button.innerHTML)
    ) {
      return true;
    }
    // Bare submit is only trusted inside an explicit comment region.
    return (
      inComment &&
      button instanceof HTMLButtonElement &&
      button.type === "submit"
    );
  });
  return (match as HTMLElement | undefined) ?? null;
}

export const BANNER_ID = "rr-autosave-draft-banner";

export function showConflictBanner(composer: ComposerEl, onRestore: () => void): void {
  hideConflictBanner();
  const banner = document.createElement("div");
  banner.id = BANNER_ID;
  banner.setAttribute("role", "status");
  banner.style.cssText =
    "margin:8px 0;padding:8px 10px;border:1px solid #c5d0e0;border-radius:6px;font:13px/1.4 sans-serif;display:flex;gap:8px;align-items:center;background:#f7f9fc;";
  banner.append("Há um rascunho salvo para esta task.");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Restaurar rascunho";
  button.addEventListener("click", onRestore);
  banner.append(button);
  composer.insertAdjacentElement("beforebegin", banner);
}

export function hideConflictBanner(): void {
  document.getElementById(BANNER_ID)?.remove();
}
