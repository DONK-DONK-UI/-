/**
 * 纯前端 HTML5 Canvas「作品档案 · 气味典藏卡」PNG 生成器（零外部依赖）。
 *
 * 视觉规范：米白宣纸浅底+ 顶部居中 SUNSHINE 滴管徽标 + 中间圆角横版深色质感卡（随香调动态配色）+ 衬线主引文与手记。
 */
export interface ShareCardPayload {
  cardTone?: string;
  name: string;
  certificateId?: string;
  presetId?: string;
  scentFamily?: string;
  themeKey?: string;
  themeColor?: string;
  tagline?: string;
  quote?: string;
  empathyText: string;
  interpretation?: string;
  notes?: { top?: string; heart?: string; base?: string };
  keywords?: string[];
  astroSeal?: string;
  dateText: string;
}

const NO_LINE_START_CHARS = new Set(['”', '’', '。', '，', '！', '？', '；', '：', '）', '、', '》']);

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const lines: string[] = [];
  let line = '';
  for (const ch of clean) {
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) {
      if (NO_LINE_START_CHARS.has(ch)) {
        // 避头尾：禁止中文标点单独落在下一行行首
        if (line.length > 1 && line[line.length - 1] !== '“' && line[line.length - 1] !== '‘') {
          const carry = line[line.length - 1];
          lines.push(line.slice(0, -1));
          line = carry + ch;
        } else {
          line = next;
          continue;
        }
      } else {
        lines.push(line);
        line = ch;
      }
      if (lines.length >= maxLines) break;
    } else {
      line = next;
    }
  }
  if (line && lines.length < maxLines) {
    lines.push(line);
  } else if (lines.length === maxLines && clean.length > lines.join('').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = `${last.slice(0, Math.max(1, last.length - 1))}…`;
  }
  return lines;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export interface CardThemePalette {
  start: string;
  end: string;
  accent: string;
}

const palettes = {
  rose:   ['#af5674','#4e152f','#ffd5cd',/玫瑰|蔷薇|樱|桃花|花瓣|胭脂|红绒/],
  ocean:  ['#308baa','#10345b','#afeefa',/海|潮|浪|盐|水|蓝|雨|湖|溪/],
  tea:    ['#639074','#103f36','#d3edb4',/青木|茶|林|叶|竹|青苔|草|绿/],
  cedar:  ['#976248','#422a28','#f9c893',/雪松|木|岩|檀|松|树/],
  amber:  ['#ba773a','#612e1c','#ffdfa6',/琥珀|蜜|夕|暮|焚香|暖|金/],
  iris:   ['#8866ae','#392553','#e8cbff',/紫|薰衣|鸢尾|梦|丁香|藤/],
  citrus: ['#d66839','#7a3126','#ffe29f',/橘|柑|橙|柠|果|桃|朝阳/],
  ink:    ['#505783','#181a38','#ccdcff',/夜|星|月|深|墨|暗/],
  linen:  ['#99867d','#484350','#f9eadb',/皂|雪|白|棉|绒|麻|风/],
} as const;

export function resolveCardTheme(payload: Partial<Pick<ShareCardPayload,'name'|'cardTone'|'tagline'>>): CardThemePalette {
  const keys = Object.keys(palettes) as (keyof typeof palettes)[];
  const match = (text:string) => keys.find(k => palettes[k][3].test(text));
  const name = payload.name || '';
  const hash = Array.from(name).reduce((h,c) => (Math.imul(h,31)+c.codePointAt(0)!)>>>0,0);
  const key = keys.find(k => k === payload.cardTone) ?? match(name) ??
    match(payload.tagline || '') ?? keys[hash % keys.length];
  const [start,end,accent] = palettes[key];
  return {start,end,accent};
}

export function cardBackground(card:Partial<Pick<ShareCardPayload,'name'|'cardTone'|'tagline'>>) {
  const {start,end,accent} = resolveCardTheme(card);
  return {background: 'radial-gradient(ellipse at 82% 13%, '+accent+'83, transparent 47%), linear-gradient(145deg,'+start+','+end+' 87%)'};
}

function drawDropperLogo(ctx: CanvasRenderingContext2D, centerX: number, topY: number, height: number, color: string) {
  // 与 Logo.tsx 保持一致的 viewBox: 304 224 416 513
  const scale = height / 513;
  const width = 416 * scale;
  const x = centerX - width / 2;
  ctx.save();
  ctx.translate(x - 304 * scale, topY - 224 * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;

  const arcLeft = new Path2D('M 492 256 A 142 134 0 0 0 444 518 L 451 514 A 135 126 0 0 1 499 256 Z');
  const arcRight = new Path2D('M 532 256 A 142 134 0 0 1 580 518 L 573 514 A 135 126 0 0 0 525 256 Z');
  const droplet = new Path2D(
    'M 509 264 Q 512 257 515 264 C 523 302 541 456 566 619 C 568 668 545 702 513 707 C 478 709 454 676 460 619 C 460 580 467 540 473 509 C 483 451 495 382 509 264 Z ' +
    'M 512 388 C 506 425 492 500 484 579 C 478 630 482 672 498 691 C 487 678 482 648 482 611 C 482 553 491 484 500 430 C 504 412 508 397 512 388 Z ' +
    'M 520 430 C 516 472 512 531 512 611 C 512 653 514 679 521 692 C 516 683 515 659 516 625 C 516 555 518 498 520 446 C 520 439 520 434 520 430 Z',
  );
  ctx.fill(arcLeft);
  ctx.fill(arcRight);
  ctx.fill(droplet, 'evenodd');
  ctx.restore();
}

function drawPaperTexture(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  // 1. 极轻微的宣纸颗粒肌理（确定性伪随机分布，零耗时）
  let seed = 137;
  for (let i = 0; i < 18500; i += 1) {
    seed = (seed * 16807) % 2147483647;
    const x = seed % w;
    seed = (seed * 16807) % 2147483647;
    const y = seed % h;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(116, 98, 72, 0.035)' : 'rgba(255, 252, 245, 0.14)';
    ctx.fillRect(x, y, 1.4, 1.4);
  }

  // 2. 极细宣纸短纤维纹路（低透明度，自然不脏）
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 1450; i += 1) {
    seed = (seed * 16807) % 2147483647;
    const x = seed % w;
    seed = (seed * 16807) % 2147483647;
    const y = seed % h;
    seed = (seed * 16807) % 2147483647;
    const len = 6 + (seed % 12);
    const angle = ((seed % 360) * Math.PI) / 180;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(122, 103, 76, 0.032)' : 'rgba(255, 251, 242, 0.09)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }

  // 3. 四角极轻微暖棕暗角（vignette），聚集视觉到中间卡片
  const vignette = ctx.createRadialGradient(
    w * 0.5,
    h * 0.42,
    w * 0.28,
    w * 0.5,
    h * 0.48,
    h * 0.72,
  );
  vignette.addColorStop(0, 'rgba(145, 122, 88, 0)');
  vignette.addColorStop(0.68, 'rgba(145, 122, 88, 0.04)');
  vignette.addColorStop(1, 'rgba(118, 94, 62, 0.055)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

export function renderScentShareCardDataUrl(payload: ShareCardPayload): string {
  const W = 750;
  const H = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = W * 2;
  canvas.height = H * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE');

  ctx.scale(2, 2);

  const paper = ctx.createLinearGradient(0, 0, W, H);
  paper.addColorStop(0, '#fcfaf5');
  paper.addColorStop(1, '#f5f1ea');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);

  const serif = '"Songti SC", "Noto Serif SC", SimSun, serif';
  const roman = 'Georgia, "Times New Roman", serif';
  const ink = '#23342c';
  drawDropperLogo(ctx, 375, 51, 49, ink);
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.font = '26px ' + roman;
  ctx.letterSpacing = '1.3px';
  ctx.fillText('SUNSHINE', 375, 127);
  ctx.font = '18px ' + serif;
  ctx.fillText('作品档案', 375, 152);
  ctx.font = '11px ' + serif;
  ctx.letterSpacing = '0.8px';
  ctx.fillText('作品档案 · PERSONAL SCENT ARCHIVE', 375, 174);

  const theme = resolveCardTheme(payload);
  const jade = theme.end === palettes.tea[1];
  const wash = ctx.createLinearGradient(50, 212, 700, 512);
  wash.addColorStop(0, jade ? '#354c42' : theme.start);
  wash.addColorStop(1, jade ? '#1b3028' : theme.end);
  ctx.save();
  roundRect(ctx, 50, 212, 650, 300, 11);
  ctx.shadowColor = 'rgba(42,28,16,.32)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 9;
  ctx.shadowOffsetX = 6;
  ctx.fillStyle = wash;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  if (!jade) {
    ctx.fillStyle = 'rgba(22,19,19,.29)';
    ctx.fillRect(50, 212, 650, 300);
  }
  ctx.lineWidth = 0.65;
  ctx.strokeStyle = '#fff9ed22';
  for (const angle of [-0.44, 0.64]) {
    ctx.beginPath();
    ctx.ellipse(375, 350, 119, 140, angle, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = '#fff9edde';
  ctx.lineWidth = 1;
  ctx.strokeRect(67, 229, 616, 266);
  ctx.restore();
  drawPaperTexture(ctx, W, H);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fffcf4';
  ctx.font = '11px Arial, sans-serif';
  ctx.letterSpacing = '0.45px';
  ctx.fillText('DIGITAL SCENT / PERSONAL EDITION', 85, 260);
  ctx.font = '40px ' + serif;
  ctx.letterSpacing = '2px';
  if (ctx.measureText(payload.name).width > 580) ctx.font = '30px ' + serif;
  ctx.fillText(wrapLines(ctx, payload.name, 580, 1)[0] || '', 85, 441, 580);
  ctx.font = '16px ' + serif;
  ctx.letterSpacing = '1px';
  ctx.fillText('属于你的气味作品', 85, 473);

  const bodyX = 50, bodyW = 650;
  let y = 590;
  const mainQuote = (payload.tagline || payload.quote || payload.empathyText).trim();
  ctx.fillStyle = ink;
  ctx.font = '28px ' + serif;
  let leadLines = wrapLines(ctx, mainQuote, bodyW, 2);
  // 优先在接近中点的停顿处分行，避免第二行只剩几个字。
  if (leadLines.length === 2) {
    const breaks = Array.from(mainQuote.matchAll(/[，。；！？]/g), m => m.index! + 1)
      .map(i => [mainQuote.slice(0,i), mainQuote.slice(i).trim()])
      .filter(pair => pair.every(line => line && ctx.measureText(line).width <= bodyW));
    const gap = (pair:string[]) => Math.abs(pair[0].length - pair[1].length);
    if (breaks.length) leadLines = breaks.sort((a,b)=>gap(a)-gap(b))[0];
  }
  for (const line of leadLines) {
    ctx.fillText(line, bodyX, y, bodyW);
    y += 40;
  }
  y += 16;
  ctx.letterSpacing = '0.55px';
  ctx.fillStyle = '#394239';
  ctx.font = '18px ' + serif;
  const noteText = payload.empathyText.trim() === mainQuote ? '' : payload.empathyText.trim();
  for (const line of wrapLines(ctx, noteText, bodyW, 4)) {
    ctx.fillText(line, bodyX, y, bodyW);
    y += 32;
  }
  const closingRaw = (
    payload.interpretation
    || (payload.quote && payload.quote !== mainQuote ? payload.quote : '')
    || (payload.notes?.top ? `前调 ${payload.notes.top}，留给安静下来的时候。` : '')
    || ''
  ).trim();
  const closingText = !closingRaw || [noteText,mainQuote].includes(closingRaw) ? "" : closingRaw.startsWith('“') ? closingRaw : `“${closingRaw}”`;
  y += 14;
  ctx.fillStyle = '#42483f';
  ctx.font = '16px "Songti SC", "Noto Serif SC", SimSun, serif';
  const closingLines = wrapLines(ctx, closingText, bodyW, 2);
  closingLines.forEach((ln) => {
    ctx.fillText(ln, bodyX, y);
    y += 28;
  });

  // 7. 底部细分割线 + PERSONAL SCENT ARCHIVE + 日期 + 落款
  const footLineY = H - 105;
  ctx.strokeStyle = 'rgba(133, 95, 54, 0.36)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(bodyX, footLineY);
  ctx.lineTo(W - bodyX, footLineY);
  ctx.stroke();

  ctx.fillStyle = '#42483f';
  ctx.font = '15px Georgia, serif';
  ctx.fillText('PERSONAL SCENT ARCHIVE', bodyX, footLineY + 34);

  ctx.save();
  ctx.textAlign = 'right';
  ctx.fillStyle = '#42483f';
  ctx.font = '400 16px Georgia, "Times New Roman", serif';
  ctx.fillText(payload.dateText, W - bodyX, footLineY + 34);
  ctx.restore();

  const footerSign = payload.astroSeal
    ? `${payload.astroSeal}  ·  以此气味，记下此刻的风景与温度`
    : '以此气味，记下此刻的风景与温度';
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#394239';
  ctx.font = '16px "Songti SC", "Noto Serif SC", SimSun, serif';
  ctx.fillText(footerSign, W / 2, footLineY + 68, bodyW);
  ctx.restore();

  return canvas.toDataURL('image/png');
}

export function downloadScentShareCard(payload: ShareCardPayload): void {
  const dataUrl = renderScentShareCardDataUrl(payload);
  const a = document.createElement('a');
  const safeName = payload.name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 24) || '我的气味';
  a.href = dataUrl;
  a.download = `阳光调香师_${safeName}_气味名片.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
