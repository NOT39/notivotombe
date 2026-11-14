import {
  buildFfmpegTranscodeArgs,
  buildVideoCompressionPasses,
  compressToLimit,
  resolveVideoCompressionConfig,
  shouldBypassVideoCompression,
} from './compress-media.mjs';
import type { CompressResult } from './compress-photo';

type VideoCompressionPass = {
  maxSide: number;
  crf: number;
  preset: string;
  maxFps: number;
  audioBitrate: string;
};

type FfmpegInstance = {
  load: (config: { coreURL: string; wasmURL: string }) => Promise<boolean>;
  writeFile: (name: string, data: Uint8Array) => Promise<boolean>;
  readFile: (name: string) => Promise<Uint8Array | string>;
  deleteFile: (name: string) => Promise<boolean>;
  exec: (args: string[]) => Promise<number>;
  on: (event: 'progress', handler: (event: { progress?: number }) => void) => void;
};

let ffmpegPromise: Promise<FfmpegInstance> | null = null;
let progressSink: ((percent: number) => void) | null = null;

async function loadFfmpeg(): Promise<FfmpegInstance> {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const { FFmpeg } = await import('@ffmpeg/ffmpeg');
      const { toBlobURL } = await import('@ffmpeg/util');
      const ffmpeg = new FFmpeg() as FfmpegInstance;
      ffmpeg.on('progress', ({ progress }) => {
        if (!progressSink) return;
        const percent = Math.max(0, Math.min(100, Math.round((progress ?? 0) * 100)));
        progressSink(percent);
      });
      const base = '/ffmpeg';
      await ffmpeg.load({
        coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm'),
      });
      return ffmpeg;
    })().catch((err) => {
      ffmpegPromise = null;
      throw err;
    });
  }
  return ffmpegPromise;
}

function inputExtension(name: string): string {
  return /\.webm$/i.test(name) ? '.webm' : '.mp4';
}

function outputName(originalName: string): string {
  const base = originalName.replace(/\.[^.]+$/, '') || 'video';
  return `${base}.mp4`;
}

function getVideoCompressionEnv(): Record<string, string | undefined> {
  return {
    NEXT_PUBLIC_VIDEO_COMPRESSION_LEVEL:
      process.env.NEXT_PUBLIC_VIDEO_COMPRESSION_LEVEL,
    NEXT_PUBLIC_VIDEO_COMPRESSION_PRESET:
      process.env.NEXT_PUBLIC_VIDEO_COMPRESSION_PRESET,
    NEXT_PUBLIC_VIDEO_COMPRESSION_CRF:
      process.env.NEXT_PUBLIC_VIDEO_COMPRESSION_CRF,
    NEXT_PUBLIC_VIDEO_MAX_SIDE: process.env.NEXT_PUBLIC_VIDEO_MAX_SIDE,
    NEXT_PUBLIC_VIDEO_MAX_FPS: process.env.NEXT_PUBLIC_VIDEO_MAX_FPS,
  };
}

export function preloadVideoCompressor(): Promise<void> {
  return loadFfmpeg()
    .then(() => undefined)
    .catch(() => undefined);
}

function toBytes(data: Uint8Array | string): Uint8Array {
  if (typeof data === 'string') {
    return new TextEncoder().encode(data);
  }
  return new Uint8Array(data);
}

async function transcode(
  ffmpeg: FfmpegInstance,
  inputName: string,
  downloadName: string,
  pass: VideoCompressionPass,
): Promise<File> {
  const output = `output-${pass.maxSide}-${pass.crf}-${pass.maxFps}.mp4`;
  const code = await ffmpeg.exec(
    buildFfmpegTranscodeArgs({
      inputName,
      outputName: output,
      maxSide: pass.maxSide,
      crf: pass.crf,
      preset: pass.preset,
      maxFps: pass.maxFps,
      audioBitrate: pass.audioBitrate,
    }),
  );
  if (code !== 0) {
    throw new Error('Falha ao comprimir o vídeo.');
  }
  const data = toBytes(await ffmpeg.readFile(output));
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  await ffmpeg.deleteFile(output).catch(() => false);
  return new File([copy], downloadName, { type: 'video/mp4' });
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

  let ffmpeg: FfmpegInstance;
  try {
    ffmpeg = await loadFfmpeg();
  } catch {
    return {
      ok: false,
      reason: 'failed',
      error: 'Não foi possível carregar o compressor de vídeo.',
    };
  }

  const inputName = `input${inputExtension(file.name)}`;
  const downloadName = outputName(file.name);
  const config = resolveVideoCompressionConfig(getVideoCompressionEnv());
  const compressionPasses = buildVideoCompressionPasses(config);
  progressSink = onProgress ?? null;

  try {
    const { fetchFile } = await import('@ffmpeg/util');
    await ffmpeg.writeFile(inputName, await fetchFile(file));
    const passes = compressionPasses.map(
      (pass) => () => transcode(ffmpeg, inputName, downloadName, pass),
    );
    return (await compressToLimit({ passes, limitBytes })) as CompressResult;
  } catch {
    return { ok: false, reason: 'failed', error: 'Falha ao comprimir o vídeo.' };
  } finally {
    progressSink = null;
    await ffmpeg.deleteFile(inputName).catch(() => false);
  }
}
