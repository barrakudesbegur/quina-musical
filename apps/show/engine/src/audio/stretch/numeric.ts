// The few numeric rules where JavaScript and NumPy differ, so the Blend's TypeScript port computes what
// tools/prep/stretch.py and steps/rubberband.py compute, to the bit: Python's round() (half to even) and NumPy's
// float32 sum (pairwise, float32 accumulators).

/** Python's `round(x)` (and NumPy's): halves go to the even neighbour, unlike Math.round. */
export function roundHalfEven(x: number): number {
  const r = Math.round(x); // halves go up
  return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/**
 * Python's `round(x, 6)`, as stretch.py writes its seconds: the nearest 6-decimal number to x's exact value, ties
 * to the even last digit (toFixed breaks ties away from zero; toFixed(30) shows the exact digits of a tie).
 */
export function round6(x: number): number {
  const exact = x.toFixed(30);
  const dot = exact.indexOf('.');
  if (/^50*$/.test(exact.slice(dot + 7)) && Number(exact[dot + 6]) % 2 === 0) return Number(exact.slice(0, dot + 7));
  return Number(x.toFixed(6));
}

const f = Math.fround;
const PAIRWISE_BLOCK = 128; // NumPy's PW_BLOCKSIZE

/** NumPy's FLOAT_pairwise_sum over `data[start, start + n)`: float32 accumulators, eight lanes per block. */
function pairwiseSum(data: Float32Array, start: number, n: number): number {
  if (n < 8) {
    let res = 0;
    for (let i = 0; i < n; i++) res = f(res + data[start + i]);
    return res;
  }
  if (n <= PAIRWISE_BLOCK) {
    const r = Array.from(data.subarray(start, start + 8));
    let i = 8;
    for (; i < n - (n % 8); i += 8) for (let j = 0; j < 8; j++) r[j] = f(r[j] + data[start + i + j]);
    let res = f(f(f(r[0] + r[1]) + f(r[2] + r[3])) + f(f(r[4] + r[5]) + f(r[6] + r[7])));
    for (; i < n; i++) res = f(res + data[start + i]);
    return res;
  }
  let n2 = Math.floor(n / 2);
  n2 -= n2 % 8;
  return f(pairwiseSum(data, start, n2) + pairwiseSum(data, start + n2, n - n2));
}

/** `np.sum(a * b)` for float32 arrays of one shape, given as rows (C order): the products in float32, then the pairwise sum. */
export function float32SumOfProducts(a: readonly Float32Array[], b: readonly Float32Array[]): number {
  const length = a.reduce((n, row) => n + row.length, 0);
  const products = new Float32Array(length);
  let k = 0;
  for (let c = 0; c < a.length; c++) {
    const x = a[c];
    const y = b[c];
    for (let i = 0; i < x.length; i++) products[k++] = x[i] * y[i]; // the store rounds to float32
  }
  return pairwiseSum(products, 0, length);
}
