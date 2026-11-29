import * as THREE from 'three';
import { rng } from './cityGen';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas 2d indisponível');
  return [c, ctx];
}

function tex(c: HTMLCanvasElement, repeat: boolean, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = 4;
  return t;
}

const LIT = ['#ffd9a0', '#ffe9c4', '#ffc47a', '#d6ecff', '#ffe0b0'];

/**
 * Fachadas: tile de 4×4 janelas. O mapa de cor tem parede branca (tingida por vértice) e vidro escuro; o mapa
 * emissivo tem só as janelas acesas, em tons quentes e frios.
 */
export function createFacadeTextures(): Array<{ map: THREE.CanvasTexture; emissive: THREE.CanvasTexture }> {
  const S = 256;
  const cell = S / 4;
  return [0, 1, 2].map((style) => {
    const [c, ctx] = canvas(S, S);
    const [e, ectx] = canvas(S, S);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);
    ectx.fillStyle = '#000';
    ectx.fillRect(0, 0, S, S);
    const r = rng(101 + style * 17);
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const x = col * cell;
        const y = row * cell;
        let wx = 0, wy = 0, ww = 0, wh = 0;
        if (style === 0) {
          [wx, wy, ww, wh] = [x + 3, y + 5, cell - 6, cell - 10];
        } else if (style === 1) {
          [wx, wy, ww, wh] = [x + cell * 0.22, y + cell * 0.2, cell * 0.56, cell * 0.55];
        } else {
          [wx, wy, ww, wh] = [x + 2, y + cell * 0.28, cell - 4, cell * 0.44];
        }
        const lit = r() < 0.38;
        const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, '#2c4a60');
        g.addColorStop(1, '#0c1d2a');
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, ww, wh);
        if (style === 1) {
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.fillRect(x, y + cell * 0.8, cell, cell * 0.06); // laje / varanda
        }
        if (lit) {
          ectx.fillStyle = LIT[Math.floor(r() * LIT.length)];
          const dim = 0.55 + r() * 0.45;
          ectx.globalAlpha = dim;
          ectx.fillRect(wx, wy, ww, wh);
          ectx.globalAlpha = 1;
          ctx.fillStyle = 'rgba(255,230,180,0.35)';
          ctx.fillRect(wx, wy, ww, wh);
        }
      }
    }
    return { map: tex(c, true), emissive: tex(e, true) };
  });
}

export function createAsphaltTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#2a343c';
  ctx.fillRect(0, 0, 256, 256);
  const r = rng(5);
  for (let i = 0; i < 5000; i++) {
    const v = 30 + Math.floor(r() * 40);
    ctx.fillStyle = `rgba(${v},${v + 6},${v + 10},${0.25 + r() * 0.4})`;
    ctx.fillRect(r() * 256, r() * 256, 1 + r() * 1.5, 1 + r() * 1.5);
  }
  for (let i = 0; i < 6; i++) {
    ctx.strokeStyle = 'rgba(10,14,18,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const x = r() * 256;
    ctx.moveTo(x, r() * 256);
    ctx.lineTo(x + (r() - 0.5) * 60, r() * 256);
    ctx.stroke();
  }
  return tex(c, true);
}

export function createSidewalkTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#6c7780';
  ctx.fillRect(0, 0, 256, 256);
  const r = rng(9);
  for (let i = 0; i < 2500; i++) {
    const v = 90 + Math.floor(r() * 40);
    ctx.fillStyle = `rgba(${v},${v + 6},${v + 10},0.35)`;
    ctx.fillRect(r() * 256, r() * 256, 2, 2);
  }
  ctx.strokeStyle = 'rgba(20,28,34,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  return tex(c, true);
}

/** Placa azul de ponto de ônibus (pictograma branco), como a da referência. */
export function createStopSignTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 192);
  ctx.fillStyle = '#2c55a0';
  ctx.fillRect(0, 0, 128, 192);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.strokeRect(6, 6, 116, 180);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(30, 46, 68, 78, 12);
  ctx.fill();
  ctx.fillStyle = '#2c55a0';
  ctx.fillRect(38, 56, 52, 28); // para-brisa
  ctx.fillRect(38, 96, 14, 6); // faróis
  ctx.fillRect(76, 96, 14, 6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(40, 124, 12, 14); // rodas
  ctx.fillRect(76, 124, 12, 14);
  return tex(c, false);
}
