export function pose(width: number, elapsedMs: number, sample = false) {
  const shift = sample ? -0.035 : 0.05 * Math.sin(Math.PI * elapsedMs / 2000);
  return {
    centerX: width * (0.5 + shift),
    handX: sample ? 260 : 210,
    handY: sample ? 980 : 1060,
  };
}
