const COMMENT_HINT =
  /coment|comment|escreva|write a comment|add a comment|mensagem/i;

const DESCRIPTION_HINT = /descri[cç][aã]o|description/i;

const COMPOSER_SELECTORS = [
  '[data-testid="task-comment-composer"]',
  '[data-testid="comment-input"]',
  '[data-testid="new-comment"] [contenteditable="true"]',
  '[data-placeholder*="coment" i]',
  '[data-placeholder*="comment" i]',
  '[placeholder*="coment" i]',
  '[placeholder*="comment" i]',
  '[aria-label*="coment" i]',
  '[aria-label*="comment" i]',
  'form[class*="comment"] textarea',
  ".task-chat [contenteditable='true']",
  ".ProseMirror[contenteditable='true']",
  ".ql-editor[contenteditable='true']",
  ".public-DraftEditor-content",
  '[role="textbox"]',
  'textarea',
  '[contenteditable="true"]',
  '[contenteditable="plaintext-only"]',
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

function isDescriptionContext(el: Element): boolean {
  const labeled = `${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("placeholder") ?? ""} ${el.getAttribute("data-placeholder") ?? ""}`;
  if (DESCRIPTION_HINT.test(labeled) && !COMMENT_HINT.test(labeled)) {
    return true;
  }
  return Boolean(
    el.closest(
      '[data-testid*="description"], [class*="description" i], [id*="description" i]',
    ) && !el.closest('[data-testid*="comment"], [class*="task-comment" i], [class*="comment" i]'),
  );
}

function hintText(el: Element): string {
  return [
    el.getAttribute("placeholder"),
    el.getAttribute("data-placeholder"),
    el.getAttribute("aria-label"),
    el.getAttribute("data-testid"),
    (el as HTMLElement).dataset?.placeholder,
  ]
    .filter(Boolean)
    .join(" ");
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
    if (!el || isDescriptionContext(el) || isReplyContext(el)) {
      continue;
    }
    const text = readComposer(el);
    if (text.trim().length > best.text.trim().length) {
      best = { el, text };
    }
  }
  return best;
}

export function harvestTypedComment(preferred?: ComposerEl | null): {
  el: ComposerEl | null;
  text: string;
} {
  // Bound composer wins even when empty — otherwise an empty comment field
  // falls through to description/other textboxes and re-saves stale content.
  if (preferred?.isConnected) {
    return { el: preferred, text: readComposer(preferred) };
  }
  const candidates = queryCandidates();
  const hinted = candidates.filter(
    (el) => COMMENT_HINT.test(hintText(el)) || Boolean(findSendControl(el)),
  );
  for (const pool of [hinted, candidates]) {
    const best = bestOf(pool);
    if (best.text.trim()) {
      return best;
    }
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
  if (COMMENT_HINT.test(hint)) {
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
  if (isDescriptionContext(el)) {
    value -= 12;
  }
  if (isReplyContext(el)) {
    value -= 12;
  }
  return value;
}

export function findComposer(): ComposerEl | null {
  const ranked = queryCandidates()
    .filter((el) => isVisible(el) && !isReplyContext(el) && !isDescriptionContext(el))
    .sort((a, b) => score(b) - score(a));
  const hinted = ranked.find((el) => COMMENT_HINT.test(hintText(el)) || findSendControl(el));
  return hinted ?? ranked[0] ?? null;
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
    text = target.value;
  } else {
    text = target.innerText || target.textContent || "";
  }
  text = text.replace(/\u00a0/g, " ").replace(/\r/g, "");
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
  if (isDescriptionContext(host) || isReplyContext(host)) {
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
  const root =
    composer.closest("form") ??
    composer.closest('[class*="comment" i]') ??
    composer.closest("footer") ??
    composer.parentElement?.parentElement ??
    composer.parentElement;
  if (!root) {
    return null;
  }
  const buttons = Array.from(
    root.querySelectorAll("button, [role='button'], input[type='submit']"),
  );
  const match = buttons.find((button) => {
    const label =
      `${button.textContent ?? ""} ${button.getAttribute("aria-label") ?? ""}`.toLowerCase();
    return (
      /coment|comment|enviar|send|publicar|post/.test(label) ||
      (button instanceof HTMLButtonElement && button.type === "submit")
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
