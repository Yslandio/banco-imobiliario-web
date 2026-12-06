import type { Card } from './types';

/**
 * Baralho Sorte/Revés — 31 cartas fiéis ao arquivo
 * `cartasDeSorteOuReves.txt` do repo de referência (formato texto%acao%valor).
 *
 * Ações:
 * - pague X ......... paga X ao banco
 * - presente/receba/recebe X ......... recebe X do banco
 * - seLivraDaprisao . cartão "habeas corpus", fica com o jogador
 * - vaiParaPrisao ... vai para a cadeia sem passar pelo Início
 * - inicio .......... volta ao Ponto de Partida (recebe pró-labore)
 * - dados ........... jogue os dados novamente (rolagem extra)
 * - sorteOuReves X .. tira 2 dados: soma par => recebe X, ímpar => paga X
 */
export const CARDS: readonly Card[] = [
  { id: 0, text: 'Sua empresa foi multada por poluir demais.', action: { kind: 'pay', amount: 200 } },
  { id: 1, text: 'O dia do seu casamento chegou, receba os presentes.', action: { kind: 'receive', amount: 50 } },
  { id: 2, text: 'Reformou sua casa.', action: { kind: 'pay', amount: 50 } },
  { id: 3, text: 'Seu livro será publicado por uma grande editora.', action: { kind: 'receive', amount: 50 } },
  {
    id: 4,
    text: 'Utilize este cartão para se livrar da prisão.',
    action: { kind: 'jail_card' },
  },
  { id: 5, text: 'Vá para a prisão.', action: { kind: 'go_to_jail' } },
  { id: 6, text: 'Vá até o início.', action: { kind: 'go_to_start' } },
  { id: 7, text: 'Suas ações na bolsa de valores estão em alta.', action: { kind: 'receive', amount: 100 } },
  {
    id: 8,
    text: 'Você vai começar um curso de MBA e ganhou um bom desconto para pagamento à vista.',
    action: { kind: 'pay', amount: 20 },
  },
  { id: 9, text: 'Férias com a família.', action: { kind: 'pay', amount: 20 } },
  {
    id: 10,
    text: 'Recebeu o prêmio de profissional do ano e ganhou um carro.',
    action: { kind: 'receive', amount: 10 },
  },
  { id: 11, text: 'Jogue os dados novamente.', action: { kind: 'roll_again' } },
  {
    id: 12,
    text: 'Sua empresa irá patrocinar uma expedição à Antártida.',
    action: { kind: 'pay', amount: 50 },
  },
  {
    id: 13,
    text: 'Vendeu a parte de sua empresa para um investidor.',
    action: { kind: 'receive', amount: 75 },
  },
  { id: 14, text: 'Apostou no cavalo azarão e ganhou.', action: { kind: 'receive', amount: 100 } },
  { id: 15, text: 'A falta de chuva prejudicou a colheita.', action: { kind: 'pay', amount: 45 } },
  { id: 16, text: 'Recebeu uma herança inesperada.', action: { kind: 'receive', amount: 75 } },
  { id: 17, text: 'Seu filho decidiu fazer intercâmbio.', action: { kind: 'pay', amount: 20 } },
  {
    id: 18,
    text: 'Sua casa será desapropriada para a construção de um metrô e ganhará uma gorda indenização.',
    action: { kind: 'receive', amount: 60 },
  },
  { id: 19, text: 'Venceu licitação para grande obra.', action: { kind: 'receive', amount: 150 } },
  { id: 20, text: 'Seu iate afundou, mas você tinha seguro!', action: { kind: 'receive', amount: 25 } },
  { id: 21, text: 'Seus funcionários entraram em greve.', action: { kind: 'pay', amount: 30 } },
  { id: 22, text: 'Comprou obra de arte falsificada.', action: { kind: 'pay', amount: 22 } },
  { id: 23, text: 'Seu jatinho precisa de manutenção.', action: { kind: 'pay', amount: 9 } },
  { id: 24, text: 'Renovou a frota de carros da sua empresa.', action: { kind: 'pay', amount: 100 } },
  { id: 25, text: 'Ganhou sozinho na loteria.', action: { kind: 'receive', amount: 80 } },
  { id: 26, text: 'Atualizou os computadores da sua empresa.', action: { kind: 'pay', amount: 30 } },
  {
    id: 27,
    text: 'Um navio afundou com suas mercadorias (não tinha seguro).',
    action: { kind: 'pay', amount: 40 },
  },
  {
    id: 28,
    text: 'Produção de leite de suas fazendas ficou abaixo da expectativa.',
    action: { kind: 'pay', amount: 60 },
  },
  {
    id: 29,
    text: 'Tirou primeiro lugar no torneio de golfe.',
    action: { kind: 'receive', amount: 100 },
  },
  {
    id: 30,
    text: 'Sorte: tirou o número par da soma dos dados. Revés: caso contrário.',
    action: { kind: 'luck_or_reverse', amount: 100 },
  },
];

export const DECK_SIZE = CARDS.length;