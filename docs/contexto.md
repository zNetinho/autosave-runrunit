---
title: Contexto da aplicação  
description: Este documento reune o contexto para desenvolvimento da extensão do Chrome para o site Runrunit
date: 12-11-2026
author: Netinho
---

# Auto save de descrição do Runrunit

## **Objetivo**:
A extensão nasce com um objetivo de auxiliar os usuários a não perderem um comentário escrito na task, hoje um clique fora ou atualizar a página pode fazer com que o usuário perca todo o comentário digitado, tendo que refazer tudo novamente.

## **Como fazer**: 
A Extensão precisa ter uma interface de configuração, onde oferece configuração individual para cada usuário as configurações informam por quantos dias, horas o conteúdo fica salvo, como ele deseja armazenar.  
O Armazenamento deve ser baseado no ID da task para facilitar a identificação e recuperação do valor, e a extensão precisa ser ativada nas configurações (uma vez apenas, e vem ativa por _Default_).  

## **Essencial**:  
- Toda aplicação precisa ser documentada, cada passo e implementação, um guia de uso com a configuração exibido por imagens.
- A implementação é uma extensão do Google Chrome então verifique e busque realizar a implementação seguindo [regras e guia](https://developer.chrome.com/docs/extensions?hl=pt-br)
- [API do Runrunit](./API/)