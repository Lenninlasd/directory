import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_PHOTO_BYTES, preparePhoto } from '../../../src/features/store/preparePhoto.ts';

// business-editing spec, "Product photo control"; add-product-photos design D-26. jsdom has no canvas, so the canvas,
// its context, and createImageBitmap are fakes that record what the browser is asked to do.

interface FakeImage {
  width: number;
  height: number;
  close: () => void;
}

interface Encoding {
  side: number;
  type: string | undefined;
  quality: number | undefined;
}

const context = {
  fillStyle: '',
  imageSmoothingQuality: '',
  fillRect: vi.fn(),
  drawImage: vi.fn(),
};
let encodings: Encoding[];
/** The size of the JPEG the fake canvas gives for a side and a quality: by default one that fits. */
let jpegSize: (side: number, quality: number | undefined) => number;
let image: FakeImage;

function imageOf(width: number, height: number): FakeImage {
  return { width, height, close: vi.fn() };
}

beforeEach(() => {
  encodings = [];
  jpegSize = () => 60_000;
  context.fillStyle = '';
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    (() => context) as unknown as HTMLCanvasElement['getContext'],
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function toBlob(
    this: HTMLCanvasElement,
    callback: BlobCallback,
    type?: string,
    quality?: number,
  ) {
    encodings.push({ side: this.width, type, quality });
    callback(new Blob([new Uint8Array(jpegSize(this.width, quality))], { type: 'image/jpeg' }));
  });
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => image),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  context.fillRect.mockReset();
  context.drawImage.mockReset();
});

const file = new Blob(['the chosen file'], { type: 'image/jpeg' });

describe('preparePhoto', () => {
  it('cuts the centered square of a wide image and reduces it to 800 px', async () => {
    image = imageOf(4000, 3000);

    await preparePhoto(file);

    expect(context.drawImage).toHaveBeenCalledWith(image, 500, 0, 3000, 3000, 0, 0, 800, 800);
    expect(encodings[0]?.side).toBe(800);
  });

  it('cuts the centered square of a tall image, as the phone took it', async () => {
    image = imageOf(3024, 4032);

    await preparePhoto(file);

    expect(createImageBitmap).toHaveBeenCalledWith(file);
    expect(context.drawImage).toHaveBeenCalledWith(image, 0, 504, 3024, 3024, 0, 0, 800, 800);
  });

  it('does not enlarge an image whose shorter side is under 800 px', async () => {
    image = imageOf(500, 700);

    await preparePhoto(file);

    expect(context.drawImage).toHaveBeenCalledWith(image, 0, 100, 500, 500, 0, 0, 500, 500);
    expect(encodings[0]?.side).toBe(500);
  });

  it('paints the square white before drawing, since a JPEG has no transparency', async () => {
    image = imageOf(1000, 1000);

    await preparePhoto(file);

    expect(context.fillStyle).toBe('#fff');
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 800, 800);
    expect(context.fillRect.mock.invocationCallOrder[0]).toBeLessThan(
      context.drawImage.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('writes a JPEG at lower qualities until it fits in 150 KB', async () => {
    image = imageOf(4000, 3000);
    jpegSize = (_side, quality) => ((quality ?? 1) > 0.7 ? MAX_PHOTO_BYTES + 1 : MAX_PHOTO_BYTES);

    const photo = await preparePhoto(file);

    expect(encodings).toEqual([
      { side: 800, type: 'image/jpeg', quality: 0.85 },
      { side: 800, type: 'image/jpeg', quality: 0.75 },
      { side: 800, type: 'image/jpeg', quality: 0.65 },
    ]);
    expect(photo.size).toBe(MAX_PHOTO_BYTES);
    expect(MAX_PHOTO_BYTES).toBe(150 * 1024);
  });

  it('tries 600 px when no quality fits at 800 px', async () => {
    image = imageOf(4000, 3000);
    jpegSize = (side) => (side === 800 ? MAX_PHOTO_BYTES + 1 : 90_000);

    const photo = await preparePhoto(file);

    expect(encodings.map((encoding) => encoding.side)).toEqual([800, 800, 800, 800, 600]);
    expect(photo.size).toBe(90_000);
  });

  it('rejects when no size and no quality fit, and closes the image', async () => {
    image = imageOf(4000, 3000);
    jpegSize = () => MAX_PHOTO_BYTES + 1;

    await expect(preparePhoto(file)).rejects.toThrow();
    expect(image.close).toHaveBeenCalled();
  });

  it('rejects a file the browser cannot read as an image, drawing nothing', async () => {
    vi.mocked(createImageBitmap).mockRejectedValue(new DOMException('Unreadable', 'InvalidStateError'));

    await expect(preparePhoto(file)).rejects.toThrow();
    expect(context.drawImage).not.toHaveBeenCalled();
  });

  it('closes the image once the photo is ready', async () => {
    image = imageOf(1200, 900);

    await preparePhoto(file);

    expect(image.close).toHaveBeenCalled();
  });
});
