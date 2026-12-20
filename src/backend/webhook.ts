// Check bytes while streaming, including requests without a Content-Length header.
export async function readWebhook(req: Request) {
  const limit = 256 * 1024;
  const reader = req.body?.getReader();
  if (!reader) return 400;
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    if (Number(req.headers.get("content-length")) > limit) {
      await reader.cancel();
      return 413;
    }
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        return 413;
      }
      parts.push(value);
    }
    return length ? Buffer.concat(parts, length) : 400;
  } catch {
    return 400;
  } finally {
    reader.releaseLock();
  }
}
