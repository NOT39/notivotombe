import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  type QualityLevel,
  WebMOutputFormat,
} from 'mediabunny';
import {
  compressToLimit,
  computeScaledDimensions,
  DEFAULT_VIDEO_MAX_SIDE,
  shouldBypassVideoCompression,
} from './compress-media.mjs';
import type { CompressResult } from './compress-photo';

const VIDEO_PASSES: Array<{
  maxSide: number;
  quality: QualityLevel;
  frameRate: number;
}> = [
  { maxSide: DEFAULT_VIDEO_MAX_SIDE, quality: 'medium', frameRate: 30 },
  { maxSide: DEFAULT_VIDEO_MAX_SIDE, quality: 'low', frameRate: 30 },
  { maxSide: 1280, quality: 'very-low', frameRate: 24 },
];

type OutputTargetSpec = {
  kind: 'mp4' | 'webm';
  mime: 'video/mp4' | 'video/webm';
  extension: '.mp4' | '.webm';
};

function isWebmFile(file: File): boolean {
  const mime = typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';
  const name = typeof file.name === 'string' ? file.name.trim().toLowerCase() : '';
  return mime === 'video/webm' || name.endsWith('.webm');
}

function buildOutputName(originalName: string, extension: '.mp4' | '.webm'): string {
  const base = originalName.replace(/\.[^.]+$/, '') || 'video';
  return `${base}${extension}`;
}

function createFormat(kind: 'mp4' | 'webm') {
  return kind === 'webm' ? new WebMOutputFormat() : new Mp4OutputFormat();
}

async function tryTranscodeWithFormat(
  file: File,
  spec: OutputTargetSpec,
  maxSide: number,
  quality: QualityLevel,
  frameRate: number,
  onProgress?: (percent: number) => void,
): Promise<File | null> {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });

  try {
    const target = new BufferTarget();
    const output = new Output({
      format: createFormat(spec.kind),
      target,
    });

    const conversion = await Conversion.init({
      input,
      output,
      video: async (track) => {
        const srcW = await track.getDisplayWidth();
        const srcH = await track.getDisplayHeight();
        const { width, height } = computeScaledDimensions(
          srcW,
          srcH,
          maxSide,
          true,
        );
        return {
          width,
          height,
          fit: 'contain',
          frameRate,
          quality: new Quality(quality),
          hardwareAcceleration: 'no-preference',
          forceTranscode: true,
        };
      },
      audio: {
        quality: new Quality('medium'),
        forceTranscode: true,
      },
      showWarnings: false,
    });

    if (!conversion.isValid) {
      return null;
    }

    conversion.onProgress = (progress: number) => {
      const percent = Math.max(
        0,
        Math.min(100, Math.round((progress ?? 0) * 100)),
      );
      onProgress?.(percent);
    };

    await conversion.execute();

    if (!target.buffer || target.buffer.byteLength <= 0) {
      throw new Error('Falha ao comprimir o vídeo.');
    }

    return new File(
      [target.buffer],
      buildOutputName(file.name, spec.extension),
      { type: spec.mime },
    );
  } finally {
    input.dispose();
  }
}

async function transcodePass(
  file: File,
  maxSide: number,
  quality: QualityLevel,
  frameRate: number,
  onProgress?: (percent: number) => void,
): Promise<File> {
  const mp4Spec: OutputTargetSpec = {
    kind: 'mp4',
    mime: 'video/mp4',
    extension: '.mp4',
  };
  const webmSpec: OutputTargetSpec = {
    kind: 'webm',
    mime: 'video/webm',
    extension: '.webm',
  };
  const specs = isWebmFile(file) ? [webmSpec, mp4Spec] : [mp4Spec, webmSpec];

  for (const spec of specs) {
    const encoded = await tryTranscodeWithFormat(
      file,
      spec,
      maxSide,
      quality,
      frameRate,
      onProgress,
    );
    if (encoded) {
      return encoded;
    }
  }

  throw new Error('Navegador sem suporte de codec para comprimir este vídeo.');
}

export async function compressVideo(
  file: File,
  limitBytes: number,
  onProgress?: (percent: number) => void,
): Promise<CompressResult> {
  if (shouldBypassVideoCompression(file, limitBytes)) {
    onProgress?.(100);
    return { ok: true, file };
  }

  const passes = VIDEO_PASSES.map(
    ({ maxSide, quality, frameRate }) =>
      () =>
        transcodePass(file, maxSide, quality, frameRate, onProgress),
  );

  return (await compressToLimit({ passes, limitBytes })) as CompressResult;
}
