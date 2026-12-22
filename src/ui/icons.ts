const SVG_NS = 'http://www.w3.org/2000/svg';

export type IconName =
  | 'grid'
  | 'cameraSwitch'
  | 'library'
  | 'eye'
  | 'eyeOff'
  | 'flip'
  | 'check'
  | 'close'
  | 'refresh'
  | 'share'
  | 'contrast'
  | 'chevronLeft'
  | 'trash'
  | 'adjust'
  | 'undo';

function createSvg(paths: string[], viewBox = '0 0 24 24'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon-svg');

  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

const ICON_PATHS: Record<IconName, string[]> = {
  grid: [
    'M3 3h18v18H3z',
    'M9 3v18',
    'M15 3v18',
    'M3 9h18',
    'M3 15h18',
  ],
  cameraSwitch: [
    'M20 7h-3.2l-1.4-2H8.6L7.2 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z',
    'M9 13a3 3 0 0 1 5.2-2',
    'M15 11v-2h-2',
    'M15 14a3 3 0 0 1-5.2 2',
    'M9 16v2h2',
  ],
  library: [
    'M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5z',
    'M4 16l4.5-4.5a1.5 1.5 0 0 1 2.1 0L15 16',
    'M13 14l2-2a1.5 1.5 0 0 1 2.1 0L20 15',
    'M9 8.5a1 1 0 1 0 0.01 0',
  ],
  eye: [
    'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z',
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  ],
  eyeOff: [
    'M3 3l18 18',
    'M10.6 10.6a2 2 0 0 0 2.8 2.8',
    'M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.3 4.3',
    'M6.6 6.6A17.8 17.8 0 0 0 2 12s3.5 7 10 7c1.6 0 3.1-.4 4.4-1',
  ],
  flip: [
    'M12 3v18',
    'M8 7l-5 5 5 5V7z',
    'M16 7l5 5-5 5V7z',
  ],
  check: ['M5 13l4 4L19 7'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  refresh: [
    'M3 12a9 9 0 0 1 15.4-6.4L21 8',
    'M21 3v5h-5',
    'M21 12a9 9 0 0 1-15.4 6.4L3 16',
    'M3 21v-5h5',
  ],
  share: [
    'M12 3v12',
    'M7 8l5-5 5 5',
    'M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
  ],
  contrast: [
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
    'M12 3v18',
    'M12 7l4 4',
    'M12 12l5 5',
  ],
  chevronLeft: ['M15 6l-6 6 6 6'],
  trash: [
    'M4 7h16',
    'M10 11v6',
    'M14 11v6',
    'M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12',
    'M9 7V4h6v3',
  ],
  adjust: [
    'M6 2v14a2 2 0 0 0 2 2h14',
    'M18 22V8a2 2 0 0 0-2-2H2',
  ],
  undo: [
    'M3 7v6h6',
    'M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13',
  ],
};

export function createIcon(name: IconName): SVGSVGElement {
  return createSvg(ICON_PATHS[name]);
}
