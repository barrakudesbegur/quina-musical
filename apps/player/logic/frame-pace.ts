// Judge a short window against this screen's own cadence. A steady 30 Hz display is fine.
// One missed frame, a suspended tab or a single busy transition shouldn't change anyone's settings.
export function slowFrames(gaps: readonly number[]): boolean {
  if (gaps.length < 4 || gaps.some((gap) => gap > 500)) return false;
  const sorted = [...gaps].sort((a, b) => a - b);
  const typical = sorted[Math.floor(sorted.length / 4)]!;
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const late = gaps.filter((gap) => gap > Math.max(20, typical * 1.65)).length;
  return median > 45 || late / gaps.length >= 0.2;
}
