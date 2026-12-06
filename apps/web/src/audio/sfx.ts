// ---------------------------------------------------------------------------
// SFX sintetizados em WebAudio (100% originais, sem assets licenciados).
// Cada som é gerado na hora com osciladores + ruído filtrado. Um único
// AudioContext preguiçoso é compartilhado por todos os efeitos.
// ---------------------------------------------------------------------------

export type SfxName =
  | 'dice'
  | 'hop'
  | 'coin'
  | 'pay'
  | 'buy'
  | 'decline'
  | 'jail'
  | 'build'
  | 'bankrupt'
  | 'turn'
  | 'card'
  | 'warn'
  | 'win';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

/** Liga/silencia o módulo de som (chamado pelo gameStore). */
export function setSfxMuted(v: boolean): void {
  muted = v;
}

function ensure(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.45;
      master.connect(ctx.destination);
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

interface ToneOpts {
  freq: number;
  /** Frequência final (para sweeps). */
  to?: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  /** Atraso relativo em segundos. */
  at?: number;
  /** Ataque em segundos (padrão 0.005). */
  attack?: number;
}

/** Oscilador com envelope de decaimento exponencial e sweep opcional. */
function tone(o: ToneOpts): void {
  const ac = ensure();
  if (!ac || !master) return;
  const t0 = ac.currentTime + (o.at ?? 0);
  const osc = ac.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, t0);
  if (o.to !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(o.to, 1), t0 + o.dur);
  }
  const g = ac.createGain();
  const peak = o.gain ?? 0.3;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + (o.attack ?? 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + o.dur + 0.05);
}

interface NoiseOpts {
  dur: number;
  /** Frequência central do bandpass. */
  freq: number;
  q?: number;
  gain?: number;
  at?: number;
}

/** Rajada de ruído branco filtrada (chacoalhar dados, impacto etc.). */
function noise(o: NoiseOpts): void {
  const ac = ensure();
  if (!ac || !master) return;
  const t0 = ac.currentTime + (o.at ?? 0);
  const len = Math.max(1, Math.floor(ac.sampleRate * o.dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = o.freq;
  filter.Q.value = o.q ?? 1.2;
  const g = ac.createGain();
  const peak = o.gain ?? 0.25;
  g.gain.setValueAtTime(peak, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

/** Toca um efeito pelo nome. Nunca lança — som é sempre opcional. */
export function playSfx(name: SfxName): void {
  try {
    switch (name) {
      case 'dice':
        // chacoalhar: rajadas secas desacelerando
        noise({ dur: 0.06, freq: 2600, gain: 0.3 });
        noise({ dur: 0.05, freq: 3200, gain: 0.24, at: 0.13 });
        noise({ dur: 0.05, freq: 2100, gain: 0.2, at: 0.27 });
        noise({ dur: 0.09, freq: 1500, gain: 0.16, at: 0.46 });
        tone({ freq: 900, to: 500, dur: 0.08, type: 'triangle', gain: 0.12, at: 0.62 });
        break;
      case 'hop':
        tone({ freq: 340, to: 620, dur: 0.12, type: 'sine', gain: 0.22 });
        break;
      case 'coin':
        // clássico "pegou moeda": dois tons ascendentes
        tone({ freq: 988, dur: 0.09, type: 'square', gain: 0.14 });
        tone({ freq: 1319, dur: 0.34, type: 'square', gain: 0.14, at: 0.09 });
        break;
      case 'pay':
        tone({ freq: 520, to: 260, dur: 0.24, type: 'triangle', gain: 0.2 });
        tone({ freq: 260, to: 130, dur: 0.2, type: 'triangle', gain: 0.12, at: 0.16 });
        break;
      case 'buy':
        tone({ freq: 784, dur: 0.1, type: 'triangle', gain: 0.2 });
        tone({ freq: 1175, dur: 0.28, type: 'triangle', gain: 0.2, at: 0.1 });
        tone({ freq: 1568, dur: 0.3, type: 'sine', gain: 0.1, at: 0.1 });
        break;
      case 'decline':
        tone({ freq: 200, to: 150, dur: 0.16, type: 'square', gain: 0.1 });
        break;
      case 'jail': {
        // "carcere": batida metálica + tom baixo
        noise({ dur: 0.25, freq: 2800, q: 3, gain: 0.3 });
        tone({ freq: 180, to: 90, dur: 0.4, type: 'square', gain: 0.14, at: 0.02 });
        break;
      }
      case 'build':
        noise({ dur: 0.05, freq: 1400, gain: 0.2 });
        tone({ freq: 300, to: 640, dur: 0.14, type: 'triangle', gain: 0.2, at: 0.04 });
        break;
      case 'bankrupt':
        tone({ freq: 240, to: 70, dur: 0.85, type: 'sawtooth', gain: 0.16 });
        tone({ freq: 120, to: 55, dur: 0.9, type: 'triangle', gain: 0.18, at: 0.05 });
        noise({ dur: 0.4, freq: 400, gain: 0.12, at: 0.5 });
        break;
      case 'turn':
        tone({ freq: 660, dur: 0.12, type: 'sine', gain: 0.12 });
        tone({ freq: 880, dur: 0.14, type: 'sine', gain: 0.1, at: 0.09 });
        break;
      case 'card':
        noise({ dur: 0.08, freq: 3600, q: 2, gain: 0.16 });
        tone({ freq: 1400, to: 1800, dur: 0.08, type: 'sine', gain: 0.08 });
        break;
      case 'warn':
        // bipe curto e urgente — últimos segundos do turno
        tone({ freq: 988, dur: 0.09, type: 'square', gain: 0.11 });
        tone({ freq: 988, dur: 0.12, type: 'square', gain: 0.11, at: 0.16 });
        break;
      case 'win': {
        // fanfarra curta: C-E-G-C
        const notes = [523, 659, 784, 1047];
        notes.forEach((f, i) => {
          const last = i === notes.length - 1;
          tone({ freq: f, dur: last ? 0.7 : 0.14, type: 'triangle', gain: 0.22, at: i * 0.14 });
          tone({ freq: f / 2, dur: last ? 0.7 : 0.14, type: 'sine', gain: 0.1, at: i * 0.14 });
        });
        break;
      }
    }
  } catch {
    // áudio é cosmético: nunca deixa o jogo quebrar
  }
}