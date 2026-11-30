// Reading a request body within a size cap, for ordering's routes (comandes's webhooks, the push subscriptions, Admin's
// JSON). A `content-length` over the cap is refused before anything is read; without one (a chunked body), the bytes
// are counted as they come and the stream is cancelled once past the cap, so no body is ever read whole beyond it.

/** The body's bytes, or null when it is bigger than `limit`. */
export async function readCappedBody(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const body = request.body;
  if (Number(request.headers.get('content-length') ?? 0) > limit) {
    await body?.cancel();
    return null;
  }
  if (body === null) return new Uint8Array(0);
  const reader: ReadableStreamDefaultReader<unknown> = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const result = await reader.read();
    if (result.done) break;
    const chunk = result.value;
    if (!(chunk instanceof Uint8Array)) throw new TypeError('a request body chunk that is not bytes');
    total += chunk.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(chunk);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}
