// One-off 2026 listening pass. Match the actual recording, never just a title or a reused song number.
import type { AuditionAnalysis } from './song-data.ts';
import type { ReviewCandidate } from './override.ts';
import { BEST_TAG, ALTERNATE_TAG, RESERVE_TAG } from '../plan/hook-tags.ts';
import { nearest } from './review.ts';

interface Suggestion {
  ai?: { sec: number; pickupBeats: number; note: string; voiceSec?: number };
  best?: number[];
  main?: number[];
  secondary?: number[];
}

// 2025 tags in seconds on the current audio. Eight-second windows matched at the same offset
// across each track. Adjustments: Aserejé −2.403 s, Me Colé −0.3297 s, Un Beso −0.069 s.
const recordings: Record<string, Suggestion> = {
  'fec9e1ca363d58b39e1652752ab8e1c487362688985341876af8a9f6579bc2ce': { ai: { sec: 62.8089, pickupBeats: 2, voiceSec: 60.5, note: 'Rising “oh” over the outgoing song. Drum fill at 1:02.10, bass on the hook.' } }, // a la freSka
  '6139a0b8d53a6f9fb63bf6fa946d8ea0d58960f81537b6a9df2cffbc4df406d3': { ai: { sec: 20.02, pickupBeats: 2, note: 'First chorus. Keep the two sung beats before the kick.' } }, // AL GOLPITO
  'c2664e1d500b1f7640ad5bdf68f4ab46297877d16d797ef455ff731e80a3cf19': { ai: { sec: 92.3267, pickupBeats: 1, note: 'Title line with backing vocals. Leave room for the first syllable.' }, best: [53.243], main: [39.0, 93.21, 174.839], secondary: [148.84, 201.487] }, // All I Want for Christmas Is You
  'b0f66ebc85599221fb9734dba0af23453e147eb6703000f3b1eea8df3302b4c2': { best: [24.606], main: [79.653], secondary: [10.0, 56.203] }, // Barbie Girl
  '2e0b965745682f630dcb117b98d98b81660fd874d9e7b5e326a8449c0aa7e7bd': { best: [30.003], main: [75.55], secondary: [3.115] }, // Besos
  'd0de65ce1a396a9ab461410dce2eef55b5c2e6882d20987abb7c52a6d6134a36': { best: [81.539], main: [167.052, 109.928], secondary: [20.697, 155.846] }, // Elefants
  '22211c3700a0a7e89c0693f5c9300156edc6da4f7e5bf8aceb898d087f48a2c8': { best: [208.565], main: [193.61, 249.696, 292.962, 64.4, 146.011] }, // Flying Free
  '0fd895bee706ee56a4fb1e5ffc7d4537977f453384c05594f033646d10f4150a': { best: [152.542], main: [134.518, 13.263, 29.977, 110.361], secondary: [60.805] }, // Gasolina
  '59cd4840854abaeba05e9f7279a7fe8e8a7dffd09be90dae1b8eb0afa6b37bc7': { best: [119.33], main: [158.353, 200.95, 75.812], secondary: [29.802] }, // Give Me Everything
  '77b1e04d2c118d7729e41fd5751fed9febfb69ab630ed920c0602d52b2276b90': { best: [115.223], main: [14.54, 42.127, 62.299] }, // L'Empordà
  '415fd1c4ead7603e340ce0d4470a4aca3da7960d224bf4cf9ede7ac3e9e590ec': { best: [50.549], main: [8.0, 42.247, 82.193, 123.761, 112.298] }, // Mamma Mia
  'c4970e15e33b836a43a5ed6dbfa45dba93896c28732195caa0e2c085fdbd99ec': { best: [60.798] }, // Puedes Contar Conmigo
  '2640879f29dc061053bc2c20db0662c4a44fbfda5602dba2b2ed50e4b5ad6bb8': { best: [23.831], main: [10.912, 46.241, 62.943, 71.216, 82.617, 154.597, 165.37, 94.117] }, // Shin Chan Dance
  'd465f7f6c33f385fc9cdaeb4257bd86f717f78e6db681579664dd9fd66ece99d': { best: [56.673], main: [13.749, 78.043, 124.276], secondary: [100.334, 49.325] }, // SUPERESTRELLA
  '2bdc90f656ad3f76940817147f69e745c502c3c250c698ac30d15661a80440f2': { best: [138.014], main: [32.147, 92.766, 117.29, 59.293], secondary: [8.486] }, // Aserejé
  '1866118d05c9bc0f62ee4056d71f39b80b605485c8b922b8cff9036abec3ebc4': { best: [145.64], main: [65.696, 119.17], secondary: [0.0, 99.499] }, // Titanium
  'ef5932af40c9a690fdba5135d057a4b992745268eeb5556b47b3c23350c42c35': { best: [107.401], main: [49.144, 65.828, 87.447, 152.651, 180.155] }, // Yo Quiero Bailar
  '557d21594e610f84efdb261e604494a95653304649bd6996094395deb148c740': { best: [74.693], main: [128.058], secondary: [31.649, 167.402, 59.047] }, // Ave María
  '073a2b9b407768ef70cb29efe6260e4329820dbe783c25123c278335d78f29d1': { best: [201.107], main: [53.245, 136.028], secondary: [88.298, 184.039] }, // Boig Per Tu
  'd63e8caebda1e471954f682eb394969a978c414112c087d8555576b631b82113': { best: [171.383], main: [27.102, 43.375, 68.131, 87.515, 103.929, 127.463, 155.455] }, // Como Camarón
  'd4f038d914b6d7f37ba38582877d2aedffd5d725d8b1873618b98f7ef5a9a977': { best: [107.267], main: [28.3, 59.886, 97.406, 127.097, 166.927], secondary: [206.421] }, // Fiebre
  'bac6ff2270b60618b03140d8890afe22d68cf3e8a3b3c0b9a805e955f0aa0cbf': { best: [176.748], main: [48.887, 143.961, 158.915, 192.249], secondary: [118.454] }, // Hay Que Venir al Sur
  '08874cffdcaf1fe2d6bec3d8f489ef8e856cdda4dee78676592556babf5aee00': { best: [48.154] }, // La Plena
  '698224b7e652083c187413919ff554002df2888786a0760dfd5163230c78aa44': { best: [123.7] }, // Las de la Intuición
  '003a0363915daa162bb29969212ba1a7e4f9a8a9744421d75125978aa6de5a88': { best: [60.1323], main: [53.4623, 106.6293, 166.3493], secondary: [3.6703] }, // Me Colé en una Fiesta
  'f20667fdbda3f70e38aec39eed04fac09a82583e306df60899fbfe3d91888306': { best: [119.651] }, // Ni tú ni nadie
  'a8d3465f5eefaf0616ace662d7128182e41397fa8dcdc2d5ae7bfb717d2d6d55': { best: [111.347] }, // Ni Una Sola Palabra
  '81bede5b6ac1058e4271834bf950e8447a14b702c398e349e943bf27bb60c807': { best: [96.53], main: [35.42, 88.446, 143.057], secondary: [128.04] }, // Tenía Tanto Que Darte
  'e2675b36b29fe12d9a2f0a511dd301b3509a28d8240167149dda4674ff6671fc': { best: [96.821], main: [88.79, 120.792, 162.745, 170.728] }, // Timber
  '65e56cb37d848f51c4caeaea022ea08ee6e6e4c9ac393adc49b4b2b918dcc9eb': { best: [24.88] }, // Una Vaina Loca
  '013f51b44f2e38eaf290a8297c4ebbe3c2f67e7cbe43800eca47c699a02180a9': { best: [158.477], main: [60.229, 109.997, 181.394, 204.422] }, // Un Beso Y Una Flor
  '7aee6c5779342604c668d7d2d60831e351ce24651f6b61d25a47e7689ca096f8': { best: [177.862], main: [139.508, 207.843, 7.401, 55.1], secondary: [101.96] }, // Viva La Vida
  'e2d11819549295fdfada8192cd6733b6cba72664a96c77d060cb44ee92917f4d': { best: [125.442], main: [35.753, 52.632, 80.094, 102.825], secondary: [147.598] }, // YMCA
};

export function reviewCandidates(a: AuditionAnalysis, detected: readonly ReviewCandidate[]): readonly ReviewCandidate[] {
  const match = recordings[a.source.sha256 ?? ''];
  if (!match) return detected;
  const out: ReviewCandidate[] = [];
  const add = (kind: string, index: number, tag: string, sec: number, label: string) => {
    const downbeatSec = a.downbeats[nearest(a.downbeats, sec)];
    if (downbeatSec >= a.source.durationSec - 1) return;
    out.push({ id: `${a.songId}-${kind}-${index}`, downbeatSec, suggestedTag: tag, label, ...(kind === 'ai' ? { ai: match.ai } : {}) });
  };
  if (match.ai) add('ai', 0, BEST_TAG, match.ai.sec, 'AI pick');
  match.best?.forEach((t, i) => add('priorbest', i, BEST_TAG, t, '2025 best'));
  match.main?.forEach((t, i) => add('priormain', i, ALTERNATE_TAG, t, '2025 alternate'));
  match.secondary?.forEach((t, i) => add('priorreserve', i, RESERVE_TAG, t, '2025 reserve'));
  return [...out, ...detected];
}
