# Design: preservar formatação rica no autosave de comentários

**Date:** 2026-12-03  
**Repo:** autosave-runrunit  
**Status:** approved in chat (data model + I/O); awaiting written-spec review

## Problem

A extensão grava e restaura só texto puro (`innerText` / `insertText`). Ao recuperar o rascunho:

- links `http://` / `https://` podem sumir por completo ou voltar sem `href` (não clicáveis);
- negrito, quebras de linha, espaçamentos e outras marcações do contenteditable também se perdem.

Causa raiz: `readComposer` / `writeComposer` em `src/content/composer.ts` e o campo único `Draft.text` em `src/lib/draft.ts`. O spike (`docs/spike-composer.md`) documentava “nunca `innerHTML`” — aqui o HTML entra só via canal sanitizado.

## Goal / success criteria

1. Após digitar/colar/inserir conteúdo rico no composer e restaurar o rascunho (reload ou troca de task e volta), **links com href http(s) permanecem clicáveis**.
2. Negrito, quebras de linha, espaçamentos e estrutura básica (parágrafos, listas quando o editor as gerar) sobrevivem ao ciclo save → restore.
3. Drafts antigos (só `text`) continuam restaurando como plain text.
4. Sem XSS: restore nunca aplica HTML cru do storage sem sanitize.
5. `textarea`/`input` continuam no fluxo plain-text atual.
6. Testes cobrem serialize/sanitize/buildDraft com HTML.

## Non-goals

- Integração com APIs internas do ProseMirror/Quill/Draft.
- Autosave da descrição da task ou replies.
- Mudança de UI do popup além do necessário (popup pode seguir mostrando contagem/`text`).
- Garantir 100% de fidelidade visual byte-a-byte com o DOM original do Runrun.it (allowlist pode remover tags/atributos desconhecidos).

## Approach

**HTML + texto no draft** (não Markdown, não API do editor).

| Opção | Prós | Contras |
|-------|------|---------|
| **HTML + text (escolhida)** | Fiel ao DOM; mudança localizada | Precisa sanitize |
| Markdown | Storage legível | Perde fidelidade; conversão frágil |
| API do editor | Ideal se o editor for fixo | Frágil sem spike autenticado |

## Data model

```ts
type Draft = {
  taskId: string;
  field: "comment";
  text: string;   // plain: conflito, empty, tamanho UI, drafts legados
  html?: string;  // markup rico; ausente = restaurar só text
  updatedAt: number;
  expiresAt: number;
};
```

- `MAX_DRAFT_BYTES` aplica-se ao **maior** entre `byteLengthUtf8(text)` e `byteLengthUtf8(html ?? "")`.
- `isDraftRecord`: `html` opcional; se presente, deve ser `string`.
- `shouldRestore` / `fieldHasConflict` / empty usam **apenas** `text` (comportamento atual).
- `buildDraft(taskId, text, ttlMs, now, html?)`: se `html` vazio/igual a texto sem markup útil, pode omitir `html` para economizar storage.

## Architecture / components

```
composer (DOM)
  readComposerRich() → { text, html? }
  writeComposerRich(el, { text, html? })
        │
        ▼
content/index flush / restore
        │
        ▼
buildDraft / Draft { text, html? }
        │
        ▼
chrome.storage.local (inalterado além do shape do registro)
```

### Leitura

- `textarea` / `input`: `{ text: value }` sem `html`.
- `contenteditable`: `text` = `innerText` (normalização NBSP/`\r` como hoje); `html` = `innerHTML` do editable mais profundo.
- Placeholder: se `text` === placeholder, retornar vazio (como hoje) e sem `html`.
- `harvestTypedComment` passa a retornar `{ el, text, html? }`.
- `keyBuffer` permanece plain-text fallback; se o harvest DOM tiver `text`, ele vence (já é o caso).

### Escrita

1. Sem `html` → fluxo atual (`value` / `insertText` / `textContent`).
2. Com `html`:
   - `sanitizeCommentHtml(html)` (allowlist);
   - focar o editable;
   - preferir `document.execCommand("insertHTML", …)` após selecionar todo o conteúdo; se falhar, substituir children com DOM criado a partir do HTML sanitizado (via `DOMParser` + append de nós, **não** `innerHTML = raw`);
   - disparar `input` (bubbles) para o app reagir.

### Sanitize (allowlist)

**Tags permitidas:** `a`, `b`, `strong`, `i`, `em`, `u`, `br`, `p`, `div`, `ul`, `ol`, `li`, `span`.

**Atributos:**

- `a`: só `href` com esquema `http:` ou `https:` (rejeitar `javascript:`, `data:`, etc.); opcionalmente forçar `rel="noopener noreferrer"` se `target` for mantido — na v1 **não** preservar `target`/`onclick`/handlers.
- Demais tags: sem atributos (strip), exceto talvez `class` se necessário para o editor — **v1: strip all attrs** fora de `href` em `a`, para reduzir superfície.

Nós/tags fora da allowlist: unwrap (manter children) ou remover se vazios. `script`, `iframe`, `img`, `object`, `style`, event handlers: sempre removidos.

Implementação: `src/lib/sanitize-html.ts` usando `DOMParser` (browser no content script). Vitest hoje roda em `environment: "node"` — **adicionar `happy-dom`** como devDependency e configurar `environment: "happy-dom"` (global ou só nos testes do sanitizer) para exercitar o mesmo código.

### Integração no content script

- `flush`: `buildDraft(..., harvested.html)`.
- `restoreIfNeeded` / banner: `writeComposer(composer, draft.text, draft.html)`.
- Assinatura sugerida: `writeComposer(el, text, html?: string)` para diff mínimo, ou `writeComposer(el, payload)`.

### Storage / migração

- Sem migration job: registros antigos sem `html` são válidos.
- `purgeExpired` / index inalterados.

## Error handling

- HTML sanitizado vazio mas `text` não vazio → restaurar plain `text`.
- `too_large` se text **ou** html estourar o teto.
- Falha de `insertHTML` → fallback DOM sanitizado; se ainda falhar → plain `text` (melhor que corromper o composer).
- Composer sumindo mid-restore: mesmo comportamento atual (próximo poll tenta de novo).

## Testing

1. Unit: `isSafeHttpUrl` — aceita http(s), rejeita javascript/data/vazio.
2. Unit: `sanitizeCommentHtml` — preserva `<a href="https://x">`, remove `onclick`/`javascript:`, unwrap `script`.
3. Unit: `buildDraft` com `html`; legado sem `html`; `too_large` no html.
4. Unit: `isDraftRecord` aceita com/sem `html`.
5. Manual (QA): colar URL, negrito, Enter/espaços → F5 → conferir restore; draft antigo plain ainda funciona.

Atualizar `docs/spike-composer.md` / checklist QA: leitura/escrita passam a incluir HTML sanitizado.

## Files likely touched

- `src/lib/draft.ts` — tipo + `buildDraft` + `isDraftRecord`
- `src/lib/draft.test.ts` — casos novos
- `src/lib/sanitize-html.ts` (+ testes) — novo
- `src/content/composer.ts` — read/write ricos
- `src/content/index.ts` — flush/restore
- `docs/spike-composer.md`, `docs/qa-checklist.md` — contrato

## Open decisions (resolved in chat)

| Topic | Decision |
|-------|----------|
| Escopo de formatação | Preservar HTML rico o máximo possível (allowlist) |
| Sintoma de links | Pode ser perda total da URL **ou** perda só do href |
| Abordagem | HTML + text, não Markdown |
| Segurança | Sanitize na restore; sem `innerHTML` cru |
