import {
  compressToLimit,
  computeScaledDimensions,
  shouldBypassPhotoCompression,
} from './compress-media.mjs';

const SIDES = [1920, 1280, 960];
const QUALITIES = [0.82, 0.7, 0.55, 0.4];

export interface CompressSuccess {
  ok: true;
  file: File;
}

export interface CompressFailure {
  ok: false;
  reason: 'too-large' | 'failed';
  error: string;
  file?: undefined;
}

export type CompressResult = CompressSuccess | CompressFailure;

function jpegName(originalName: string): string {
  const base = originalName.replace(/\.[^.]+$/, '') || 'foto';
  return `${base}.jpg`;
}

async function encodePhoto(file: File, maxSide: number, quality: number): Promise<File> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = computeScaledDimensions(
      bitmap.width,
      bitmap.height,
      maxSide,
      false,
    );

    let blob: Blob | null = null;

    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('Não foi possível comprimir a foto.');
      }
      context.drawImage(bitmap, 0, 0, width, height);
      blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
    } else {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('Não foi possível comprimir a foto.');
      }
      context.drawImage(bitmap, 0, 0, width, height);
      blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', quality);
      });
    }

    if (!blob) {
      throw new Error('Não foi possível comprimir a foto.');
    }
    return new File([blob], jpegName(file.name), { type: 'image/jpeg' });
  } finally {
    bitmap.close();
  }
}

export async function compressPhoto(file: File, limitBytes: number): Promise<CompressResult> {
  if (shouldBypassPhotoCompression(file, limitBytes)) {
    return { ok: true, file };
  }

  const passes = SIDES.flatMap((maxSide) =>
    QUALITIES.map((quality) => () => encodePhoto(file, maxSide, quality)),
  );
  return compressToLimit({ passes, limitBytes }) as Promise<CompressResult>;
}
