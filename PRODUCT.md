# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Público principal: recrutadores e possíveis clientes que avaliam o Arena Pass como trabalho de portfólio. Percorrem o
site para julgar a qualidade e precisam entender e concluir o fluxo sem explicação. Dentro da ficção do produto, quem
navega é um torcedor escolhendo jogo, setor e lugar.

Computador e celular têm a mesma importância.

## Product Purpose

Plataforma demonstrativa de venda de ingressos de futebol com estádio 3D interativo. Sucesso: a pessoa avaliadora sai
com uma boa impressão do trabalho depois de percorrer do jogo ao ingresso confirmado.

## Positioning

A escolha do lugar acontece dentro de um estádio 3D gerado por código: a pessoa vê onde vai sentar, o que está ocupado
e a vista do campo a partir do assento.

## Operating Context

Fluxo: agenda de jogos → página do jogo ou estádio 3D → setor → assentos (no 3D ou no mapa) → resumo → confirmação →
Meus ingressos. Há ainda as páginas Dia de jogo e Sócio. Publicado no GitHub Pages.

## Capabilities and Constraints

- Nenhuma venda, cadastro ou pagamento real. Clubes, estádio, preços, disponibilidade, portões, planos e resultados
  são fictícios e devem continuar identificados assim.
- Pedidos e plano de sócio ficam só no navegador; a compra em andamento vale enquanto a aba estiver aberta.
- React, Vite, Three.js (React Three Fiber) e Zustand, sem servidor.
- Precisa continuar utilizável em aparelhos modestos e sem WebGL.

## Brand Commitments

Nome Arena Pass; estádio Arena Horizonte; mandante Aurora FC. Textos em português do Brasil. Preservar a identidade e
as funcionalidades atuais ao melhorar o site.

## Evidence on Hand

Dados fictícios em `src/data/`. Não há depoimentos, clientes, métricas nem fotografias, e nada disso deve ser inventado.

## Product Principles

1. A demonstração nunca pode ser confundida com uma venda real.
2. O 3D serve à decisão do lugar; tudo o que ele oferece precisa de um caminho alternativo sem ele.
3. Quem avalia deve conseguir concluir o fluxo sem instruções, no computador ou no celular.
4. Qualidade visual não pode custar desempenho em aparelhos modestos.

## Accessibility & Inclusion

Manter contraste legível, uso por teclado, respeito a movimento reduzido e alternativa ao 3D.
