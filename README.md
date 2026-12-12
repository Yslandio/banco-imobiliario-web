# 🏙️ Banco Imobiliário Web

Jogo web 3D estilo Banco Imobiliário com **cidades brasileiras clássicas** (Av. Paulista,
Copacabana, Ipanema, Leblon…), arte low-poly 100% original e marca própria.
Jogável **offline** em hotseat (2–4 jogadores + bots com personalidades), com foco em
desktop e mobile/tablet.

> Status: **Fase 3 do roadmap** — engine de regras completo e testado, tabuleiro 3D,
> core jogável com HUD, bots e animações. Multiplayer online é fase futura (Fase 6).

## ✨ Funcionalidades

- Tabuleiro de **40 casas** fiel ao Banco Imobiliário Estrela, com ruas brasileiras e
  valores do repositório de referência ([`research/`](#-estrutura-do-projeto))
- **2–4 jogadores**: humanos em hotseat e/ou bots com 3 personalidades
  (😈 agressivo, 🛒 comprador, 🐖 econômico)
- Compra de propriedades e companhias, alugéis, **casas e hotéis** com regra de
  equilíbrio do grupo de cor
- **Hipoteca**, fiança da cadeia, Restituição/Imposto de Renda, Pró-labore ao passar o Início
- **32 cartas Sorte/Revés**, incluindo habeas corpus e compra livre
- **Negociação simples** entre jogadores/bots + falência com ordem de liquidação
- 3 modos de vitória: **clássico** (último não-falido), **3 grupos de cor**,
  **todas as companhias**; opção de limite de rodadas com maior fortuna
- Cena 3D isometric (react-three-fiber): peões chibi, dados 3D, prédios que crescem
  na cor do dono, cenário central brasileiro
- HUD 2D responsivo: painéis de jogadores, modais de compra/carta/título, portfólio,
  log da partida, tutorial de regras e configurações de qualidade gráfica
- **Determinístico por seed**: a mesma seed reproduz a mesma partida (útil para
  replays e, no futuro, servidor autoritativo)

## 🛠️ Stack

| Camada | Tecnologias |
|---|---|
| Engine | TypeScript puro (sem dependências), Vitest |
| Apresentação | Vite 5, React 18, react-three-fiber/drei/postprocessing, Three.js, Zustand, Tailwind CSS |
| Testes | Vitest (regras, fuzz, bots, store, driver de turno, textos de evento) |
| Monorepo | npm workspaces (`packages/*`, `apps/*`) |

## 🚀 Começando

Pré-requisito: **Node.js 18+** e npm.

```bash
# instalar dependências (workspaces)
npm install

# desenvolvimento (abre o jogo em http://localhost:5173)
npm run dev

# build de produção
npm run build

# pré-visualizar o build
npm run preview -w @bi/web

# todos os testes (engine + web)
npm test

# modo watch dos testes
npm run test:watch

# verificação de tipos (engine + web)
npm run typecheck
```

## 📁 Estrutura do projeto

```
banco-imobiliario-web/
├── apps/
│   └── web/                  # @bi/web — camada de apresentação
│       └── src/
│           ├── scene/        # cena 3D: tabuleiro, peões, dados, cidade, céu
│           ├── hud/          # HUD 2D: painéis, modais, textos de eventos
│           ├── store/        # estado global (Zustand) + preferências de setup
│           ├── bots/         # decisões dos bots (camada de UI)
│           ├── hooks/        # driver de turno (motor de animações)
│           └── audio/        # efeitos sonoros
├── packages/
│   └── engine/               # @bi/engine — regras puras e determinísticas
│       ├── src/              # board, cards, game, rng, types, constants
│       └── test/             # testes de regras, fuzz e RNG
├── research/
│   └── amanda-azevedo/       # repo de referência (Java) usado para alinhar
│                             # valores do tabuleiro e cartas — fora do build
├── PLANO.md                  # documento de planejamento do projeto
└── package.json              # workspaces + scripts raiz
```

## 🧠 Arquitetura

### Engine (`packages/engine`)

Regras **puras e determinísticas**, sem UI e sem I/O:

- `createGame(setup, config)` → cria o estado inicial da partida (seed opcional)
- `applyAction(prev, action)` → aplica uma ação e devolve `{ state, events }`
- Dinheiro como **inteiros em milhares**: Leblon custa `100` = $100.000;
  saldo inicial padrão `1500`

Ações (`GameAction`): `ROLL`, `BUY`, `DECLINE`, `BUY_FROM_PLAYER`, `BUILD`,
`SELL_BUILDING`, `MORTGAGE`, `UNMORTGAGE`, `PAY_JAIL_FINE`, `USE_JAIL_CARD`,
`DECLARE_BANKRUPTCY`, `END_TURN`, `MATCH_TIMEOUT`.

Cada ação emite **eventos** (`GameEvent`: `dice_rolled`, `player_moved`, `payment`,
`card_drawn`, `bankrupt`…) que a camada web converte em **fila de animação
sequencial** (dados → pulo do peão → carta → dinheiro), com opção de pular animações.

### Apresentação (`apps/web`)

- **Cena 3D** (R3F): tabuleiro, peões chibi, dados com tumble, prédios que crescem
  em tempo real na cor do dono, câmera orbitável, cenário central low-poly
- **HUD** (React + Tailwind): portfólio clicável, modais de decisão, log, tutorial
- **Zustand** como estado da partida + fila de animações do driver de turno
- **Bots** decidem ações no turno (compra, construção, hipoteca, fiança) conforme a
  personalidade; o engine só replica o resultado

## 🎲 Regras (resumo)

- 2 dados; **duplas** permitem jogar de novo; 3 duplas seguidas → cadeia
- Propriedade sem dono → compra; com dono → paga aluguel (companhias: dados ×
  multiplicador; grupo completo → dobra)
- Grupo de cor completo → construção de casas; **regra de equilíbrio** (todas as
  casas do grupo sobem juntas); 4 casas → hotel
- Hipoteca: recebe 50% do valor; resgate = valor + 20% de juros; sem aluguel
  enquanto hipotecada
- Falência: vender construções → hipotecar → negociar; se não paga, sai do jogo

Detalhes completos em [`PLANO.md`](./PLANO.md) e no tutorial embutido no jogo
(botão de regras na tela inicial).

## 🧪 Testes

```bash
npm test                      # engine + web
npm run test -w @bi/engine    # só engine (regras, fuzz, RNG, board)
npm run test -w @bi/web       # só web (bots, store, driver, eventText)
```

A suíte inclui **testes de fuzz** (partidas inteiras geradas aleatoriamente,
validando invariantes contábeis — dinheiro nunca some nem aparece do nada).

## 🗺️ Roadmap

1. ✅ **Engine + testes** — regras completas, determinísticas
2. ✅ **Tabuleiro 3D** — board, casas, câmera, luz
3. ✅ **Core jogável** — peões, dados, resolução de casas, HUD, modais, bots
4. 🔜 **Polimento** — animações ricas, áudio, câmera cinematográfica
5. 🔜 **Negociação + leilão + tutorial**
6. 🔮 *(futuro)* **Online** (Colyseus), cosméticos, replays com seed

## 📚 Referências e créditos

- **Regras de referência:** Banco Imobiliário Estrela (layout/nomes de ruas são
  domínio público; arte e marca da Estrela **não** são reproduzidas)
- **Dados do tabuleiro e cartas:** repositório de referência de Amanda Azevedo
  (`research/amanda-azevedo/`), usado apenas como fonte de valores
- **Inspiração de UX/visual:** Business Tour (isometric low-poly, game feel mobile
  casual) com identidade própria

## ⚠️ Nota de propriedade intelectual

Este projeto usa **arte, nomes e marca originais**. Ruas brasileiras são de domínio
público; o layout, a arte e a marca do jogo original pertencem à Estrela e não são
utilizados.