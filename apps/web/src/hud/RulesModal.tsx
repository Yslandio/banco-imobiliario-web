// ---------------------------------------------------------------------------
// Modal de regras — compartilhado entre a tela inicial (SetupScreen) e o HUD
// durante a partida. Conteúdo único para evitar drift entre os dois pontos.
// ---------------------------------------------------------------------------

export function RulesModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="panel-game max-h-[85vh] w-full max-w-xl overflow-y-auto p-5"
        style={{ color: 'var(--ink)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-xl font-black">📖 Regras</h2>
          <button className="modal-x" onClick={onClose} aria-label="Fechar regras" title="Fechar">
            ✕
          </button>
        </div>
        <div className="mt-3 space-y-3 text-sm" style={{ color: 'var(--ink-soft)' }}>
          <section>
            <h3 className="font-black" style={{ color: 'var(--ink)' }}>🎲 Seu turno</h3>
            <p>
              Role os dois dados e ande pelo tabuleiro. Ao passar (ou parar) no Início,
              receba o pró-labore. Duplo permite rolar de novo — mas <b>3 duplas seguidas
              mandam você para a cadeia</b> (sem andar e sem receber o pró-labore).
              Na cadeia, pague fiança, use carta ou tente um duplo (3 tentativas).
            </p>
          </section>
          <section>
            <h3 className="font-black" style={{ color: 'var(--ink)' }}>🏷️ Comprar terrenos</h3>
            <p>
              Territórios sem dono podem ser comprados pelo preço listado. Se preferir,
              passe — o terreno continua à venda para os próximos jogadores.
            </p>
          </section>
          <section>
            <h3 className="font-black" style={{ color: 'var(--ink)' }}>💸 Aluguel</h3>
            <p>
              Ao cair em terreno de outro jogador, você paga o aluguel. Terreno hipotecado
              não cobra aluguel. Aluguel cresce com casas e hotel — e grupos completos
              dobram o aluguel dos terrenos sem construção.
            </p>
          </section>
          <section>
            <h3 className="font-black" style={{ color: 'var(--ink)' }}>🏢 Companhias</h3>
            <p>
              O aluguel da companhia é o <b>valor dos seus dados × o multiplicador</b> da casa
              (quem cai paga entre 4× e 10× a rolagem). Quem possuir <b>as 6 companhias</b> cobra
              o dobro. Também valem para a vitória no modo <b>Mogno</b>.
            </p>
          </section>
          <section>
            <h3 className="font-black" style={{ color: 'var(--ink)' }}>🏦 Hipoteca</h3>
            <p>
              Precisando de dinheiro, você pode hipotecar um terreno (sem construções no grupo)
              e receber <b>metade do preço</b>. Para resgatar, paga o valor da hipoteca
              <b> + 20% de juros</b>. Terreno hipotecado não cobra aluguel.
            </p>
          </section>
          <section>
            <h3 className="font-black" style={{ color: 'var(--ink)' }}>🃏 Casas especiais</h3>
            <p>
              • <b>Início</b>: receba $200 ao passar ou parar;
              <br />• <b>Sorte</b> (casas roxas): compre uma carta com efeitos bons ou ruins
              (ganhar/perder dinheiro, voltar ao Início, ir para a cadeia, rolar de novo…);
              <br />• <b>Imposto de Renda</b>: pague $200;
              <br />• <b>Lucros e Dividendos</b>: receba $200;
              <br />• <b>Parada Livre</b>: descanse, nada acontece;
              <br />• <b>Vá para a Cadeia</b>: vá imediatamente, sem passar pelo Início.
            </p>
          </section>
          <section>
            <h3 className="font-black" style={{ color: 'var(--ink)' }}>⛓️ Cadeia</h3>
            <p>
              Na cadeia você pode pagar <b>$50 de fiança</b>, usar o cartão
              <b> "Se livrar da prisão"</b> ou tentar um duplo em até <b>3 turnos</b>. Se não
              conseguir, paga a fiança à força e sai no valor dos dados. O cartão é preservado
              para reuso.
            </p>
          </section>
          <section>
            <h3 className="font-black" style={{ color: 'var(--ink)' }}>🤝 Comprar de outro jogador</h3>
            <p>
              Caindo em terreno de adversário, o aluguel é cobrado
              <b> automaticamente</b> na pouso. Depois, você ainda pode comprar
              o terreno dele por <b>2× o preço listado</b>. A compra demole
              todas as construções <b>sem compensação</b> (casas e hotéis voltam
              ao banco) — o terreno muda de dono vazio.
            </p>
          </section>
          <section>
            <h3 className="font-black" style={{ color: 'var(--ink)' }}>🏗️ Construir</h3>
            <p>
              Você só pode construir <b>pisando no terreno</b> (na posição em que ele terminou).
              Casas podem ser construídas mesmo sem o grupo completo; o <b>hotel exige o grupo
              de cor completo</b>. Respeite o equilíbrio do grupo (construir/hipotecar primeiro
              nos terrenos de menor nível). Vender construções e hipotecar não exige posição.
              <br />O banco tem estoque limitado: <b>32 casas e 12 hotéis</b> — quando acaba,
              ninguém consegue construir mais (corrida aos hotéis!).
            </p>
          </section>
          <section>
            <h3 className="font-black" style={{ color: 'var(--ink)' }}>💀 Falência</h3>
            <p>
              Se você não puder pagar (aluguel, fiança, carta…), o jogo <b>liquida seus bens
              automaticamente</b>: vende construções pela metade e hipoteca terrenos até dar
              dinheiro. Se ainda assim faltar, você <b>fale</b>: tudo vai para o credor
              (construções viram a metade do valor em dinheiro para ele) e você está fora da
              partida.
            </p>
          </section>
          <section>
            <h3 className="font-black" style={{ color: 'var(--ink)' }}>🏆 Fim de jogo</h3>
            <p>
              As condições de vitória são combinadas no início da partida (pode marcar várias):
              <br />• <b>Clássico</b>: vence quem deixar os adversários falidos;
              <br />• <b>Impérios</b>: vence na hora quem completar <b>3 grupos de cor</b>;
              <br />• <b>Mogno</b>: vence na hora quem comprar <b>todas as companhias</b>.
              <br />Se a partida tiver duração limitada (Rápida/Relâmpago), quando o
              relógio zerar vence quem tiver a <b>maior fortuna</b> (dinheiro + bens).
              <br />A falência dos rivais continua vencendo em qualquer modo. Cada turno
              tem um tempo limite escolhido na criação da partida (ou sem limite);
              ao zerar, a ação padrão é executada automaticamente.
            </p>
          </section>
        </div>
        <button className="btn-game btn-paper mt-4 w-full" onClick={onClose}>
          Fechar
        </button>
      </div>
    </div>
  );
}