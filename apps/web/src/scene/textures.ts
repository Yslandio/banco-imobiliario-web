import * as THREE from 'three';
import type { Tile } from '@bi/engine';
import { GROUP_COLORS, tileIcon } from './layout';

// ---------------------------------------------------------------------------
// Texturas procedurais desenhadas em <canvas> — sem assets externos.
// Todas cacheadas por chave para não recriar a cada render.
// ---------------------------------------------------------------------------

const cache = new Map<string, THREE.CanvasTexture>();

function canvasTexture(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache.set(key, tex);
  return tex;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const attempt = line ? `${line} ${w}` : w;
    if (ctx.measureText(attempt).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = attempt;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';

/** Face de uma casa (256×400, topo da textura = borda interna do tabuleiro). */
export function tileTexture(tile: Tile): THREE.CanvasTexture {
  return canvasTexture(`tile-${tile.id}`, 256, 400, (ctx) => {
    // fundo
    ctx.fillStyle = '#fdf8ec';
    ctx.fillRect(0, 0, 256, 400);
    ctx.strokeStyle = '#d9cbaa';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 394);

    const icon = tileIcon(tile.id, tile.type, tile.name);

    if (tile.type === 'street') {
      // faixa de cor (borda interna)
      ctx.fillStyle = GROUP_COLORS[tile.color!];
      ctx.fillRect(0, 0, 256, 92);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, 86, 256, 6);

      // nome
      ctx.fillStyle = '#3a3226';
      ctx.textAlign = 'center';
      const fontSize = tile.name.length > 22 ? 26 : 30;
      ctx.font = `700 ${fontSize}px "Baloo 2", Nunito, sans-serif`;
      const lines = wrapText(ctx, tile.name, 224).slice(0, 3);
      const startY = 150 - ((lines.length - 1) * (fontSize + 6)) / 2;
      lines.forEach((l, i) => ctx.fillText(l, 128, startY + i * (fontSize + 6)));

      // preço
      ctx.fillStyle = '#6b5d44';
      ctx.font = '700 34px "Baloo 2", Nunito, sans-serif';
      ctx.fillText(`$${tile.price}`, 128, 356);
      ctx.font = '600 20px "Baloo 2", Nunito, sans-serif';
      ctx.fillText('mil', 128, 382);
      return;
    }

    if (tile.type === 'company') {
      ctx.fillStyle = icon ?? '🎫';
      ctx.font = `96px ${EMOJI_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(icon ?? '', 128, 130);

      ctx.fillStyle = '#3a3226';
      ctx.font = '700 27px "Baloo 2", Nunito, sans-serif';
      const lines = wrapText(ctx, tile.name, 224).slice(0, 2);
      lines.forEach((l, i) => ctx.fillText(l, 128, 210 + i * 34));

      ctx.fillStyle = '#6b5d44';
      ctx.font = '700 34px "Baloo 2", Nunito, sans-serif';
      ctx.fillText(`$${tile.price}`, 128, 330);
      ctx.font = '600 20px "Baloo 2", Nunito, sans-serif';
      ctx.fillText('mil', 128, 356);
      return;
    }

    // especiais (chance, imposto, lucro, quinas)
    const accents: Record<string, string> = {
      chance: '#f28c28',
      tax: '#e0393e',
      profit: '#2e9e5b',
      free: '#29b6d8',
      start: '#2e9e5b',
      jail_visit: '#8d99ae',
      go_to_jail: '#e0393e',
    };
    ctx.fillStyle = accents[tile.type] ?? '#8d99ae';
    ctx.fillRect(0, 0, 256, 14);

    if (icon) {
      ctx.font = `110px ${EMOJI_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(icon, 128, 190);
    }

    ctx.fillStyle = '#3a3226';
    ctx.textAlign = 'center';
    ctx.font = '800 30px "Baloo 2", Nunito, sans-serif';
    const lines = wrapText(ctx, tile.name, 230).slice(0, 3);
    lines.forEach((l, i) => ctx.fillText(l, 128, 280 + i * 36));
  });
}

/** Arte das quatro quinas (512×512). */
export function cornerTexture(id: number): THREE.CanvasTexture {
  return canvasTexture(`corner-${id}`, 512, 512, (ctx) => {
    ctx.fillStyle = '#fdf8ec';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#d9cbaa';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 502, 502);
    ctx.textAlign = 'center';

    if (id === 0) {
      // Começo: seta verde apontando para o sentido do jogo
      ctx.fillStyle = '#2e9e5b';
      ctx.font = `150px ${EMOJI_FONT}`;
      ctx.fillText('🏁', 256, 190);
      ctx.fillStyle = '#2c8a52';
      ctx.font = '800 56px "Baloo 2", Nunito, sans-serif';
      ctx.fillText('COMECE AQUI', 256, 320);
      ctx.fillStyle = '#6b5d44';
      ctx.font = '600 36px "Baloo 2", Nunito, sans-serif';
      ctx.fillText('Receba $200 mil ao passar', 256, 390);
      return;
    }
    if (id === 10) {
      ctx.fillStyle = '#e8e4d8';
      ctx.fillRect(0, 0, 512, 512);
      // grades da cadeia
      ctx.strokeStyle = '#5c6672';
      ctx.lineWidth = 16;
      for (let x = 96; x <= 416; x += 80) {
        ctx.beginPath();
        ctx.moveTo(x, 60);
        ctx.lineTo(x, 300);
        ctx.stroke();
      }
      ctx.fillStyle = '#3a3226';
      ctx.font = '800 60px "Baloo 2", Nunito, sans-serif';
      ctx.fillText('CADEIA', 256, 390);
      ctx.fillStyle = '#6b5d44';
      ctx.font = '600 34px "Baloo 2", Nunito, sans-serif';
      ctx.fillText('Somente de visita', 256, 445);
      return;
    }
    if (id === 20) {
      ctx.fillStyle = '#29b6d8';
      ctx.font = `150px ${EMOJI_FONT}`;
      ctx.fillText('🚗', 256, 190);
      ctx.fillStyle = '#1d87a3';
      ctx.font = '800 52px "Baloo 2", Nunito, sans-serif';
      ctx.fillText('PARADA LIVRE', 256, 330);
      ctx.fillStyle = '#6b5d44';
      ctx.font = '600 34px "Baloo 2", Nunito, sans-serif';
      ctx.fillText('Descanse aqui', 256, 395);
      return;
    }
    // id === 30 — Vá para a cadeia
    ctx.fillStyle = '#e0393e';
    ctx.font = `150px ${EMOJI_FONT}`;
    ctx.fillText('🚔', 256, 190);
    ctx.fillStyle = '#b02a2e';
    ctx.font = '800 52px "Baloo 2", Nunito, sans-serif';
    const lines = ['VÁ PARA A', 'CADEIA'];
    lines.forEach((l, i) => ctx.fillText(l, 256, 310 + i * 60));
  });
}

/** Arte do centro do tabuleiro (1024×1024). */
export function centerTexture(): THREE.CanvasTexture {
  return canvasTexture('center', 1024, 1024, (ctx) => {
    // fundo creme com listras diagonais suaves
    ctx.fillStyle = '#f6e9c8';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.strokeStyle = 'rgba(214,190,140,0.35)';
    ctx.lineWidth = 26;
    for (let i = -1024; i < 2048; i += 130) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 1024, 1024);
      ctx.stroke();
    }

    // emblema central: losango amarelo sobre círculo verde
    ctx.save();
    ctx.translate(512, 512);
    ctx.fillStyle = '#2e9e5b';
    ctx.beginPath();
    ctx.arc(0, 0, 150, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f4c430';
    ctx.beginPath();
    ctx.moveTo(0, -105);
    ctx.lineTo(120, 0);
    ctx.lineTo(0, 105);
    ctx.lineTo(-120, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1d6e3f';
    ctx.font = '800 84px "Baloo 2", Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('B$', 0, 30);
    ctx.restore();

    // título em dois lados (legível dos dois lados da mesa)
    const title = (rot: number) => {
      ctx.save();
      ctx.translate(512, 512);
      ctx.rotate(rot);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#8a5a33';
      ctx.font = '900 92px "Baloo 2", Nunito, sans-serif';
      ctx.fillText('BANCO IMOBILIÁRIO', 0, -330);
      ctx.fillStyle = '#b0824f';
      ctx.font = '700 46px "Baloo 2", Nunito, sans-serif';
      ctx.fillText('— CIDADES DO BRASIL —', 0, -260);
      ctx.restore();
    };
    title(0);
    title(Math.PI);

    // zonas de cartas
    const deck = (x: number, rot: number, label: string, color: string, icon: string) => {
      ctx.save();
      ctx.translate(x, 512);
      ctx.rotate(rot);
      ctx.fillStyle = color;
      roundRect(ctx, -110, -170, 220, 340, 26);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 8;
      roundRect(ctx, -96, -156, 192, 312, 20);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.font = `90px ${EMOJI_FONT}`;
      ctx.fillText(icon, 0, -20);
      ctx.font = '800 44px "Baloo 2", Nunito, sans-serif';
      ctx.fillText(label, 0, 80);
      ctx.restore();
    };
    deck(190, -Math.PI / 2, 'SORTE', '#f28c28', '❓');
    deck(834, Math.PI / 2, 'REVÉS', '#457b9d', '⁉️');
  });
}

/** Uma face de dado (128×128), fundo branco e pips. */
export function dieFaceTexture(value: number): THREE.CanvasTexture {
  return canvasTexture(`die-${value}`, 128, 128, (ctx) => {
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 4, 4, 120, 120, 22);
    ctx.fill();
    ctx.strokeStyle = '#d8d2c4';
    ctx.lineWidth = 4;
    roundRect(ctx, 4, 4, 120, 120, 22);
    ctx.stroke();

    const pips: Record<number, [number, number][]> = {
      1: [[64, 64]],
      2: [
        [38, 38],
        [90, 90],
      ],
      3: [
        [34, 34],
        [64, 64],
        [94, 94],
      ],
      4: [
        [38, 38],
        [90, 38],
        [38, 90],
        [90, 90],
      ],
      5: [
        [36, 36],
        [92, 36],
        [64, 64],
        [36, 92],
        [92, 92],
      ],
      6: [
        [38, 32],
        [90, 32],
        [38, 64],
        [90, 64],
        [38, 96],
        [90, 96],
      ],
    };
    ctx.fillStyle = value === 1 ? '#e0393e' : '#2b2b2b';
    for (const [x, y] of pips[value]!) {
      ctx.beginPath();
      ctx.arc(x, y, value === 1 ? 15 : 11, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** Placa flutuante de jogador (nome + dinheiro + 🤖 se for bot). */
export function playerTagTexture(name: string, cash: number, color: string, isBot = false): THREE.CanvasTexture {
  return canvasTexture(`tag-${name}-${cash}-${color}-${isBot}`, 512, 160, (ctx) => {
    ctx.clearRect(0, 0, 512, 160);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    roundRect(ctx, 8, 8, 496, 144, 40);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 10;
    roundRect(ctx, 8, 8, 496, 144, 40);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#3a3226';
    ctx.font = '800 52px "Baloo 2", Nunito, sans-serif';
    ctx.fillText(`${isBot ? '🤖 ' : ''}${name.slice(0, 12)}`, 256, 66);
    ctx.fillStyle = color;
    ctx.font = '800 46px "Baloo 2", Nunito, sans-serif';
    ctx.fillText(`$${cash.toLocaleString('pt-BR')} mil`, 256, 124);
  });
}