# Guia de uso — Autosave de comentário Runrun.it

Extensão Chrome Manifest V3. O rascunho do **comentário novo** da task fica em `chrome.storage.local`. Não usa a API Runrun.it nem arquivo no disco.

## Instalar (descompactada)

1. `npm install` e `npm run build`
2. Abra `chrome://extensions`
3. Ative o modo desenvolvedor
4. Carregar sem compactação → pasta `dist/`

## Configurar

Clique no ícone da extensão. A extensão vem ligada. O TTL default é 24 horas (unidade Horas). Altere o número e a unidade se quiser, depois **Salvar**.

![Popup de configuração](./images/popup-config.png)

## Restaurar

Abra uma task (`https://runrun.it/pt-BR/tasks/{id}`), escreva o comentário, atualize a página. Com o campo vazio, o texto volta sozinho.

![Rascunho restaurado no composer](./images/rascunho-restaurado.png)

Se o campo já tiver outro texto, use **Restaurar rascunho** no banner.

## Depois de publicar

Quando o comentário entra e o composer esvazia, o rascunho some. Se o envio falhar e o texto continuar no campo, o rascunho permanece.

![Comentário publicado sem rascunho](./images/comentario-publicado.png)

As imagens de restauração e publicação usam o fixture em `docs/fixtures/task-mock.html` (sessão real do Runrun.it não estava disponível neste ambiente). Confira o mesmo fluxo na task logada com [docs/qa-checklist.md](./qa-checklist.md).

## Limites da v1

- Só comentário novo (não reply, não descrição)
- Texto puro (sem formatação rica)
- Duas abas da mesma task: a última escrita vence
- Se o Runrun.it mudar o composer, o popup avisa que o campo não foi encontrado
