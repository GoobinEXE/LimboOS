#!/usr/bin/env node
/**
 * Monta as imagens da App Store a partir das telas reais em docs/app-store/arte/telas.
 *
 *   npm i --no-save playwright-core && node docs/app-store/arte/gerar.mjs
 *
 * Saída: docs/app-store/capturas (1320 × 2868), cabecalho.png (5244 × 2950) e busca.png
 * (3840 × 2560). A linguagem é a do ícone do app: blocos âmbar deslocados por uma linha
 * cor de osso, a fenda, que atravessa as capturas na mesma altura quando lado a lado.
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const b64 = (f) => fs.readFileSync(f).toString('base64');
const tela = (n) => `data:image/png;base64,${b64(path.join(HERE, 'telas', `${n}.png`))}`;
const font = b64(path.join(ROOT, 'node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2'));

const OSSO = '#EAE3D2';
const AMBAR = '#FF8C00';
const CARVAO = '#141410';

const base = `
@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900;font-stretch:62% 125%}
*{box-sizing:border-box;margin:0}
body{background:${CARVAO};overflow:hidden;position:relative;height:100vh;font-family:Archivo;color:${OSSO};-webkit-font-smoothing:antialiased}
h1{font-weight:800;font-stretch:118%;letter-spacing:-.025em;line-height:.98;text-wrap:balance}
.bloco{position:absolute}
.fenda{position:absolute;left:0;right:0;background:${OSSO}}
.fone{position:absolute;background:#060605;box-shadow:0 60px 140px rgba(0,0,0,.6),0 12px 30px rgba(0,0,0,.45),inset 0 0 0 4px #3a3833,inset 0 0 0 8px #0b0b0a}
.fone .t{width:100%;height:100%;background-size:100% auto;background-repeat:no-repeat;background-position:top center;overflow:hidden}
`;

const fone = ({ img, x, y, w, rot = 0, y0 = 0, extra = '' }) => {
  const pad = w * 0.026;
  const h = (w - pad * 2) * (2868 / 1320) + pad * 2;
  return `<div class="fone" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;padding:${pad}px;border-radius:${w * 0.135}px;transform:rotate(${rot}deg);${extra}"><div class="t" style="border-radius:${w * 0.112}px;background-image:url(${tela(img)});background-position:center ${y0}px"></div></div>`;
};

/** Painéis: fundo, cor do título, blocos do ícone atrás do aparelho e posição da tela. */
const W = 1320;
const H = 2868;
const FENDA = 1010;
const paineis = [
  { n: '01-fitas', img: '01-fita', titulo: 'A pista<br>chega em fita', bg: CARVAO, cor: OSSO, blocos: [[-40, FENDA + 34, 620, 900, AMBAR], [760, 2100, 700, 800, AMBAR]] },
  { n: '02-mensagens', img: '02-mensagens', titulo: 'Converse com<br>os suspeitos', bg: '#C9D8C0', cor: '#111E14', linha: '#111E14', blocos: [[820, FENDA + 34, 560, 1150, '#111E14'], [-60, 2050, 560, 900, '#7F9A78']] },
  { n: '03-documentos', img: '03-relatorio', titulo: 'Leia o que<br>foi escondido', bg: '#0B1A0F', cor: '#9CF28A', linha: '#9CF28A', blocos: [[-40, FENDA + 34, 520, 1300, '#14381C'], [860, 1900, 600, 1000, '#1E5A2B']] },
  { n: '04-fotos', img: '04-foto', titulo: 'Cada foto<br>esconde algo', bg: AMBAR, cor: '#171206', linha: '#171206', blocos: [[780, FENDA + 34, 620, 1000, '#171206'], [-50, 2120, 560, 800, '#C96A00']] },
  { n: '05-conquistas', img: '05-conquistas', titulo: 'Descubra e<br>desbloqueie', bg: CARVAO, cor: OSSO, blocos: [[-40, FENDA + 34, 480, 760, '#3A2A12'], [840, 1500, 560, 1400, AMBAR]] },
  { n: '06-agentes', img: '06-agentes', titulo: 'Um agente<br>em cada mesa', bg: OSSO, cor: '#171206', linha: AMBAR, blocos: [[-60, 1700, 640, 1200, AMBAR], [880, FENDA + 34, 520, 700, '#CFC6B0']] },
];

function painel(p) {
  const w = 1120;
  return `<style>${base}body{background:${p.bg}}</style>
${p.blocos.map(([x, y, bw, bh, c]) => `<div class="bloco" style="left:${x}px;top:${y}px;width:${bw}px;height:${bh}px;background:${c}"></div>`).join('')}
<h1 style="position:absolute;left:88px;right:88px;top:230px;font-size:135px;white-space:nowrap;color:${p.cor}">${p.titulo}</h1>
<div class="fenda" style="top:${FENDA}px;height:34px;background:${p.linha || OSSO}"></div>
${fone({ img: p.img, x: (W - w) / 2, y: 720, w })}`;
}

/** Aparelho fendido: em cima o toca-fitas, embaixo o celular, deslocados como no ícone. */
function fendido({ cx, y, w, corte, desvio, linha, sobe }) {
  const h = w * 2.12;
  const x = cx - w / 2;
  const clipA = `clip-path:inset(-300px -400px ${h - corte}px -400px)`;
  const clipB = `clip-path:inset(${corte + sobe}px -400px -600px -400px)`;
  return `${fone({ img: '01-fita', x: x - desvio, y, w, extra: clipA })}
${fone({ img: '02-mensagens', x: x + desvio, y: y - sobe, w, extra: clipB })}
<div class="fenda" style="top:${y + corte - linha / 2}px;height:${linha}px;"></div>`;
}

function cabecalho() {
  const [w, h] = [5244, 2950];
  return { w, h, html: `<style>${base}</style>
<div class="bloco" style="left:900px;top:0;width:1180px;height:1475px;background:${AMBAR}"></div>
<div class="bloco" style="left:3000px;top:1475px;width:1500px;height:1475px;background:${AMBAR}"></div>
${fendido({ cx: w / 2, y: 175, w: 1640, corte: 1300, desvio: 190, linha: 72, sobe: 250 })}` };
}

function busca() {
  const [w, h] = [3840, 2560];
  return { w, h, html: `<style>${base}</style>
<div class="bloco" style="left:1990px;top:0;width:820px;height:1640px;background:${AMBAR}"></div>
<div class="bloco" style="left:2500px;top:1680px;width:1340px;height:880px;background:${AMBAR}"></div>
<div class="fenda" style="top:1640px;height:40px"></div>
${fone({ img: '02-mensagens', x: 2960, y: 560, w: 800 })}
${fone({ img: '01-fita', x: 2070, y: 190, w: 1040 })}
<h1 style="position:absolute;left:220px;top:840px;font-size:244px;white-space:nowrap">As pistas<br>do seu RPG,<br>no celular</h1>` };
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
async function render(html, w, h, out) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><meta charset="utf-8"><body>${html}</body>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: out, omitBackground: false });
  await page.close();
  console.log(path.relative(ROOT, out));
}
const OUT = path.join(HERE, '..', 'capturas');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const p of paineis) await render(painel(p), W, H, path.join(OUT, `${p.n}.png`));
for (const [nome, f] of [['cabecalho', cabecalho], ['busca', busca]]) {
  const { html, w, h } = f();
  await render(html, w, h, path.join(HERE, '..', `${nome}.png`));
}
await browser.close();
