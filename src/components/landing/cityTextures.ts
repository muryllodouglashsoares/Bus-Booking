import * as THREE from 'three';
import { COMPANY } from '../../config';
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

const LIT = ['#ffe2b8', '#fff0d4', '#ffd093', '#cce7ff', '#ffe6bf'];

/**
 * Fachadas arquitetônicas em alta definição (512×512): montantes finos, profundidade interna das janelas,
 * persianas sutis e iluminação emissiva heterogênea (quente residencial e fria corporativa).
 */
export function createFacadeTextures(): Array<{ map: THREE.CanvasTexture; emissive: THREE.CanvasTexture }> {
  const S = 512;
  const cell = S / 4;
  return [0, 1, 2].map((style) => {
    const [c, ctx] = canvas(S, S);
    const [e, ectx] = canvas(S, S);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, S, S);
    ectx.fillStyle = '#000';
    ectx.fillRect(0, 0, S, S);

    const r = rng(101 + style * 19);
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const x = col * cell;
        const y = row * cell;
        let wx = 0,
          wy = 0,
          ww = 0,
          wh = 0;

        if (style === 0) {
          // Torre de escritórios em cortina de vidro com faixa de spandrel
          [wx, wy, ww, wh] = [x + 4, y + 8, cell - 8, cell - 22];
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(x, y + cell - 14, cell, 14);
        } else if (style === 1) {
          // Residencial contemporâneo com esquadria escura e laje marcada
          [wx, wy, ww, wh] = [x + cell * 0.16, y + cell * 0.18, cell * 0.68, cell * 0.56];
          ctx.fillStyle = 'rgba(15,20,28,0.45)';
          ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
          ctx.fillStyle = 'rgba(0,0,0,0.2)';
          ctx.fillRect(x, y + cell * 0.82, cell, cell * 0.08);
        } else {
          // Edifício corporativo com janelas em fita e divisórias verticais
          [wx, wy, ww, wh] = [x + 3, y + cell * 0.24, cell - 6, cell * 0.48];
          ctx.fillStyle = 'rgba(0,0,0,0.14)';
          ctx.fillRect(x, y + cell * 0.12, cell, 3);
        }

        const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, '#27445c');
        g.addColorStop(0.55, '#122638');
        g.addColorStop(1, '#0a1622');
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, ww, wh);

        // Divisória central discreta da janela
        ctx.fillStyle = 'rgba(8,14,20,0.45)';
        ctx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);

        const lit = r() < (style === 0 ? 0.34 : 0.42);
        if (lit) {
          const tint = LIT[Math.floor(r() * LIT.length)];
          const dim = 0.42 + r() * 0.52;
          const eg = ectx.createLinearGradient(wx, wy, wx, wy + wh);
          eg.addColorStop(0, tint);
          eg.addColorStop(1, '#5a432e');
          ectx.globalAlpha = dim;
          ectx.fillStyle = eg;
          ectx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
          // persiana ou divisão interna
          if (r() < 0.45) {
            ectx.fillStyle = 'rgba(0,0,0,0.45)';
            ectx.fillRect(wx + 2, wy + 2, ww - 4, wh * (0.25 + r() * 0.25));
          }
          ectx.globalAlpha = 1;

          ctx.fillStyle = 'rgba(255,232,190,0.32)';
          ctx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        }
      }
    }
    return { map: tex(c, true), emissive: tex(e, true) };
  });
}

/** Asfalto detalhado (cor + mapa de rugosidade com trilhos de rodagem levemente acetinados). */
export function createAsphaltTextures(): { map: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const [c, ctx] = canvas(512, 512);
  const [rg, rctx] = canvas(512, 512);

  ctx.fillStyle = '#232a32';
  ctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#e0e0e0';
  rctx.fillRect(0, 0, 512, 512);

  // Trilhos longitudinais de desgaste dos pneus (levemente mais escuros e reflexivos)
  for (const x of [95, 175, 315, 405]) {
    const grd = ctx.createLinearGradient(x - 28, 0, x + 28, 0);
    grd.addColorStop(0, 'rgba(15,19,24,0)');
    grd.addColorStop(0.5, 'rgba(12,16,22,0.28)');
    grd.addColorStop(1, 'rgba(15,19,24,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(x - 28, 0, 56, 512);

    const rgrd = rctx.createLinearGradient(x - 28, 0, x + 28, 0);
    rgrd.addColorStop(0, 'rgba(150,150,150,0)');
    rgrd.addColorStop(0.5, 'rgba(145,145,145,0.65)');
    rgrd.addColorStop(1, 'rgba(150,150,150,0)');
    rctx.fillStyle = rgrd;
    rctx.fillRect(x - 28, 0, 56, 512);
  }

  const r = rng(5);
  for (let i = 0; i < 12000; i++) {
    const v = 24 + Math.floor(r() * 44);
    ctx.fillStyle = `rgba(${v},${v + 5},${v + 9},${0.22 + r() * 0.36})`;
    ctx.fillRect(r() * 512, r() * 512, 1.5, 1.5);
  }
  for (let i = 0; i < 10; i++) {
    ctx.strokeStyle = 'rgba(8,12,16,0.38)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const x = r() * 512;
    ctx.moveTo(x, r() * 512);
    ctx.lineTo(x + (r() - 0.5) * 90, r() * 512);
    ctx.stroke();
  }
  return { map: tex(c, true), roughness: tex(rg, true, false) };
}

/** Calçada em blocos de concreto intertravado com textura de pedra e juntas limpas. */
export function createSidewalkTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 512);
  ctx.fillStyle = '#5c6773';
  ctx.fillRect(0, 0, 512, 512);
  const r = rng(9);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const shade = 82 + Math.floor(r() * 18);
      ctx.fillStyle = `rgb(${shade},${shade + 6},${shade + 12})`;
      ctx.fillRect(col * 128 + 2, row * 128 + 2, 124, 124);
    }
  }
  for (let i = 0; i < 6500; i++) {
    const v = 70 + Math.floor(r() * 45);
    ctx.fillStyle = `rgba(${v},${v + 5},${v + 10},0.28)`;
    ctx.fillRect(r() * 512, r() * 512, 2, 2);
  }
  ctx.strokeStyle = 'rgba(18,24,32,0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  return tex(c, true);
}

/** Placa azul de ponto de ônibus com pictograma limpo. */
export function createStopSignTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(128, 192);
  ctx.fillStyle = '#1d4488';
  ctx.fillRect(0, 0, 128, 192);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.strokeRect(6, 6, 116, 180);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(30, 46, 68, 78, 12);
  ctx.fill();
  ctx.fillStyle = '#1d4488';
  ctx.fillRect(38, 56, 52, 28);
  ctx.fillRect(38, 96, 14, 6);
  ctx.fillRect(76, 96, 14, 6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(40, 124, 12, 14);
  ctx.fillRect(76, 124, 12, 14);
  return tex(c, false);
}

/** Totem retroiluminado do abrigo de ônibus com identidade Rota Certa. */
export function createShelterTotemTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(160, 320);
  ctx.fillStyle = '#0c1933';
  ctx.fillRect(0, 0, 160, 320);
  ctx.fillStyle = '#f2a900';
  ctx.fillRect(0, 0, 160, 14);
  ctx.fillStyle = '#eef3f9';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(COMPANY.name.toUpperCase(), 80, 52);
  ctx.fillStyle = '#1a3668';
  ctx.fillRect(20, 76, 120, 160);
  ctx.strokeStyle = '#f2a900';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(40, 100);
  ctx.lineTo(40, 212);
  ctx.stroke();
  for (const y of [106, 140, 174, 208]) {
    ctx.fillStyle = y === 106 || y === 208 ? '#f2a900' : '#93c5fd';
    ctx.beginPath();
    ctx.arc(40, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillRect(56, y - 3, 66, 6);
  }
  return tex(c, false);
}
