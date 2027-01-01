import * as THREE from 'three';
import { COMPANY } from '../../config';
import { FACADE_STYLES, SHOP_ATLAS, rng } from './cityGen';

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
  return FACADE_STYLES.map((_, style) => {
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
        } else if (style === 3) {
          // Tijolo aparente: fiadas com juntas e janelas com peitoril claro
          ctx.fillStyle = 'rgba(0,0,0,0.16)';
          for (let by = y; by < y + cell; by += 8) {
            ctx.fillRect(x, by, cell, 1.5);
            const shift = (Math.floor(by / 8) % 2) * 9;
            for (let bx = x + shift; bx < x + cell; bx += 18) ctx.fillRect(bx, by, 1.5, 8);
          }
          [wx, wy, ww, wh] = [x + cell * 0.22, y + cell * 0.18, cell * 0.56, cell * 0.58];
          ctx.fillStyle = 'rgba(236,228,214,0.85)';
          ctx.fillRect(wx - 4, wy - 7, ww + 8, 5);
          ctx.fillRect(wx - 6, wy + wh + 1, ww + 12, 6);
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

interface Shop {
  name: string;
  sign: string;
  ink: string;
  wall: string;
  goods: readonly string[];
  layout: 'shelves' | 'tables' | 'crates' | 'racks';
}

const SHOPS: readonly Shop[] = [
  { name: 'PADARIA', sign: '#6d2f22', ink: '#ffe3b0', wall: '#f3cd8e', goods: ['#b9732f', '#d99a4a', '#8f5524'], layout: 'shelves' },
  { name: 'FARMÁCIA', sign: '#14603f', ink: '#eafff3', wall: '#e6f1ee', goods: ['#4aa3d8', '#e9f4ff', '#d8566a'], layout: 'shelves' },
  { name: 'MERCADO', sign: '#1d4488', ink: '#ffffff', wall: '#f4dfb4', goods: ['#d9482f', '#f2a900', '#5a9a3c'], layout: 'crates' },
  { name: 'CAFÉ', sign: '#2a211d', ink: '#f2c56b', wall: '#e0a86a', goods: ['#4a2d1c', '#7a4a2a', '#f4e6cf'], layout: 'tables' },
  { name: 'LIVRARIA', sign: '#3c2a5c', ink: '#f1e8ff', wall: '#ecd2a2', goods: ['#a4483a', '#2f5d7c', '#c99a2e'], layout: 'shelves' },
  { name: 'ÓTICA', sign: '#e9eef4', ink: '#15294a', wall: '#dbe7f2', goods: ['#1c2733', '#8a96a6', '#2f5d7c'], layout: 'racks' },
  { name: 'FLORICULTURA', sign: '#3f6b46', ink: '#fdf6e4', wall: '#f1d9b8', goods: ['#e0657e', '#f4c542', '#5e9b52'], layout: 'crates' },
  { name: 'LANCHONETE', sign: '#a5321f', ink: '#ffe9bd', wall: '#f6c985', goods: ['#f4e1c1', '#c2452d', '#3b2a22'], layout: 'tables' },
];

function drawGoods(ctx: CanvasRenderingContext2D, shop: Shop, r: () => number, x: number, y: number, w: number, h: number): void {
  const pick = (): string => shop.goods[Math.floor(r() * shop.goods.length)];
  if (shop.layout === 'shelves' || shop.layout === 'racks') {
    for (let row = 0; row < 3; row++) {
      const sy = y + h * (0.3 + row * 0.24);
      ctx.fillStyle = 'rgba(60,40,24,0.55)';
      ctx.fillRect(x, sy, w, 4);
      for (let gx = x + 4; gx < x + w - 10; ) {
        const gw = shop.layout === 'racks' ? 20 : 5 + r() * 12;
        const gh = shop.layout === 'racks' ? 7 : 10 + r() * 18;
        ctx.fillStyle = pick();
        ctx.fillRect(gx, sy - gh, gw, gh);
        gx += gw + (shop.layout === 'racks' ? 10 : 2);
      }
    }
  } else if (shop.layout === 'crates') {
    for (let row = 0; row < 3; row++) {
      const sy = y + h * (0.46 + row * 0.2);
      for (let gx = x + 8; gx < x + w - 8; gx += 11) {
        ctx.fillStyle = pick();
        ctx.beginPath();
        ctx.arc(gx + r() * 3, sy - r() * 10, 4 + r() * 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#7a5230';
      ctx.fillRect(x + 2, sy, w - 4, 11);
    }
  } else {
    // mesas, cadeiras e luminárias pendentes
    for (let gx = x + 30; gx < x + w - 20; gx += 58) {
      ctx.fillStyle = 'rgba(40,26,18,0.8)';
      ctx.fillRect(gx - 18, y + h * 0.66, 36, 5);
      ctx.fillRect(gx - 2, y + h * 0.66, 4, h * 0.3);
      ctx.fillRect(gx - 28, y + h * 0.56, 5, h * 0.4);
      ctx.fillRect(gx + 23, y + h * 0.56, 5, h * 0.4);
      ctx.fillRect(gx - 1, y, 2, h * 0.22);
      ctx.fillStyle = shop.goods[2];
      ctx.beginPath();
      ctx.arc(gx, y + h * 0.25, 9, Math.PI, 0);
      ctx.fill();
    }
  }
}

/**
 * Atlas com as vitrines do térreo: letreiro, interior iluminado com mercadorias, caixilhos e porta.
 * Os nomes são genéricos (sem marcas reais).
 */
export function createShopTexture(): THREE.CanvasTexture {
  const CW = 384;
  const CH = 256;
  const [c, ctx] = canvas(CW * SHOP_ATLAS.cols, CH * SHOP_ATLAS.rows);
  const r = rng(515);
  SHOPS.forEach((shop, i) => {
    const x = (i % SHOP_ATLAS.cols) * CW;
    const y = Math.floor(i / SHOP_ATLAS.cols) * CH;
    ctx.fillStyle = '#141b24';
    ctx.fillRect(x, y, CW, CH);
    // letreiro
    ctx.fillStyle = shop.sign;
    ctx.fillRect(x + 8, y + 8, CW - 16, 46);
    ctx.fillStyle = shop.ink;
    ctx.font = '700 30px system-ui, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shop.name, x + CW / 2, y + 32);
    // interior iluminado
    const [ix, iy, iw, ih] = [x + 14, y + 66, CW - 28, CH - 90];
    const light = ctx.createLinearGradient(0, iy, 0, iy + ih);
    light.addColorStop(0, '#fff3da');
    light.addColorStop(0.18, shop.wall);
    light.addColorStop(1, '#4a3526');
    ctx.fillStyle = light;
    ctx.fillRect(ix, iy, iw, ih);
    const doorW = 76;
    const doorX = i % 2 === 0 ? ix + iw - doorW : ix;
    const stockX = i % 2 === 0 ? ix : ix + doorW;
    drawGoods(ctx, shop, r, stockX + 6, iy + 6, iw - doorW - 12, ih - 6);
    // caixilhos, porta e puxador
    ctx.fillStyle = '#10161e';
    for (let k = 0; k <= 3; k++) ctx.fillRect(stockX + (k * (iw - doorW)) / 3 - 2, iy, 4, ih);
    ctx.fillRect(doorX - 3, iy, 6, ih);
    ctx.fillRect(doorX + doorW - 3, iy, 6, ih);
    ctx.fillRect(doorX, iy + 26, doorW, 4);
    ctx.fillStyle = '#d9e2ec';
    ctx.fillRect(doorX + (i % 2 === 0 ? 10 : doorW - 14), iy + ih * 0.52, 4, 34);
    // reflexo diagonal no vidro e rodapé de pedra
    ctx.fillStyle = 'rgba(190,215,255,0.09)';
    ctx.beginPath();
    ctx.moveTo(ix + iw * 0.18, iy);
    ctx.lineTo(ix + iw * 0.34, iy);
    ctx.lineTo(ix + iw * 0.14, iy + ih);
    ctx.lineTo(ix - 2, iy + ih);
    ctx.fill();
    ctx.fillStyle = '#39434f';
    ctx.fillRect(x + 8, y + CH - 22, CW - 16, 16);
  });
  return tex(c, false);
}
