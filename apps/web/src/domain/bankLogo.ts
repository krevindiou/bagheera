import { BANK_LOGO, isBankLogo } from '@bagheera/reference-data';

export type BankLogoFailure = 'unreadable' | 'tooLarge';

export class BankLogoError extends Error {
  readonly reason: BankLogoFailure;

  constructor(reason: BankLogoFailure) {
    super(reason);
    this.reason = reason;
  }
}

/** The largest centered rectangle of the source's aspect ratio inside a square of `size`. */
export function containRect(width: number, height: number, size: number = BANK_LOGO.SIZE) {
  const scale = Math.min(size / width, size / height);
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  return { x: Math.floor((size - w) / 2), y: Math.floor((size - h) / 2), width: w, height: h };
}

/** Up to two initials of a bank's name, for a bank without a logo. */
export function bankInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0].toUpperCase())
    .join('');
}

const QUALITIES = [0.9, 0.7, 0.5];

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));

const toDataUri = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new BankLogoError('unreadable'));
    reader.readAsDataURL(blob);
  });

/**
 * Fits an image file into a transparent BANK_LOGO.SIZE square and encodes it
 * as a WebP data URI (a PNG where the browser cannot encode WebP), lowering
 * the quality until it fits BANK_LOGO.MAX_BYTES.
 */
export async function resizeBankLogo(file: File): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new BankLogoError('unreadable');
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = BANK_LOGO.SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new BankLogoError('unreadable');
  context.imageSmoothingQuality = 'high';
  const { x, y, width, height } = containRect(bitmap.width, bitmap.height);
  context.drawImage(bitmap, x, y, width, height);
  bitmap.close();

  for (const quality of QUALITIES) {
    const blob = await toBlob(canvas, quality);
    if (!blob) throw new BankLogoError('unreadable');
    const uri = await toDataUri(blob);
    if (isBankLogo(uri)) return uri;
    // PNG ignores the quality, so another pass would only repeat this one.
    if (blob.type !== 'image/webp') break;
  }
  throw new BankLogoError('tooLarge');
}
