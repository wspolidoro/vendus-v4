/**
 * Conversão de áudio client-side para um formato que toca em qualquer dispositivo.
 *
 * Problema: além de WebM/Opus, versões recentes do Chromium podem anunciar
 * `audio/mp4` e produzir MP4 fragmentado (moof/mvex). Esse arquivo toca no
 * navegador, mas o processador de mídia do WhatsApp o rejeita como
 * `application/octet-stream`.
 *
 * Solução: se o blob não for `audio/mp4` (AAC) nem `audio/mpeg` (MP3), passar pelo
 * ffmpeg.wasm e converter para AAC em container .m4a (`audio/mp4`). Toca em iOS
 * Safari, macOS Safari, Chrome, Firefox, Android e WhatsApp.
 *
 * Este módulo é exclusivo do áudio enviado pela API oficial da Meta. Ele mantém
 * um worker próprio para que a correção ESM não altere Evolution, vídeos ou os
 * demais fluxos de mídia.
 */

import type { FFmpeg } from '@ffmpeg/ffmpeg';
import { isMetaCompatibleM4a } from './isoBmff';
import { inspectOggOpus } from './oggOpus';

const MAX_AUDIO_BYTES = 60 * 1024 * 1024; // 60 MB de entrada (>20 min de voz)
const META_AUDIO_CORE_VERSION = '0.12.10';
const META_AUDIO_ESM_BASES = [
  `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${META_AUDIO_CORE_VERSION}/dist/esm`,
  `https://unpkg.com/@ffmpeg/core@${META_AUDIO_CORE_VERSION}/dist/esm`,
];

let metaAudioFfmpeg: FFmpeg | null = null;
let metaAudioFfmpegPromise: Promise<FFmpeg> | null = null;

async function fetchCoreAsset(url: string, mimeType: string, attempts = 2): Promise<string> {
  const { toBlobURL } = await import('@ffmpeg/util');
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await toBlobURL(url, mimeType);
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) await new Promise((resolve) => setTimeout(resolve, 800));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function loadMetaOfficialAudioFFmpeg(): Promise<FFmpeg> {
  if (metaAudioFfmpeg) return metaAudioFfmpeg;
  if (metaAudioFfmpegPromise) return metaAudioFfmpegPromise;

  metaAudioFfmpegPromise = (async () => {
    const { FFmpeg } = await import('@ffmpeg/ffmpeg');
    const errors: string[] = [];

    for (const base of META_AUDIO_ESM_BASES) {
      const ffmpeg = new FFmpeg();
      try {
        const [coreURL, wasmURL] = await Promise.all([
          fetchCoreAsset(`${base}/ffmpeg-core.js`, 'text/javascript'),
          fetchCoreAsset(`${base}/ffmpeg-core.wasm`, 'application/wasm'),
        ]);
        await ffmpeg.load({ coreURL, wasmURL });
        metaAudioFfmpeg = ffmpeg;
        return ffmpeg;
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(`${base}: ${message}`);
        try { ffmpeg.terminate(); } catch { /* worker pode não ter sido criado */ }
      }
    }

    throw new Error(`Falha ao carregar o conversor de áudio oficial. ${errors.join(' | ')}`);
  })();

  try {
    return await metaAudioFfmpegPromise;
  } catch (error) {
    metaAudioFfmpegPromise = null;
    throw error;
  }
}

export interface AudioTranscodeOptions {
  onProgress?: (percent: number) => void;
}

export class AudioTranscodeError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * Retorna true se o navegador já gravar áudio num formato que o Safari toca
 * (AAC dentro de .m4a). Nesse caso não precisa transcodificar.
 */
export function pickBestRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  // Ordem de preferência: AAC (universal) → opus (precisa transcodificar depois).
  const candidates = [
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/aac',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
  ];
  for (const m of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* ignore */
    }
  }
  return '';
}

async function isUniversallyPlayable(file: File): Promise<boolean> {
  const type = (file.type || '').toLowerCase();
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const looksLikeM4a = type.startsWith('audio/mp4') || type === 'audio/m4a' || ext === 'm4a' || ext === 'mp4';

  // MIME e extensão não bastam: MediaRecorder gera fMP4 com os mesmos rótulos.
  // Só pulamos a conversão quando o contêiner real é um M4A AAC não fragmentado.
  if (looksLikeM4a) {
    return isMetaCompatibleM4a(new Uint8Array(await file.arrayBuffer()));
  }

  if (type === 'audio/aac' || ext === 'aac') return true;
  if (type === 'audio/mpeg' || type === 'audio/mp3') return true;
  if (ext === 'mp3') return true;
  return false;
}

/**
 * Converte qualquer áudio para .m4a (AAC) usando ffmpeg.wasm.
 * Se já estiver num formato universal, devolve o arquivo intacto.
 */
export async function ensureMetaOfficialAudio(
  file: File,
  opts: AudioTranscodeOptions = {},
): Promise<File> {
  // Não é áudio? deixa passar.
  if (!file.type.startsWith('audio/') && !/\.(webm|ogg|oga|opus|mp3|m4a|aac|wav|mp4)$/i.test(file.name)) {
    return file;
  }

  if (await isUniversallyPlayable(file)) {
    opts.onProgress?.(100);
    return file;
  }

  if (file.size > MAX_AUDIO_BYTES) {
    throw new AudioTranscodeError(
      'TOO_LARGE',
      `Áudio muito grande para conversão (máx ${Math.round(MAX_AUDIO_BYTES / 1024 / 1024)} MB).`,
    );
  }

  opts.onProgress?.(2);
  let ff;
  try {
    ff = await loadMetaOfficialAudioFFmpeg();
  } catch (err: any) {
    throw new AudioTranscodeError('FFMPEG_LOAD', err?.message || 'Falha ao carregar conversor de áudio.');
  }

  const inExt = (file.name.split('.').pop() || 'webm').toLowerCase().replace(/[^a-z0-9]/g, '') || 'webm';
  const inputName = `in_${Date.now()}.${inExt}`;
  const outputName = `out_${Date.now()}.m4a`;

  const progressHandler = (e: { progress: number }) => {
    // ffmpeg.wasm às vezes reporta valores fora de 0-1; clampa.
    const p = Math.max(0, Math.min(1, e.progress || 0));
    opts.onProgress?.(5 + Math.round(p * 90));
  };

  try {
    const { fetchFile } = await import('@ffmpeg/util');
    await ff.writeFile(inputName, await fetchFile(file));
    try { ff.on('progress', progressHandler as any); } catch { /* ignore */ }

    // Áudio de voz: AAC 64kbps mono 44.1kHz fica ~480KB/min.
    const exitCode = await ff.exec([
      '-i', inputName,
      '-vn',
      '-c:a', 'aac',
      '-b:a', '64k',
      '-ar', '44100',
      '-ac', '1',
      '-movflags', '+faststart',
      '-y',
      outputName,
    ]);
    if (exitCode !== 0) {
      throw new AudioTranscodeError('TRANSCODE_EXIT', `Conversor de áudio encerrou com código ${exitCode}.`);
    }

    const data = await ff.readFile(outputName);
    if (!(data instanceof Uint8Array) || !data.byteLength) {
      throw new AudioTranscodeError('EMPTY_OUTPUT', 'O conversor não produziu um arquivo de áudio válido.');
    }
    if (!isMetaCompatibleM4a(data)) {
      throw new AudioTranscodeError(
        'INVALID_M4A_OUTPUT',
        'O áudio convertido ainda não atende ao contêiner M4A aceito pelo WhatsApp.',
      );
    }

    const ab = data.buffer.slice(
      data.byteOffset,
      data.byteOffset + data.byteLength,
    ) as ArrayBuffer;
    const blob = new Blob([ab], { type: 'audio/mp4' });

    const baseName = (file.name.replace(/\.[^.]+$/, '') || 'audio') + '.m4a';
    const out = new File([blob], baseName, { type: 'audio/mp4', lastModified: Date.now() });

    opts.onProgress?.(100);
    return out;
  } catch (err: any) {
    if (err instanceof AudioTranscodeError) throw err;
    throw new AudioTranscodeError('TRANSCODE_FAIL', err?.message || 'Falha ao converter áudio.');
  } finally {
    try { ff.off('progress', progressHandler as any); } catch { /* ignore */ }
    try { await ff.deleteFile(inputName); } catch { /* ignore */ }
    try { await ff.deleteFile(outputName); } catch { /* ignore */ }
  }
}

/**
 * Converte uma gravação do microfone para o formato de voice note da Meta:
 * OGG, codec Opus, mono. Diferente de `ensureMetaOfficialAudio`, esta função
 * nunca pula a conversão com base em M4A/MP3, pois voice notes exigem Opus.
 */
export async function ensureMetaOfficialVoiceAudio(
  file: File,
  opts: AudioTranscodeOptions = {},
): Promise<File> {
  if (!file.type.startsWith('audio/') && !/\.(webm|ogg|oga|opus|mp3|m4a|aac|wav|mp4)$/i.test(file.name)) {
    return file;
  }

  if (file.size > MAX_AUDIO_BYTES) {
    throw new AudioTranscodeError(
      'TOO_LARGE',
      `Áudio muito grande para conversão (máx ${Math.round(MAX_AUDIO_BYTES / 1024 / 1024)} MB).`,
    );
  }

  opts.onProgress?.(2);
  let ff;
  try {
    ff = await loadMetaOfficialAudioFFmpeg();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    throw new AudioTranscodeError('FFMPEG_LOAD', message || 'Falha ao carregar conversor de áudio.');
  }

  const inExt = (file.name.split('.').pop() || 'webm').toLowerCase().replace(/[^a-z0-9]/g, '') || 'webm';
  const inputName = `voice_in_${Date.now()}.${inExt}`;
  const outputName = `voice_out_${Date.now()}.ogg`;
  const progressHandler = (e: { progress: number }) => {
    const p = Math.max(0, Math.min(1, e.progress || 0));
    opts.onProgress?.(5 + Math.round(p * 90));
  };

  try {
    const { fetchFile } = await import('@ffmpeg/util');
    await ff.writeFile(inputName, await fetchFile(file));
    try { ff.on('progress', progressHandler); } catch { /* ignore */ }

    const exitCode = await ff.exec([
      '-i', inputName,
      '-vn',
      '-map_metadata', '-1',
      '-af', 'aresample=48000:async=1:first_pts=0,asetpts=N/SR/TB',
      '-c:a', 'libopus',
      '-b:a', '32k',
      '-vbr', 'on',
      '-application', 'voip',
      '-ar', '48000',
      '-ac', '1',
      '-avoid_negative_ts', 'make_zero',
      '-f', 'ogg',
      '-y',
      outputName,
    ]);
    if (exitCode !== 0) {
      throw new AudioTranscodeError('TRANSCODE_EXIT', `Conversor de voz encerrou com código ${exitCode}.`);
    }

    const data = await ff.readFile(outputName);
    if (!(data instanceof Uint8Array) || !data.byteLength) {
      throw new AudioTranscodeError('EMPTY_OUTPUT', 'O conversor não produziu uma mensagem de voz válida.');
    }
    const inspection = inspectOggOpus(data);
    if (!inspection.isMonoVoice) {
      throw new AudioTranscodeError(
        'INVALID_OGG_OPUS_OUTPUT',
        `A gravação convertida não é OGG/Opus mono com timestamps válidos (canais=${inspection.channels ?? 'desconhecido'}, granules=${inspection.hasValidGranules ? 'válidos' : 'inválidos'}).`,
      );
    }

    const ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
    const blob = new Blob([ab], { type: 'audio/ogg' });
    const baseName = (file.name.replace(/\.[^.]+$/, '') || 'audio') + '.ogg';
    const out = new File([blob], baseName, { type: 'audio/ogg', lastModified: Date.now() });

    opts.onProgress?.(100);
    return out;
  } catch (err: unknown) {
    if (err instanceof AudioTranscodeError) throw err;
    const message = err instanceof Error ? err.message : '';
    throw new AudioTranscodeError('TRANSCODE_FAIL', message || 'Falha ao converter mensagem de voz.');
  } finally {
    try { ff.off('progress', progressHandler); } catch { /* ignore */ }
    try { await ff.deleteFile(inputName); } catch { /* ignore */ }
    try { await ff.deleteFile(outputName); } catch { /* ignore */ }
  }
}
