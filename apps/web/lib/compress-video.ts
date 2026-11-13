import { compressToLimit } from './compress-media.mjs';
import type { CompressResult } from './compress-photo';

const PASSES = [
  { maxSide: 1280, crf: 28 },
  { maxSide: 1280, crf: 32 },
  { maxSide: 854, crf: 34 },
];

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

function scaleFilter(maxSide: number): string {
  return `scale='if(gte(iw,ih),min(${maxSide},iw),-2)':'if(gte(iw,ih),-2,min(${maxSide},ih))',scale=trunc(iw/2)*2:trunc(ih/2)*2`;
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
  maxSide: number,
  crf: number,
): Promise<File> {
  const output = `output-${maxSide}-${crf}.mp4`;
  const code = await ffmpeg.exec([
    '-i',
    inputName,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-vf',
    scaleFilter(maxSide),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    String(crf),
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '96k',
    '-movflags',
    '+faststart',
    output,
  ]);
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
  progressSink = onProgress ?? null;

  try {
    const { fetchFile } = await import('@ffmpeg/util');
    await ffmpeg.writeFile(inputName, await fetchFile(file));
    const passes = PASSES.map(
      ({ maxSide, crf }) => () => transcode(ffmpeg, inputName, downloadName, maxSide, crf),
    );
    return (await compressToLimit({ passes, limitBytes })) as CompressResult;
  } catch {
    return { ok: false, reason: 'failed', error: 'Falha ao comprimir o vídeo.' };
  } finally {
    progressSink = null;
    await ffmpeg.deleteFile(inputName).catch(() => false);
  }
}
