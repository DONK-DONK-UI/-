/**
 * 品牌标识。
 *
 * 为什么不用 <img src="logo-mark-black.svg">
 * ------------------------------------------
 * 交付的 SVG viewBox 是 1024×1024，但图形只占中间 356×453
 * （宽 34.8%、高 44.2%），四周是大片空白。直接当 30px 的图渲染，
 * 可见部分只有 10×13px —— 这才是登录页那个 logo 小得几乎看不见的原因。
 *
 * 所以这里内联 SVG 并改用裁紧的 viewBox，让「写多大就是多大」。
 *
 * 颜色
 * ----
 * 同一套矢量，黑/白两个版本。主题色由 CSS 变量决定，
 * 不再各处硬编码 —— 之前登录页在暖白底上用了白标，等于没有 logo。
 */
import type { CSSProperties } from 'react';

/** 裁剪后的画布：只包住图形本身，四周留 30 单位呼吸。 */
const VIEW_BOX = '304 224 416 513';
/** 高宽比，用于按高度算宽度。 */
const RATIO = 416 / 513;

export interface LogoProps {
  /** 显示高度（px）。宽度按比例自动算。 */
  size?: number;
  /**
   * 用哪种颜色。
   *   auto  跟随 CSS 变量 --logo-ink（浅色主题自动变深色）
   *   black 固定黑色
   *   white 固定白色
   */
  tone?: 'auto' | 'black' | 'white';
  className?: string;
  style?: CSSProperties;
  /** 图标旁的文字，可选。 */
  wordmark?: string;
  /** 装饰性使用时设为 true，读屏会跳过。 */
  decorative?: boolean;
}

const TONE_COLOR: Record<string, string> = {
  black: '#241F1A',
  white: '#F7F3EC',
};

export function Logo({
  size = 26,
  tone = 'auto',
  className,
  style,
  wordmark,
  decorative = true,
}: LogoProps) {
  const width = size * RATIO;
  const fill = tone === 'auto' ? 'var(--logo-ink, #241F1A)' : TONE_COLOR[tone];

  const svg = (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={VIEW_BOX}
      width={width}
      height={size}
      fill={fill}
      aria-hidden={decorative ? 'true' : undefined}
      focusable="false"
      className={className}
      style={style}
    >
      {/* 左右两片花瓣状的弧 */}
      <path d="M 492 256 A 142 134 0 0 0 444 518 L 451 514
               A 135 126 0 0 1 499 256 Z" />
      <path d="M 532 256 A 142 134 0 0 1 580 518 L 573 514
               A 135 126 0 0 0 525 256 Z" />
      {/* 中央的水滴，evenodd 挖出内部反光 */}
      <path
        fillRule="evenodd"
        d="M 509 264 Q 512 257 515 264
           C 523 302 541 456 566 619
           C 568 668 545 702 513 707
           C 478 709 454 676 460 619
           C 460 580 467 540 473 509
           C 483 451 495 382 509 264 Z
           M 512 388 C 506 425 492 500 484 579
           C 478 630 482 672 498 691
           C 487 678 482 648 482 611
           C 482 553 491 484 500 430
           C 504 412 508 397 512 388 Z
           M 520 430 C 516 472 512 531 512 611
           C 512 653 514 679 521 692
           C 516 683 515 659 516 625
           C 516 555 518 498 520 446
           C 520 439 520 434 520 430 Z"
      />
    </svg>
  );

  if (!wordmark) return svg;

  return (
    <span className="logo-lockup">
      {svg}
      <span className="logo-lockup__text">{wordmark}</span>
    </span>
  );
}
