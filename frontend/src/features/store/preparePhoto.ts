/** The most a stored photo can weigh: the limit `POST /photos` checks again (business-catalog spec, "Photo upload"). */
export const MAX_PHOTO_BYTES = 150 * 1024;

const SIDES = [800, 600];
const QUALITIES = [0.85, 0.75, 0.65, 0.5];

/**
 * Turns the image a person chose into the one that is stored (business-editing spec, "Product photo control";
 * add-product-photos design D-26): a square cut from its center, at most 800 × 800, as a JPEG of at most 150 KB. It
 * never enlarges. `createImageBitmap` applies the rotation of the phone, and drawing the image again drops the
 * location and any other data of the original file. JPEG, since a browser that cannot write WebP gives a PNG. Rejects
 * when the browser cannot read the file as an image, or when no size fits.
 */
export async function preparePhoto(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file);
  try {
    const cut = Math.min(image.width, image.height);
    for (const maxSide of SIDES) {
      const side = Math.min(maxSide, cut);
      const canvas = document.createElement('canvas');
      canvas.width = side;
      canvas.height = side;
      const context = canvas.getContext('2d');
      if (context === null) {
        throw new Error('No 2D canvas');
      }
      // JPEG has no transparency: without this, the transparent parts of a PNG turn black.
      context.fillStyle = '#fff';
      context.fillRect(0, 0, side, side);
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, (image.width - cut) / 2, (image.height - cut) / 2, cut, cut, 0, 0, side, side);
      for (const quality of QUALITIES) {
        const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (photo !== null && photo.size <= MAX_PHOTO_BYTES) {
          return photo;
        }
      }
    }
    throw new Error('The photo is over the size limit');
  } finally {
    image.close();
  }
}
