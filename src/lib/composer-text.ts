const BLOCK_TAGS = new Set([
  "P",
  "DIV",
  "LI",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "BLOCKQUOTE",
  "PRE",
]);

function normalizeEditableWhitespace(text: string): string {
  return text.replace(/\u00a0/g, " ").replace(/\r\n/g, "\n").replace(/\r/g, "");
}

function isEditorChrome(el: HTMLElement): boolean {
  return el.classList.contains("ql-clipboard") || el.classList.contains("ql-tooltip");
}

function isPlaceholderBreak(el: HTMLElement): boolean {
  const html = el.innerHTML.replace(/\s+/g, "").toLowerCase();
  return html === "<br>" || html === "<br/>";
}

function textWithBreaks(el: HTMLElement): string {
  if (isPlaceholderBreak(el)) {
    return "";
  }
  const clone = el.cloneNode(true) as HTMLElement;
  for (const br of Array.from(clone.querySelectorAll("br"))) {
    br.replaceWith(document.createTextNode("\n"));
  }
  return normalizeEditableWhitespace(clone.textContent ?? "");
}

function shouldDescend(el: HTMLElement): boolean {
  if (isEditorChrome(el)) {
    return false;
  }
  if (el.classList.contains("ql-editor") || el.getAttribute("data-contents") === "true") {
    return true;
  }
  if (el.tagName !== "DIV") {
    return false;
  }
  const kids = Array.from(el.children).filter(
    (node): node is HTMLElement => node instanceof HTMLElement && !isEditorChrome(node),
  );
  return (
    kids.length > 0 &&
    kids.every(
      (kid) => BLOCK_TAGS.has(kid.tagName) || kid.tagName === "OL" || kid.tagName === "UL",
    )
  );
}

function listTextBlocks(root: HTMLElement): HTMLElement[] {
  const children = Array.from(root.children).filter(
    (node): node is HTMLElement => node instanceof HTMLElement && !isEditorChrome(node),
  );
  if (children.length === 1 && shouldDescend(children[0])) {
    return listTextBlocks(children[0]);
  }
  const blocks: HTMLElement[] = [];
  for (const child of children) {
    if (child.tagName === "OL" || child.tagName === "UL") {
      for (const item of Array.from(child.children)) {
        if (item instanceof HTMLElement && item.tagName === "LI") {
          blocks.push(item);
        }
      }
      continue;
    }
    if (shouldDescend(child)) {
      blocks.push(...listTextBlocks(child));
      continue;
    }
    if (BLOCK_TAGS.has(child.tagName)) {
      blocks.push(child);
    }
  }
  return blocks;
}

/**
 * Plain text of a Quill/contenteditable composer.
 * Chrome's innerText inserts an extra newline between block elements, so a
 * single Enter is stored as a blank line and insertText turns that into a
 * real empty paragraph on restore.
 */
export function plainTextFromEditable(root: HTMLElement): string {
  const blocks = listTextBlocks(root);
  if (blocks.length === 0) {
    return textWithBreaks(root);
  }
  return blocks.map((block) => textWithBreaks(block)).join("\n");
}
