---
title: Spike do composer de comentário
date: 12-11-2026
---

# Spike — URL, composer e publish

Sessão autenticada no app **não estava disponível** neste ambiente (marketing em `https://runrun.it/en-US` redireciona para login). Os pontos abaixo são o contrato usado pela v1, alinhados à API pública e ao path documentado em `docs/API` (`url`: `.../pt-BR/tasks/1696`).

## Host

- Origem do app: `https://runrun.it`
- Locale no path: `pt-BR`, `en-US`, `en-GB`, `es` (e variantes `xx-YY`)
- Content script e `host_permissions`: `https://runrun.it/*`

## Task id

Padrão: `/{locale}/tasks/{id}` onde `id` é numérico.

Exemplos:

- `https://runrun.it/pt-BR/tasks/1696`
- `https://runrun.it/en-US/tasks/1696`

Query e hash depois do id são ignorados. Sem match no pathname: a extensão **não grava e não restaura**.

## Composer (comentário novo)

Candidatos pontuados (placeholder/aria de comentário, botão Comentar, posição baixa na tela). Inclui `textarea`, `[role=textbox]`, ProseMirror/Quill/Draft e shadow DOM. Não usa `class*=thread` como filtro de reply (isso excluía o composer do chat). Reply só sai com testid/aria de reply. Descrição da task é excluída.

1. `[data-testid="task-comment-composer"]`
2. `[data-testid="comment-input"]`
3. `[data-testid="new-comment"] [contenteditable="true"]`
4. `form[class*="comment"] textarea`
5. `.task-chat [contenteditable="true"]`
6. `[contenteditable="true"]` no painel de comentários (`[class*="comment"]`)

Leitura: `value` em `textarea`/`input`; `innerText` em `contenteditable`.  
Escrita: os mesmos campos + evento `input`. **Nunca** `innerHTML`.

Se nenhum seletor casar: não grava, não quebra a página, e `runtimeStatus.composerFound = false` para o popup.

## Publish confirmado

1. Clique (ou submit) no controle de envio próximo ao composer (botão `type=submit`, texto/aria Coment|Comment|Enviar|Send|Publicar).
2. Em seguida o composer fica **vazio**.

Só então o rascunho é apagado e o debounce cancelado. Se o texto permanecer (request falhou ou validação), o rascunho continua.

A API `POST /api/v1.0/tasks/:task_id/comments` **não** é chamada pela extensão.

## SPA

Troca de task sem reload: `pathname` muda para outro `/tasks/{id}`. O content script compara o id a cada 400 ms, faz flush da task anterior e carrega a nova.
