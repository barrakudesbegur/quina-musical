// How much of the Codex sign-in's quota is used (every listening tool here spends it). Reads only.
//
//   node tools/listen/limits.ts
import { rateLimits } from './astra.ts';

const { primary, secondary } = await rateLimits();
for (const w of [primary, secondary]) {
  if (w) console.log(`${w.usedPercent}% used of ${Math.round(w.windowDurationMins / 60)} hours${w.resetsAt ? `, resets ${new Date(w.resetsAt * 1000).toLocaleString('en-GB')}` : ''}`);
}
