// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { readComposer } from "../content/composer";

function editorWith(html: string): HTMLElement {
  const editor = document.createElement("div");
  editor.className = "ql-editor";
  editor.setAttribute("contenteditable", "true");
  editor.innerHTML = html;
  document.body.appendChild(editor);
  return editor;
}

describe("readComposer whitespace", () => {
  it("keeps a single space between words", () => {
    const editor = editorWith("<p>um dois tres</p>");
    expect(readComposer(editor)).toBe("um dois tres");
  });

  it("turns one paragraph break into one newline", () => {
    const editor = editorWith("<p>linha um</p><p>linha dois</p>");
    expect(readComposer(editor)).toBe("linha um\nlinha dois");
  });

  it("keeps one intentional blank line", () => {
    const editor = editorWith("<p>a</p><p><br></p><p>b</p>");
    expect(readComposer(editor)).toBe("a\n\nb");
  });

  it("keeps shift-enter as a single newline inside the paragraph", () => {
    const editor = editorWith("<p>um<br>dois</p>");
    expect(readComposer(editor)).toBe("um\ndois");
  });

  it("reads an empty Quill paragraph as empty text", () => {
    const editor = editorWith("<p><br></p>");
    expect(readComposer(editor)).toBe("");
  });

  it("collapses a non-breaking space to one regular space", () => {
    const editor = editorWith("<p>um&nbsp;dois</p>");
    expect(readComposer(editor)).toBe("um dois");
  });
});
