export const META_VOICE_UPLOAD_MIME = 'audio/ogg; codecs=opus';

/** MIME transportado no multipart da Media API da Meta. */
export function resolveMetaAudioUploadMime(mime: string, sourceVoice: unknown): string {
  return sourceVoice === true ? META_VOICE_UPLOAD_MIME : mime;
}
