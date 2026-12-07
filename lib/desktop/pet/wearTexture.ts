const MAX_TEXTURE_LENGTH = 64 * 1024;
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export function isWearTexture(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_TEXTURE_LENGTH
    && /^data:image\/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export async function importWearTexture(file: File): Promise<string> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('Choose a PNG, JPEG, or WebP image.');
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('Choose an image under 20 MB.');

  const image = await createImageBitmap(file).catch(() => { throw new Error('This image could not be opened.'); });
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image editing is unavailable.');
    for (const dimension of [384, 256, 128]) {
      const factor = Math.min(1, dimension / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * factor));
      canvas.height = Math.max(1, Math.round(image.height * factor));
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/webp', 0.88);
      if (isWearTexture(url)) return url;
    }
    throw new Error('This image could not be prepared as a texture.');
  } finally {
    image.close();
  }
}

const decodedTextures = new Map<string, Promise<HTMLImageElement | undefined>>();

export function loadWearTexture(url: string): Promise<HTMLImageElement | undefined> {
  const cached = decodedTextures.get(url);
  if (cached) return cached;
  const image = new Image();
  image.src = url;
  const pending = image.decode().then(() => image, () => undefined);
  decodedTextures.set(url, pending);
  if (decodedTextures.size > 20) decodedTextures.delete(decodedTextures.keys().next().value!);
  return pending;
}
