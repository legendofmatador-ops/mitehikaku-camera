import type { GridDivisions, GuideMode } from '../types/app';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const GUIDE_OPTIONS: ReadonlyArray<{ mode: GuideMode; label: string }> = [
  { mode: 'none', label: 'なし' },
  { mode: 'grid', label: 'グリッド' },
  { mode: 'cross', label: '十字' },
  { mode: 'face', label: '顔' },
  { mode: 'portrait', label: '上半身' },
  { mode: 'fullbody', label: '全身' },
];

export const GRID_DIVISION_OPTIONS: readonly GridDivisions[] = [3, 6, 9, 12];

export function guideShortLabel(mode: GuideMode, divisions: GridDivisions): string {
  switch (mode) {
    case 'none':
      return 'ガイドなし';
    case 'grid':
      return `${divisions}×${divisions}`;
    case 'cross':
      return '十字';
    case 'face':
      return '顔';
    case 'portrait':
      return '上半身';
    case 'fullbody':
      return '全身';
  }
}

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, String(value));
  }
  return node;
}

/**
 * DESIGN_IOS27 7章の仕様に沿って撮影枠上のガイド SVG を描画する。
 * viewBox="0 0 300 400"、vector-effect="non-scaling-stroke"、pointer-events="none"。
 */
export function renderGuideSvg(
  svg: SVGSVGElement,
  mode: GuideMode,
  divisions: GridDivisions,
): void {
  svg.replaceChildren();
  svg.setAttribute('viewBox', '0 0 300 400');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');

  switch (mode) {
    case 'none':
      return;

    case 'grid': {
      const n = divisions;
      for (let i = 1; i < n; i++) {
        // 3等分の位置（i/n = 1/3, 2/3）は幅 1.5px・不透明度 0.8、それ以外は 1px・0.45
        const isThird = i * 3 === n || i * 3 === 2 * n;
        const strokeWidth = isThird ? 1.5 : 1;
        const strokeOpacity = isThird ? 0.8 : 0.45;
        const x = (300 * i) / n;
        const y = (400 * i) / n;

        svg.appendChild(
          el('line', {
            x1: x,
            y1: 0,
            x2: x,
            y2: 400,
            'stroke-width': strokeWidth,
            'stroke-opacity': strokeOpacity,
          }),
        );
        svg.appendChild(
          el('line', {
            x1: 0,
            y1: y,
            x2: 300,
            y2: y,
            'stroke-width': strokeWidth,
            'stroke-opacity': strokeOpacity,
          }),
        );
      }
      return;
    }

    case 'cross': {
      svg.appendChild(
        el('line', { x1: 150, y1: 0, x2: 150, y2: 400, 'stroke-width': 1.5 }),
      );
      svg.appendChild(
        el('line', { x1: 0, y1: 200, x2: 300, y2: 200, 'stroke-width': 1.5 }),
      );
      return;
    }

    case 'face': {
      svg.appendChild(
        el('ellipse', { cx: 150, cy: 190, rx: 95, ry: 128, 'stroke-width': 1.5 }),
      );
      svg.appendChild(
        el('line', {
          x1: 55,
          y1: 172,
          x2: 245,
          y2: 172,
          'stroke-width': 1.25,
          'stroke-dasharray': '5 4',
        }),
      );
      svg.appendChild(
        el('line', {
          x1: 150,
          y1: 40,
          x2: 150,
          y2: 360,
          'stroke-width': 1,
          'stroke-opacity': 0.65,
        }),
      );
      return;
    }

    case 'portrait': {
      svg.appendChild(
        el('ellipse', { cx: 150, cy: 130, rx: 58, ry: 74, 'stroke-width': 1.5 }),
      );
      svg.appendChild(
        el('line', {
          x1: 70,
          y1: 122,
          x2: 230,
          y2: 122,
          'stroke-width': 1.25,
          'stroke-dasharray': '5 4',
        }),
      );
      svg.appendChild(
        el('path', {
          d: 'M40 360 C40 270 90 232 150 232 C210 232 260 270 260 360',
          'stroke-width': 1.5,
        }),
      );
      return;
    }

    case 'fullbody': {
      svg.appendChild(
        el('ellipse', { cx: 150, cy: 52, rx: 22, ry: 28, 'stroke-width': 1.5 }),
      );
      svg.appendChild(
        el('line', { x1: 100, y1: 100, x2: 200, y2: 100, 'stroke-width': 1.5 }),
      );
      svg.appendChild(
        el('line', { x1: 112, y1: 196, x2: 188, y2: 196, 'stroke-width': 1.5 }),
      );
      svg.appendChild(
        el('line', { x1: 80, y1: 376, x2: 220, y2: 376, 'stroke-width': 1.5 }),
      );
      svg.appendChild(
        el('line', {
          x1: 150,
          y1: 24,
          x2: 150,
          y2: 376,
          'stroke-width': 1,
          'stroke-opacity': 0.65,
        }),
      );
      return;
    }
  }
}
