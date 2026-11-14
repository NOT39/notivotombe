import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
} from 'mediabunny';
import {
  compressToLimit,
  computeScaledDimensions,
  computeTargetVideoBitrate,
  DEFAULT_VIDEO_MAX_FPS,
  DEFAULT_VIDEO_MAX_SIDE,
  shouldBypassVideoCompression,
} from './compress-media.mjs';
import type { CompressResult } from './compress-photo';

type OutputTargetSpec = {
  kind: 'mp4' | 'webm';
  mime: 'video/mp4' | 'video/webm';
  extension: '.mp4' | '.webm';
};

type HardwareAccelerationMode = 'prefer-hardware' | 'no-preference';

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

async function resolveInputDurationSeconds(input: Input): Promise<number | null> {
  try {
    const metadataDuration = await input.getDurationFromMetadata();
    if (
      typeof metadataDuration === 'number' &&
      Number.isFinite(metadataDuration) &&
      metadataDuration > 0
    ) {
      return metadataDuration;
    }
  } catch {
    // Fallback para cálculo completo da duração abaixo
  }

  try {
    const computedDuration = await input.computeDuration();
    if (
      typeof computedDuration === 'number' &&
      Number.isFinite(computedDuration) &&
      computedDuration > 0
    ) {
      return computedDuration;
    }
  } catch {
    // Fallback para duração padrão em computeTargetVideoBitrate
  }

  return null;
}

async function tryTranscodeWithFormatAndHardware(
  file: File,
  spec: OutputTargetSpec,
  limitBytes: number,
  hardwareAcceleration: HardwareAccelerationMode,
  onProgress?: (percent: number) => void,
): Promise<File | null> {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });

  try {
    const duration = await resolveInputDurationSeconds(input);
    const targetBitrate = computeTargetVideoBitrate(limitBytes, duration);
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
          DEFAULT_VIDEO_MAX_SIDE,
          true,
        );
        return {
          width,
          height,
          fit: 'contain',
          frameRate: DEFAULT_VIDEO_MAX_FPS,
          quality: new Quality({ bitrate: targetBitrate }),
          hardwareAcceleration,
          forceTranscode: true,
        };
      },
      audio: {},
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

async function transcodeSinglePass(
  file: File,
  limitBytes: number,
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
  const hwModes: HardwareAccelerationMode[] = [
    'prefer-hardware',
    'no-preference',
  ];

  for (const spec of specs) {
    for (const hwMode of hwModes) {
      try {
        const encoded = await tryTranscodeWithFormatAndHardware(
          file,
          spec,
          limitBytes,
          hwMode,
          onProgress,
        );
        if (encoded) {
          return encoded;
        }
      } catch {
        // Tenta o próximo modo de aceleração ou container
      }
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

  return (await compressToLimit({
    passes: [() => transcodeSinglePass(file, limitBytes, onProgress)],
    limitBytes,
  })) as CompressResult;
}
