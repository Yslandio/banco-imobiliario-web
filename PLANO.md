# 🏙️ Plano — Jogo Web estilo Banco Imobiliário

> Documento de planejamento base para o desenvolvimento do jogo.
> Criado em: 06/12/2026 · Status: aprovado (pronto para implementação)

## Decisões
| Item | Escolha |
|---|---|
| Escopo | **Offline primeiro** (hotseat + bots); online na Fase 2 |
| Tema | **Cidades brasileiras clássicas** (Av. Paulista, Copacabana, Ipanema...) com **arte 3D 100% original** e marca própria (evitar IP da Estrela; nomes de ruas são domínio público) |
| Stack | **Vite + TypeScript + React + react-three-fiber/drei/postprocessing + Zustand + Tailwind + Vitest** |
| Plataformas | Desktop e mobile/tablet responsivos, com setting de qualidade gráfica |

## Arquitetura
- **`packages/engine`** — regras puras em TypeScript: estado da partida + eventos → novo estado + fila de efeitos. Testável isoladamente, determinística (seed), pronta para virar servidor autoritativo na fase 2.
- **`apps/web`** — camada de apresentação:
  - Cena 3D (R3F): tabuleiro, peões, dados, casas/hotéis, câmera, iluminação
  - HUD 2D (React): painéis de jogadores, modais de compra/carta/título, portfólio
  - **Fila de animação**: cada resolve de engine vira animação sequencial (dados → pulo do peão → carta → dinheiro), com botão "pular animações"

## Mecânicas implementadas (regras clássicas)
1. Tabuleiro de 40 casas, 2–4 jogadores, dados com duplas (3 duplas → cadeia)
2. Compra de propriedades/companhias com ou sem leilão (modo leilão opcional)
3. Aluguéis, construtoras de casas/hotéis com regra de equilíbrio do grupo de cor
4. Hipoteca, fiança da cadeia, Restituição/Imposto de Renda, Pró-labore ao passar o Início
5. 32 cartas Sorte/Revés (com as especiais: habeas corpus, compra livre etc.)
6. Negociação simples entre jogadores/bots + falência com ordem de liquidação
7. Condição de vitória: último não-falido (+ opção de limite de rodadas com maior fortuna)

### Regras do jogo de referência (Banco Imobiliário Estrela)
- Componentes: tabuleiro de 40 casas, 28 Títulos de Posse (22 propriedades em grupos de cores + 6 companhias), 32 cartas Sorte/Revés, 80 construções (casas/prédios), 2 dados, peões.
- Início: crédito inicial dos jogadores; "Pró-labore" ao passar pelo Início.
- Dados: 2 dados; duplas → joga de novo; 3 duplas seguidas → Cadeia.
- Propriedades: sem dono → compra (ou leilão); com dono → paga aluguel.
- Companhias: aluguel = dados × valor da carta; todas juntas → aluguel dobra.
- Construção: grupo de cor completo → casas; regra de equilíbrio (todas as do grupo sobem juntas); 4 casas → hotel/prédio.
- Hipoteca: empresta ao banco 50%; resgate = valor + 20% juros; sem aluguel enquanto hipotecada.
- Cadeia: paga fiança, tira duplas, ou espera 3 turnos.
- Falência: vender construções → hipotecar → negociar; se não paga, sai do jogo.
- Especiais: Receita Federal / Restituição de Imposto, Parada Livre (Feriado), Sorte/Revés.

### Referências de UX/visual (Business Tour)
- Visual: 3D isometric, low-poly suave, prédios pequenos e brilhantes nas casas, figurinos chibi, centro gramado, céu azul claro, UI "mobile casual" brilhante e saturada, luz ambiente macia.
- Game feel: animações de movimento casa-a-casa, dados 3D com física, câmera que foca a ação, botões grandes.
- Extras copiáveis: bots offline, mesas privadas, tutorial, cosméticos (skins de personagem/dados), seeds de mesa.

## Visual 3D (inspirado no Business Tour, identidade própria)
- Low-poly suave, isometric-ish com câmera orbitável, luz ambiente macia, céu claro
- **Peões chibi** com ID de jogador/cor, animação de pulinho casa-a-casa
- **Dados 3D** com tumble/settle e zoom revelador
- Prédios que **crescem em tempo real** na cor do dono (leitura instantânea)
- Cenário central brasileiro low-poly (montanha estátua/Pão de Açúcar) como assinatura visual
- Modais glosszinhos estilo "mobile casual", partículas de confete em conquistas

## UX
- Tutorial guiado na primeira partida vs. bots
- Bots com 2–3 personalidades (agressivo/comprador/econômico)
- Velocidade de animação ajustável, log da partida, portfólio clicável
- Layout adaptado para toque (botões grandes, HUD colapsável)

## Roadmap por fases
1. **Engine + testes** (regras completas, determinísticas)
2. **Tabuleiro 3D** (board, casas, câmera, luz)
3. **Core jogável** (peões, dados, resolução de casas, HUD, modais, bots simples)
4. **Polimento** (animações ricas, áudio, câmera cinematográfica, qualidade gráfica)
5. **Negociação + leilão + tutorial**
6. **Online com Colyseus** — ✅ jogo online pronto (salas privadas com código, bots, reconexão); cosméticos e replays com seed pendentes

## Riscos e cuidados
- **IP:** usar arte/nomes/marcas originais (ruas brasileiras são de domínio público; o layout/art da Estrela não).
- **Performance 3D em mobile:** modelos low-poly, textura atlas, setting de qualidade.
- **Multiplayer é o item mais caro** — entregar fases 1–5 primeiro e validar a jogabilidade.