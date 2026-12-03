# Checklist manual — Autosave Runrun.it

Carregar `dist/` em `chrome://extensions` (modo desenvolvedor → Carregar sem compactação). Sessão logada em `https://runrun.it/{locale}/tasks/{id}`.

| # | Cenário | Esperado |
|---|---------|----------|
| 1 | Digitar no comentário novo, esperar 500 ms, atualizar a página com o campo vazio | O texto volta |
| 2 | Digitar, clicar fora do composer sem refresh | O texto permanece no campo; o rascunho também está no storage |
| 3 | Digitar na task A, navegar (SPA) para a task B, voltar para A com campo vazio | O rascunho de A restaura; B não recebe o texto de A |
| 4 | Publicar com sucesso (composer esvazia) | A chave `draft:comment:{id}` some |
| 5 | Falha de envio: o texto continua no composer | O rascunho permanece |
| 6 | Campo já preenchido com texto diferente do rascunho | Não sobrescreve; banner “Há um rascunho salvo” |
| 7 | TTL expirado | Não restaura |
| 8 | Toggle desligado no popup, Salvar, digitar | Não grava; debounce pendente não faz flush |
| 9 | Colar texto > 100 KB | Não grava; a página continua utilizável |
| 10 | Popup | Toggle, 24 Horas no default, Salvar persiste ao reabrir |

Composer não encontrado: o popup mostra “campo de comentário não encontrado” e a página não quebra.
