import { afterEach, describe, expect, it, vi } from 'vitest';
import { BANK_LOGO } from '@bagheera/reference-data';
import { BankLogoError, bankInitials, containRect, resizeBankLogo } from './bankLogo';

describe('containRect', () => {
  it('centers a wide image on a transparent square', () => {
    expect(containRect(256, 64, 128)).toEqual({ x: 0, y: 48, width: 128, height: 32 });
  });

  it('centers a tall image', () => {
    expect(containRect(64, 256, 128)).toEqual({ x: 48, y: 0, width: 32, height: 128 });
  });

  it('scales a small square image up to the box', () => {
    expect(containRect(16, 16, 128)).toEqual({ x: 0, y: 0, width: 128, height: 128 });
  });
});

describe('bankInitials', () => {
  it('takes the first letters of the first two words', () => {
    expect(bankInitials('Crédit Mutuel de Bretagne')).toBe('CM');
    expect(bankInitials('trade republic')).toBe('TR');
  });

  it('handles one word and extra spaces', () => {
    expect(bankInitials('  CIC ')).toBe('C');
  });
});

describe('resizeBankLogo', () => {
  const file = new File(['x'], 'logo.png', { type: 'image/png' });
  const header = 'RIFF\u0000\u0000\u0000\u0000WEBP';
  const small = (type: string) => new Blob([header], { type });
  const heavy = (type: string) => new Blob([header + 'a'.repeat(BANK_LOGO.MAX_BYTES)], { type });

  function stubCanvas(blobFor: (quality: number) => Blob | null) {
    const drawImage = vi.fn();
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 256, height: 64, close: vi.fn() }),
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    const toBlob = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((callback, _type, quality) => callback(blobFor(quality as number)));
    return { drawImage, toBlob };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('draws the image contained in the square and returns it as a data URI', async () => {
    const { drawImage, toBlob } = stubCanvas(() => small('image/webp'));

    const uri = await resizeBankLogo(file);

    expect(uri).toMatch(/^data:image\/webp;base64,/);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 48, 128, 32);
    expect(toBlob).toHaveBeenCalledTimes(1);
  });

  it('lowers the quality until the logo fits', async () => {
    const { toBlob } = stubCanvas((quality) =>
      quality > 0.7 ? heavy('image/webp') : small('image/webp'),
    );

    await expect(resizeBankLogo(file)).resolves.toMatch(/^data:image\/webp;base64,/);
    expect(toBlob.mock.calls.map((call) => call[2])).toEqual([0.9, 0.7]);
  });

  it('gives up as too large when no quality fits', async () => {
    const { toBlob } = stubCanvas(() => heavy('image/webp'));

    await expect(resizeBankLogo(file)).rejects.toMatchObject({ reason: 'tooLarge' });
    expect(toBlob).toHaveBeenCalledTimes(3);
  });

  it('tries a PNG fallback once, since its quality does not change', async () => {
    const { toBlob } = stubCanvas(() => heavy('image/png'));

    await expect(resizeBankLogo(file)).rejects.toMatchObject({ reason: 'tooLarge' });
    expect(toBlob).toHaveBeenCalledTimes(1);
  });

  it('refuses a file the browser cannot decode', async () => {
    stubCanvas(() => small('image/webp'));
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('bad image')));

    const error = await resizeBankLogo(file).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(BankLogoError);
    expect(error).toMatchObject({ reason: 'unreadable' });
  });
});
