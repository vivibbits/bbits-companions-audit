export const BLADE_STICKER_BYTES = 4 * 1024 * 1024;
export const BLADE_STICKER_DATA_LIMIT = 72_000;
const MAX_IMAGE_SIDE = 4096;
const MAX_IMAGE_PIXELS = 8_000_000;

export function isBladeStickerData(value: unknown): value is string {
  return typeof value === 'string' && value.length <= BLADE_STICKER_DATA_LIMIT &&
    /^data:image\/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export function bladeImageHeader(bytes: Uint8Array): { mime: string; width: number; height: number } | null {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = (i: number) => bytes[i] ?? -1;
  const word = (i: number, text: string) => Array.from(text).every((ch, n) => at(i + n) === ch.charCodeAt(0));
  function result(mime: string, width: number, height: number) {
    return width > 0 && height > 0 && width <= MAX_IMAGE_SIDE && height <= MAX_IMAGE_SIDE &&
      width * height <= MAX_IMAGE_PIXELS ? { mime, width, height } : null;
  }
  if (bytes.length >= 24 && at(0) === 137 && word(1, 'PNG\r\n\x1a\n') && word(12, 'IHDR'))
    return result('image/png', d.getUint32(16), d.getUint32(20));
  if (bytes.length >= 30 && word(0,'RIFF') && word(8,'WEBP')) {
    if (word(12, 'VP8X')) {
      if (at(20) & 2) return null; // static image only
      const u24 = (i: number) => at(i) | at(i+1) << 8 | at(i+2) << 16;
      return result('image/webp', u24(24)+1, u24(27)+1);
    }
    if (word(12, 'VP8L') && at(20) === 0x2f) {
      const bits = d.getUint32(21, true);
      return result('image/webp', (bits & 0x3fff)+1, ((bits >>> 14) & 0x3fff)+1);
    }
    if (word(12, 'VP8 ') && at(23) === 0x9d && at(24) === 1 && at(25) === 0x2a)
      return result('image/webp', d.getUint16(26,true) & 0x3fff, d.getUint16(28,true) & 0x3fff);
    return null;
  }
  if (at(0) === 255 && at(1) === 216) {
    let p = 2;
    while (p + 3 < bytes.length) {
      if (at(p++) !== 255) return null;
      while (at(p) === 255 && p < bytes.length) p++;
      const code = at(p++);
      if (code < 0 || code === 0xda || code === 0xd9 || p + 2 > bytes.length) return null;
      const n = d.getUint16(p);
      if (n < 2 || p + n > bytes.length) return null;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(code) && n >= 7)
        return result('image/jpeg', d.getUint16(p + 5), d.getUint16(p + 3));
      p += n;
    }
  }
  return null;
}

export function isStoredBladeSticker(value: unknown): value is string {
  if (!isBladeStickerData(value)) return false;
  try {
    // localStorage can be corrupted or edited. Validate before handing saved data to the browser decoder.
    const i = value.indexOf(',');
    const raw = atob(value.slice(i+1));
    const header = bladeImageHeader(Uint8Array.from(raw, ch => ch.charCodeAt(0)));
    return !!header && value.startsWith('data:' + header.mime + ';') && Math.max(header.width,header.height) <= 192;
  } catch { return false; }
}

export async function importBladeSticker(file: File): Promise<string> {
  if (!file.size || file.size > BLADE_STICKER_BYTES) throw new Error('Choose a PNG, JPG, or WebP up to 4 MB.');
  const header = bladeImageHeader(new Uint8Array(await file.arrayBuffer()));
  if (!header) throw new Error('Choose a readable static PNG, JPG, or WebP under 8 megapixels.');
  // Decode only a bounded raster from local bytes; never take a URL or preserve the original file.
  const blob = new Blob([file], { type: header.mime });
  let bitmap: ImageBitmap | undefined;
  let url: string | undefined;
  try {
    let source: ImageBitmap | HTMLImageElement;
    if (typeof createImageBitmap === 'function') source = bitmap = await createImageBitmap(blob);
    else {
      url = URL.createObjectURL(blob);
      const img = new Image();
      img.src = url;
      await img.decode();
      source = img;
    }
    const width = source.width, height = source.height;
    if (!width || !height || width * height > MAX_IMAGE_PIXELS || Math.max(width,height) > MAX_IMAGE_SIDE)
      throw new Error('That image is too large.');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The image editor is unavailable.');
    for (const side of [192, 144, 96]) {
      const scale = Math.min(1, side / Math.max(width,height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/webp', .84);
      if (isStoredBladeSticker(data)) return data;
    }
    throw new Error('The sticker could not be saved. Try a simpler image.');
  } catch (err) {
    if (err instanceof Error && err.name !== 'EncodingError') throw err;
    throw new Error('That photo could not be read.');
  } finally {
    bitmap?.close();
    if (url) URL.revokeObjectURL(url);
  }
}
