/**
 * 纯前端 HTML5 Canvas「作品档案 · 气味典藏卡」PNG 生成器（零外部依赖）。
 *
 * 视觉规范：米白宣纸浅底（#F4F0E6）+ 顶部居中 SUNSHINE 滴管徽标 + 中间圆角横版深色质感卡（随香调动态配色）+ 衬线主引文与手记。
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
  tea:    ['#639074','#103f36','#d3edb4',/茶|林|叶|竹|青苔|草|绿/],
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
  for (let i = 0; i < 2400; i += 1) {
    seed = (seed * 16807) % 2147483647;
    const x = seed % w;
    seed = (seed * 16807) % 2147483647;
    const y = seed % h;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(116, 98, 72, 0.035)' : 'rgba(255, 252, 245, 0.14)';
    ctx.fillRect(x, y, 1.4, 1.4);
  }

  // 2. 极细宣纸短纤维纹路（低透明度，自然不脏）
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 180; i += 1) {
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
  vignette.addColorStop(1, 'rgba(118, 94, 62, 0.14)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

export function renderScentShareCardDataUrl(payload: ShareCardPayload): string {
  const W = 750;
  const H = 1040;
  const canvas = document.createElement('canvas');
  canvas.width = W * 2;
  canvas.height = H * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE');

  ctx.scale(2, 2);
  // 1. 宣纸米黄纵向渐变底（#EFE8DA -> #EBE2D0 -> #E3D8C3）+ 纤维颗粒与暖棕暗角
  const paperGrad = ctx.createLinearGradient(0, 0, 0, H);
  paperGrad.addColorStop(0, '#EFE8DA');
  paperGrad.addColorStop(0.5, '#EBE2D0');
  paperGrad.addColorStop(1, '#E3D8C3');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(0, 0, W, H);
  drawPaperTexture(ctx, W, H);

  // 2. 顶部居中：SUNSHINE 滴管矢量 Logo + 作品档案 · PERSONAL SCENT ARCHIVE
  drawDropperLogo(ctx, W / 2, 48, 36, '#1E2A23');

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#2B2A27';
  ctx.font = '500 22px Georgia, "Times New Roman", serif';
  ctx.fillText('S U N S H I N E', W / 2, 114);

  ctx.fillStyle = '#524E46';
  ctx.font = '400 15px "Songti SC", "Noto Serif SC", "SimSun", serif';
  ctx.fillText('作 品 档 案    /    PERSONAL SCENT ARCHIVE', W / 2, 147);

  ctx.fillStyle = '#8B8579';
  ctx.font = '500 11px "PingFang SC", "Microsoft YaHei", sans-serif';

  ctx.restore();

  // 3. 中间带投影的圆角横版深色质感卡（随香调动态配色）
  const theme = resolveCardTheme(payload);
  const cardX = 52;
  const cardY = 200;
  const cardW = W - 104;
  const cardH = 266;

  ctx.save();
  ctx.shadowColor = 'rgba(15, 24, 19, 0.24)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 12;
  const cardGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  cardGrad.addColorStop(0, theme.start);
  cardGrad.addColorStop(1, theme.end);
  ctx.fillStyle = cardGrad;
  roundRect(ctx, cardX, cardY, cardW, cardH, 14);
  ctx.fill();
  ctx.restore();

  // 卡片内部同心星轨细弧线（裁剪在卡片内）
  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, cardH, 14);
  ctx.clip();

  const cx = cardX + cardW * .78, cy = cardY + cardH * .38;
  const light = ctx.createRadialGradient(cx,cy,0,cx,cy,252);
  light.addColorStop(0,theme.accent+'88');
  light.addColorStop(1,theme.accent+'00');
  ctx.fillStyle = light;
  ctx.fillRect(cardX,cardY,cardW,cardH);
  ctx.strokeStyle = theme.accent+'58';
  ctx.lineWidth = .9;
  for (let i=0;i<27;i++) {
    ctx.beginPath();
    ctx.ellipse(cx,cy,56+i*4,94+i*3,.04*i,0,2*Math.PI);
    ctx.stroke();
  }

  // 卡片内细框
  ctx.strokeStyle = theme.accent+'72';
  ctx.lineWidth = 1;
  roundRect(ctx, cardX + 10, cardY + 10, cardW - 20, cardH - 20, 9);
  ctx.stroke();
  ctx.restore();

  // 卡片左上角标：DIGITAL SCENT / PERSONAL EDITION
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.font = '500 11px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('DIGITAL SCENT  /  PERSONAL EDITION', cardX + 28, cardY + 38);

  // 卡片右上角微弱香调名（若存在）
  if (payload.scentFamily) {
    ctx.save();
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.50)';
    ctx.font = '400 12px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(payload.scentFamily, cardX + cardW - 28, cardY + 38, 235);
    ctx.restore();
  }

  // 卡片左下：大号衬线作品名 + 属于你的气味作品
  ctx.fillStyle = '#FAF7F0';
  ctx.font = '600 42px "Songti SC", "Noto Serif SC", "SimSun", Georgia, serif';
  const titleLines = wrapLines(ctx, payload.name, cardW - 60, 1);
  ctx.fillText(titleLines[0] || payload.name, cardX + 28, cardY + cardH - 58);

  ctx.fillStyle = 'rgba(250, 247, 240, 0.72)';
  ctx.font = '400 14px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('属于你的气味作品', cardX + 28, cardY + cardH - 28);

  // 4. 下方主引文（两行大号衬线）
  const bodyX = 56;
  const bodyW = W - 112;
  let y = cardY + cardH + 74;

  const mainQuote = (payload.tagline || payload.quote || payload.empathyText).trim();
  ctx.fillStyle = '#2A2824';
  ctx.font = '600 28px "Songti SC", "Noto Serif SC", "SimSun", Georgia, serif';
  const leadLines = wrapLines(ctx, mainQuote, bodyW, 2);
  leadLines.forEach((ln) => {
    ctx.fillText(ln, bodyX, y);
    y += 44;
  });

  // 5. 正文手记
  y += 14;
  ctx.fillStyle = '#4B473F';
  ctx.font = '400 22px "Songti SC", "PingFang SC", "Microsoft YaHei", serif';
  const noteText = payload.empathyText.trim() === mainQuote ? "" : payload.empathyText.trim();
  const noteLines = wrapLines(ctx, noteText, bodyW, 4);
  noteLines.forEach((ln) => {
    ctx.fillText(ln, bodyX, y);
    y += 35;
  });

  // 6. 带引号收尾句
  const closingRaw = (
    payload.interpretation
    || (payload.quote && payload.quote !== mainQuote ? payload.quote : '')
    || (payload.notes?.top ? `前调 ${payload.notes.top}，留给安静下来的时候。` : '')
    || ''
  ).trim();
  const closingText = !closingRaw || [noteText,mainQuote].includes(closingRaw) ? "" : closingRaw.startsWith('“') ? closingRaw : `“${closingRaw}”`;
  y += 14;
  ctx.fillStyle = '#6D675C';
  ctx.font = '400 19px "Songti SC", "PingFang SC", "Microsoft YaHei", serif';
  const closingLines = wrapLines(ctx, closingText, bodyW, 2);
  closingLines.forEach((ln) => {
    ctx.fillText(ln, bodyX, y);
    y += 28;
  });

  // 7. 底部细分割线 + PERSONAL SCENT ARCHIVE + 日期 + 落款
  const footLineY = H - 110;
  ctx.strokeStyle = 'rgba(43, 41, 37, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(bodyX, footLineY);
  ctx.lineTo(W - bodyX, footLineY);
  ctx.stroke();

  ctx.fillStyle = '#6D675C';
  ctx.font = '500 12px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('PERSONAL SCENT ARCHIVE', bodyX, footLineY + 34);

  ctx.save();
  ctx.textAlign = 'right';
  ctx.fillStyle = '#6D675C';
  ctx.font = '400 13px Georgia, "Times New Roman", serif';
  ctx.fillText(payload.dateText, W - bodyX, footLineY + 34);
  ctx.restore();

  const footerSign = payload.astroSeal
    ? `${payload.astroSeal}  ·  以此气味，记下此刻的风景与温度`
    : '以此气味，记下此刻的风景与温度';
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8B8579';
  ctx.font = '400 13px "Songti SC", "PingFang SC", sans-serif';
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
