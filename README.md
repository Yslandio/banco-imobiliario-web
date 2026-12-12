# 🏙️ Banco Imobiliário Web

Jogo web 3D estilo Banco Imobiliário com **cidades brasileiras clássicas** (Av. Paulista,
Copacabana, Ipanema, Leblon…), arte low-poly 100% original e marca própria. Jogável
**offline** em hotseat (2–4 jogadores + bots com personalidades) e **online** em salas
privadas via Colyseus, com foco em desktop e mobile/tablet.

> Status: **Fases 1–4 concluídas + multiplayer online** — engine de regras completo e
> testado, tabuleiro 3D, core jogável com HUD, bots e animações, e **jogo online via
> Colyseus** (salas privadas, bots e reconexão). Faltam cosméticos e replays com seed.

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
- **Determinístico por seed**: a mesma seed reproduz a mesma partida (base do servidor
  autoritativo e, no futuro, de replays)
- **Multiplayer online** via Colyseus: salas privadas com código de 5 letras, servidor
  autoritativo, bots na mesa online, reconexão após queda e auto-play por tempo

## 🛠️ Stack

| Camada | Tecnologias |
|---|---|
| Engine | TypeScript puro (sem dependências), Vitest |
| Apresentação | Vite 5, React 18, react-three-fiber/drei/postprocessing, Three.js, Zustand, Tailwind CSS |
| Servidor online | Colyseus (`@colyseus/schema`, `@colyseus/ws-transport`), Express, `@colyseus/sdk` no cliente |
| Testes | Vitest (regras, fuzz, bots, store, driver de turno, textos de evento) |
| Monorepo | npm workspaces (`packages/*`, `apps/*`) |

## 🚀 Começando

Pré-requisito: **Node.js 18+** e npm.

```bash
# instalar dependências (workspaces)
npm install

# desenvolvimento — web (abre o jogo em http://localhost:5173)
npm run dev

# desenvolvimento — servidor online (Colyseus em ws://localhost:2567)
npm run dev:server

# build de produção
npm run build

# pré-visualizar o build
npm run preview -w @bi/web

# todos os testes (engine + bots + web + servidor)
npm test

# modo watch dos testes
npm run test:watch

# verificação de tipos (todos os workspaces)
npm run typecheck
```

> **Para jogar online** rode `npm run dev` **e** `npm run dev:server` (em terminais
> separados). O cliente conecta em `ws://localhost:2567` por padrão; a aba **🌐 Online**
> da tela inicial permite criar/entrar em salas. O modo **🎮 Local** (hotseat + bots)
> funciona só com o web.

### 🌐 Publicar online (túnel ngrok)

O servidor em modo produção serve **o build do web e o Colyseus na mesma porta 2567**,
então um único túnel alcança o jogo inteiro: os amigos abrem o link e conectam
automaticamente (o cliente detecta a origem da página e conecta nela — sem configurar
endpoint).

```bash
# 1) build do web + servidor de produção (interface + Colyseus na porta 2567)
npm run serve

# 2) em outro terminal, exponha a porta pelo ngrok (requer conta grátis)
ngrok http 2567
```

O ngrok mostra uma URL pública (ex.: `https://abc123.ngrok-free.app`). Envie esse link
para os amigos — cada um abre no navegador, usa a aba **🌐 Online** e cria/entra em salas.
WebSocket (`wss://`) passa pelo mesmo túnel automaticamente.

> **Autenticação ngrok (uma única vez):** o ngrok 3.x exige um authtoken gratuito da sua
> conta ([dashboard.ngrok.com](https://dashboard.ngrok.com/get-started/your-authtoken)):
> `ngrok config add-authtoken <SEU_TOKEN>`
>
> Observações: na primeira visita cada jogador vê uma **página de aviso do ngrok** (típica
> do plano free) — basta clicar em *Visit Site*; a URL gratuita muda a cada sessão do ngrok
> (para fixar um domínio, use `ngrok http --domain=<dominio> 2567` num plano com domínio
> reservado); o servidor precisa continuar rodando enquanto a partida estiver em andamento.

## 📁 Estrutura do projeto

```
banco-imobiliario-web/
├── apps/
│   ├── web/                  # @bi/web — camada de apresentação
│   │   └── src/
│   │       ├── scene/        # cena 3D: tabuleiro, peões, dados, cidade, céu
│   │       ├── hud/          # HUD 2D: painéis, modais, textos de eventos
│   │       ├── store/        # estado global (Zustand) + store online
│   │       ├── online/       # lobby online (tela de lobby e painel de setup)
│   │       ├── bots/         # reexporta @bi/bots (decisões dos bots)
│   │       ├── hooks/        # driver de turno (motor de animações)
│   │       └── audio/        # efeitos sonoros
│   └── server/               # @bi/server — servidor autoritativo (Colyseus)
│       └── src/              # GameRoom, state (schema v5), sync, index
├── packages/
│   ├── engine/               # @bi/engine — regras puras e determinísticas
│   │   ├── src/              # board, cards, game, rng, types, constants
│   │   └── test/             # testes de regras, fuzz e RNG
│   ├── protocol/             # @bi/protocol — mensagens e espelho de estado
│   │                         # compartilhados entre cliente e servidor
│   └── bots/                 # @bi/bots — decisões dos bots (local e online)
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

### Servidor online (`apps/server` + `packages/protocol`)

Multiplayer **autoritativo** com Colyseus — o servidor roda o `@bi/engine` e valida cada
ação; o cliente só envia intenções e renderiza o estado sincronizado:

- **`GameRoom`** — uma sala por partida, com código de 5 letras; gerencia lobby, início,
  turno, bots, desconexões e reconexão
- **`state.ts`** — schema **v5** (builder API) que espelha a partida; o cliente lê via
  Reflection do `@colyseus/sdk` (não precisa das classes de schema)
- **`sync.ts`** — `syncGameState` copia o estado do engine → schema; `syncOptions` espelha
  as opções da sala (dinheiro inicial, tempo de turno, condição de vitória…)
- **`packages/protocol`** — tipos compartilhados (`ClientMessage`/`ServerMessage`,
  `RoomOptions`, `toGameState`) usados por cliente e servidor
- **Ritmo** — bots jogam após ~650ms; jogador desconectado tem 15s de graça e depois é
  jogado automaticamente; o turno tem temporizador (`turnSeconds`) e também joga sozinho
  ao expirar, evitando partida travada
- **Reconexão** — quem cai mantém o assento por 120s e retoma pela sessão salva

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
npm test                      # engine + bots + web + server
npm run test -w @bi/engine    # só engine (regras, fuzz, RNG, board)
npm run test -w @bi/bots      # só bots (personalidades e decisões)
npm run test -w @bi/web       # só web (store, driver de turno, eventText)
```

A suíte inclui **testes de fuzz** (partidas inteiras geradas aleatoriamente,
validando invariantes contábeis — dinheiro nunca some nem aparece do nada). O workspace
`@bi/server` ainda não tem testes próprios (o `vitest` roda vazio por ora).

## 🗺️ Roadmap

1. ✅ **Engine + testes** — regras completas, determinísticas
2. ✅ **Tabuleiro 3D** — board, casas, câmera, luz
3. ✅ **Core jogável** — peões, dados, resolução de casas, HUD, modais, bots
4. ✅ **Polimento** — animações ricas, áudio, câmera cinematográfica
5. 🔶 **Negociação + leilão + tutorial** — tutorial de regras e negociação simples (comprar de jogador) prontos; leilão ainda falta
6. 🔶 **Online** — **jogo online via Colyseus pronto** (salas com código, bots, reconexão); cosméticos e replays com seed ficam para depois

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