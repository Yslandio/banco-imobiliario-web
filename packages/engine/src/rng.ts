/**
 * PRNG determinístico (mulberry32).
 * O estado vive dentro do GameState, então a partida inteira é reproduzível
 * a partir da semente — essencial para testes e, na Fase 2, para replays/servidor.
 */

/** Avança o estado do RNG e retorna um número em [0, 1). */
export function nextRandom(state: { rngState: number }): number {
  state.rngState = (state.rngState + 0x6d2b79f5) | 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Inteiro em [min, max] (inclusive). */
export function randomInt(state: { rngState: number }, min: number, max: number): number {
  return min + Math.floor(nextRandom(state) * (max - min + 1));
}

/** Rolagem de dadoclassic 1..6. */
export function rollDie(state: { rngState: number }): number {
  return randomInt(state, 1, 6);
}

/** Embaralhamento Fisher–Yates determinístico (in-place). */
export function shuffle<T>(state: { rngState: number }, array: T[]): T[] {
  for (let i = array.length - 1; i > 0; i--) {
    const j = randomInt(state, 0, i);
    const tmp = array[i]!;
    array[i] = array[j]!;
    array[j] = tmp;
  }
  return array;
}