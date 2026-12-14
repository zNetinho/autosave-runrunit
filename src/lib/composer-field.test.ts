import { describe, expect, it } from "vitest";
import {
  isCommentComposerHint,
  isCommentHint,
  isDescriptionEditorSignal,
  isExcludedFieldHint,
  isLikelyMetadataInput,
  shouldBindAsCommentComposer,
  shouldBufferKeystrokesForComposer,
  shouldHarvestUnhintedFields,
} from "./composer-field";

describe("isExcludedFieldHint", () => {
  it("rejects Link da branch / GTM and similar metadata labels", () => {
    expect(isExcludedFieldHint("Link da branch ou GTM")).toBe(true);
    expect(isExcludedFieldHint("Branch URL")).toBe(true);
    expect(isExcludedFieldHint("custom_field_link_branch")).toBe(true);
    expect(isExcludedFieldHint("Descrição da task")).toBe(true);
    expect(isExcludedFieldHint("Título")).toBe(true);
  });

  it("rejects the real Runrun.it description placeholder", () => {
    expect(isExcludedFieldHint("Digite aqui os detalhes da tarefa")).toBe(true);
  });

  it("rejects Branch/GTM field-value hints including Adicionar placeholder", () => {
    expect(isExcludedFieldHint("Adicionar Link da branch ou GTM")).toBe(true);
    expect(isExcludedFieldHint("Adicionar :r1kh:")).toBe(true);
  });

  it("keeps real comment placeholders", () => {
    expect(isExcludedFieldHint("Escreva um comentário")).toBe(false);
    expect(isExcludedFieldHint("Digite uma mensagem...")).toBe(false);
    expect(isExcludedFieldHint("Write a comment")).toBe(false);
    expect(isExcludedFieldHint("")).toBe(false);
  });
});

describe("shouldBufferKeystrokesForComposer", () => {
  it("buffers only when the focused editor is a validated comment composer", () => {
    expect(shouldBufferKeystrokesForComposer(true)).toBe(true);
    expect(shouldBufferKeystrokesForComposer(false)).toBe(false);
  });
});

describe("isCommentComposerHint", () => {
  it("allowlists only comment / client-chat composers", () => {
    expect(isCommentComposerHint("Digite uma mensagem...")).toBe(true);
    expect(isCommentComposerHint("Escreva um comentário")).toBe(true);
    expect(isCommentComposerHint("Digite aqui os detalhes da tarefa")).toBe(false);
    expect(isCommentComposerHint("Adicionar")).toBe(false);
  });
});

describe("isDescriptionEditorSignal", () => {
  it("flags description Quill (ql-snow + detalhes) and spares comment Quill", () => {
    expect(
      isDescriptionEditorSignal({
        hint: "Digite aqui os detalhes da tarefa",
        quillTheme: "ql-container ql-snow",
      }),
    ).toBe(true);
    expect(
      isDescriptionEditorSignal({
        hint: "Digite uma mensagem...",
        quillTheme: "ql-container ql-bubble",
      }),
    ).toBe(false);
    expect(
      isDescriptionEditorSignal({
        hint: "",
        quillTheme: "ql-container ql-snow",
      }),
    ).toBe(true);
  });
});

describe("isLikelyMetadataInput", () => {
  it("treats bare text inputs as metadata", () => {
    expect(isLikelyMetadataInput("INPUT", "text", "", false)).toBe(true);
    expect(isLikelyMetadataInput("INPUT", "url", "Link", false)).toBe(true);
  });

  it("allows textarea / contenteditable-style hosts", () => {
    expect(isLikelyMetadataInput("TEXTAREA", null, "", false)).toBe(false);
    expect(isLikelyMetadataInput("DIV", null, "", false)).toBe(false);
  });

  it("allows input only with an explicit comment label, not a nearby send button", () => {
    expect(
      isLikelyMetadataInput("INPUT", "text", "Escreva um comentário", false),
    ).toBe(false);
    expect(isLikelyMetadataInput("INPUT", "text", "", true)).toBe(true);
  });
});

describe("shouldBindAsCommentComposer", () => {
  it("blocks branch/GTM inputs even when they look editable", () => {
    expect(
      shouldBindAsCommentComposer({
        hint: "Link da branch ou GTM",
        tagName: "INPUT",
        inputType: "text",
        hasSendControl: false,
      }),
    ).toBe(false);
  });

  it("blocks description Quill even as a generic contenteditable", () => {
    expect(
      shouldBindAsCommentComposer({
        hint: "Digite aqui os detalhes da tarefa",
        tagName: "DIV",
        hasSendControl: false,
      }),
    ).toBe(false);
  });

  it("blocks Link da branch ou GTM textarea even with nearby send noise", () => {
    expect(
      shouldBindAsCommentComposer({
        hint: "Adicionar Link da branch ou GTM",
        tagName: "TEXTAREA",
        hasSendControl: true,
      }),
    ).toBe(false);
  });

  it("accepts the comment / client-chat message composer", () => {
    expect(
      shouldBindAsCommentComposer({
        hint: "Digite uma mensagem...",
        tagName: "DIV",
        hasSendControl: false,
      }),
    ).toBe(true);
    expect(
      shouldBindAsCommentComposer({
        hint: "Escreva um comentário",
        tagName: "TEXTAREA",
        hasSendControl: true,
      }),
    ).toBe(true);
  });

  it("rejects unlabeled editors without a comment send control", () => {
    expect(
      shouldBindAsCommentComposer({
        hint: "",
        tagName: "DIV",
        hasSendControl: false,
      }),
    ).toBe(false);
    expect(
      shouldBindAsCommentComposer({
        hint: "",
        tagName: "TEXTAREA",
        hasSendControl: false,
      }),
    ).toBe(false);
  });

  it("rejects unlabeled single-line inputs even with a nearby send control", () => {
    expect(
      shouldBindAsCommentComposer({
        hint: "",
        tagName: "INPUT",
        inputType: "text",
        hasSendControl: false,
      }),
    ).toBe(false);
    expect(
      shouldBindAsCommentComposer({
        hint: "",
        tagName: "INPUT",
        inputType: "text",
        hasSendControl: true,
      }),
    ).toBe(false);
  });
});

describe("shouldHarvestUnhintedFields", () => {
  it("never falls back to longest-text-wins across random fields", () => {
    expect(shouldHarvestUnhintedFields()).toBe(false);
  });
});

describe("isCommentHint", () => {
  it("detects comment placeholders", () => {
    expect(isCommentHint("Escreva um comentário")).toBe(true);
    expect(isCommentHint("Digite uma mensagem...")).toBe(true);
    expect(isCommentHint("Link da branch")).toBe(false);
  });
});
