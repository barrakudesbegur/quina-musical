// Last year's hooks, tagged by hand in 2025, for the songs that return with the same recording (keyed by the audio's
// SHA-256: never by title or number, so another version of a song gets none). Seconds are on this year's file; `leadInSec`
// is how long its fade-in took, by hand too. The editor shows them as marks until the song's own marks are saved.
export type PreviousRole = 'best' | 'alternate' | 'reserve';
/** [second, lead-in seconds, its role in 2025] */
export type PreviousHook = readonly [sec: number, leadInSec: number, role: PreviousRole];

export const PREVIOUS_HOOKS: Readonly<Record<string, readonly PreviousHook[]>> = {
  // All I Want for Christmas Is You
  'c2664e1d500b1f7640ad5bdf68f4ab46297877d16d797ef455ff731e80a3cf19': [[39, 0.6, 'alternate'], [53.243, 3.5, 'best'], [93.21, 1, 'alternate'], [148.84, 1, 'reserve'], [174.839, 1, 'alternate'], [201.487, 1, 'reserve']],
  // Barbie Girl
  'b0f66ebc85599221fb9734dba0af23453e147eb6703000f3b1eea8df3302b4c2': [[10, 2, 'reserve'], [24.606, 1, 'best'], [56.203, 1, 'reserve'], [79.653, 1, 'alternate']],
  // Besos
  '2e0b965745682f630dcb117b98d98b81660fd874d9e7b5e326a8449c0aa7e7bd': [[3.115, 2, 'reserve'], [30.003, 2, 'best'], [75.55, 1, 'alternate']],
  // Elefants
  'd0de65ce1a396a9ab461410dce2eef55b5c2e6882d20987abb7c52a6d6134a36': [[20.697, 1, 'reserve'], [81.539, 2, 'best'], [109.928, 1, 'alternate'], [155.846, 0.5, 'reserve'], [167.052, 2, 'alternate']],
  // Flying Free
  '22211c3700a0a7e89c0693f5c9300156edc6da4f7e5bf8aceb898d087f48a2c8': [[64.4, 1, 'alternate'], [146.011, 0.2, 'alternate'], [193.61, 2, 'alternate'], [208.565, 1, 'best'], [249.696, 1, 'alternate'], [292.962, 1, 'alternate']],
  // Gasolina
  '0fd895bee706ee56a4fb1e5ffc7d4537977f453384c05594f033646d10f4150a': [[13.263, 3, 'alternate'], [29.977, 1, 'alternate'], [60.805, 1, 'reserve'], [110.361, 0.3, 'alternate'], [134.518, 3, 'alternate'], [152.542, 1, 'best']],
  // Give Me Everything
  '59cd4840854abaeba05e9f7279a7fe8e8a7dffd09be90dae1b8eb0afa6b37bc7': [[29.802, 0.3, 'reserve'], [75.812, 1, 'alternate'], [119.33, 1, 'best'], [158.353, 1, 'alternate'], [200.95, 0.4, 'alternate']],
  // L'Empordà
  '77b1e04d2c118d7729e41fd5751fed9febfb69ab630ed920c0602d52b2276b90': [[14.54, 1, 'alternate'], [42.127, 1, 'alternate'], [62.299, 1, 'alternate'], [115.223, 1, 'best']],
  // Mamma Mia
  '415fd1c4ead7603e340ce0d4470a4aca3da7960d224bf4cf9ede7ac3e9e590ec': [[8, 2, 'alternate'], [42.247, 0.3, 'alternate'], [50.549, 0.1, 'best'], [82.193, 1, 'alternate'], [112.298, 1, 'alternate'], [123.761, 0.2, 'alternate']],
  // Puedes Contar Conmigo
  'c4970e15e33b836a43a5ed6dbfa45dba93896c28732195caa0e2c085fdbd99ec': [[60.798, 1, 'best']],
  // Shin Chan Dance
  '2640879f29dc061053bc2c20db0662c4a44fbfda5602dba2b2ed50e4b5ad6bb8': [[10.912, 0.1, 'alternate'], [23.831, 0.7, 'best'], [46.241, 1, 'alternate'], [62.943, 0.7, 'alternate'], [71.216, 0.6, 'alternate'], [82.617, 1, 'alternate'], [94.117, 1, 'alternate'], [154.597, 1, 'alternate'], [165.37, 1, 'alternate']],
  // SUPERESTRELLA
  'd465f7f6c33f385fc9cdaeb4257bd86f717f78e6db681579664dd9fd66ece99d': [[13.749, 3, 'alternate'], [49.325, 1, 'reserve'], [56.673, 1, 'best'], [78.043, 1, 'alternate'], [100.334, 1, 'reserve'], [124.276, 1, 'alternate']],
  // Aserejé
  '2bdc90f656ad3f76940817147f69e745c502c3c250c698ac30d15661a80440f2': [[8.486, 1, 'reserve'], [32.147, 1, 'alternate'], [59.293, 1, 'alternate'], [92.766, 1, 'alternate'], [117.29, 1, 'alternate'], [138.014, 1, 'best']],
  // Titanium
  '1866118d05c9bc0f62ee4056d71f39b80b605485c8b922b8cff9036abec3ebc4': [[0, 0, 'reserve'], [65.696, 1, 'alternate'], [99.499, 1, 'reserve'], [119.17, 1, 'alternate'], [145.64, 0.5, 'best']],
  // Yo Quiero Bailar
  'ef5932af40c9a690fdba5135d057a4b992745268eeb5556b47b3c23350c42c35': [[49.144, 2, 'alternate'], [65.828, 1, 'alternate'], [87.447, 1, 'alternate'], [107.401, 1, 'best'], [152.651, 1, 'alternate'], [180.155, 1, 'alternate']],
  // Ave María
  '557d21594e610f84efdb261e604494a95653304649bd6996094395deb148c740': [[31.649, 1, 'reserve'], [59.047, 0.5, 'reserve'], [74.693, 1, 'best'], [128.058, 1, 'alternate'], [167.402, 1, 'reserve']],
  // Boig Per Tu
  '073a2b9b407768ef70cb29efe6260e4329820dbe783c25123c278335d78f29d1': [[53.245, 2, 'alternate'], [88.298, 0.1, 'reserve'], [136.028, 2, 'alternate'], [184.039, 1, 'reserve'], [201.107, 0.4, 'best']],
  // Como Camarón
  'd63e8caebda1e471954f682eb394969a978c414112c087d8555576b631b82113': [[27.102, 1, 'alternate'], [43.375, 1, 'alternate'], [68.131, 1, 'alternate'], [87.515, 1, 'alternate'], [103.929, 1, 'alternate'], [127.463, 1, 'alternate'], [155.455, 1, 'alternate'], [171.383, 0.5, 'best']],
  // Fiebre
  'd4f038d914b6d7f37ba38582877d2aedffd5d725d8b1873618b98f7ef5a9a977': [[28.3, 6, 'alternate'], [59.886, 1.5, 'alternate'], [97.406, 1.6, 'alternate'], [107.267, 0.3, 'best'], [127.097, 0.2, 'alternate'], [166.927, 1, 'alternate'], [206.421, 1, 'reserve']],
  // Hay Que Venir al Sur
  'bac6ff2270b60618b03140d8890afe22d68cf3e8a3b3c0b9a805e955f0aa0cbf': [[48.887, 0.3, 'alternate'], [118.454, 1, 'reserve'], [143.961, 1, 'alternate'], [158.915, 1, 'alternate'], [176.748, 0.5, 'best'], [192.249, 0.8, 'alternate']],
  // La Plena
  '08874cffdcaf1fe2d6bec3d8f489ef8e856cdda4dee78676592556babf5aee00': [[48.154, 1, 'best']],
  // Las de la Intuición
  '698224b7e652083c187413919ff554002df2888786a0760dfd5163230c78aa44': [[123.7, 1, 'best']],
  // Me Colé en una Fiesta
  '003a0363915daa162bb29969212ba1a7e4f9a8a9744421d75125978aa6de5a88': [[3.6703, 3, 'reserve'], [53.4623, 1, 'alternate'], [60.1323, 0.2, 'best'], [106.629, 1, 'alternate'], [166.349, 0.4, 'alternate']],
  // Ni tú ni nadie
  'f20667fdbda3f70e38aec39eed04fac09a82583e306df60899fbfe3d91888306': [[119.651, 1, 'best']],
  // Ni Una Sola Palabra
  'a8d3465f5eefaf0616ace662d7128182e41397fa8dcdc2d5ae7bfb717d2d6d55': [[111.347, 1, 'best']],
  // Tenía Tanto Que Darte
  '81bede5b6ac1058e4271834bf950e8447a14b702c398e349e943bf27bb60c807': [[35.42, 0.7, 'alternate'], [88.446, 1, 'alternate'], [96.53, 1, 'best'], [128.04, 1, 'reserve'], [143.057, 1, 'alternate']],
  // Timber
  'e2675b36b29fe12d9a2f0a511dd301b3509a28d8240167149dda4674ff6671fc': [[88.79, 0.5, 'alternate'], [96.821, 1, 'best'], [120.792, 1, 'alternate'], [162.745, 1, 'alternate'], [170.728, 0.5, 'alternate']],
  // Una Vaina Loca
  '65e56cb37d848f51c4caeaea022ea08ee6e6e4c9ac393adc49b4b2b918dcc9eb': [[24.88, 1, 'best']],
  // Un Beso Y Una Flor
  '013f51b44f2e38eaf290a8297c4ebbe3c2f67e7cbe43800eca47c699a02180a9': [[60.229, 1, 'alternate'], [109.997, 1, 'alternate'], [158.477, 1, 'best'], [181.394, 0.2, 'alternate'], [204.422, 0.6, 'alternate']],
  // Viva La Vida
  '7aee6c5779342604c668d7d2d60831e351ce24651f6b61d25a47e7689ca096f8': [[7.401, 0.5, 'alternate'], [55.1, 1, 'alternate'], [101.96, 1, 'reserve'], [139.508, 1, 'alternate'], [177.862, 1, 'best'], [207.843, 1, 'alternate']],
  // YMCA
  'e2d11819549295fdfada8192cd6733b6cba72664a96c77d060cb44ee92917f4d': [[35.753, 1, 'alternate'], [52.632, 1, 'alternate'], [80.094, 1, 'alternate'], [102.825, 1, 'alternate'], [125.442, 1, 'best'], [147.598, 1, 'reserve']],
};
