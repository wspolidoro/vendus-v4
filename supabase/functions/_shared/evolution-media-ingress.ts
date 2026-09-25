export type EvolutionMediaKind = "audio" | "image" | "video" | "document" | "sticker";

export type EvolutionMediaInfo = {
  type: EvolutionMediaKind;
  mime?: string;
  caption?: string;
  url?: string;
  base64?: string;
  needsDownload?: boolean;
  rawMessage?: Record<string, unknown>;
};

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord {
  return value && typeof value === "object" ? value as UnknownRecord : {};
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function absoluteHttpUrl(value: unknown): string | undefined {
  const candidate = firstString(value);
  if (!candidate) return undefined;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function inlineBase64(containerValue: unknown, mediaValue: unknown): string | undefined {
  const container = record(containerValue);
  const media = record(mediaValue);
  return firstString(
    media.base64,
    media.Base64,
    media.media,
    media.Media,
    container.base64,
    container.Base64,
  );
}

function providerMediaUrl(containerValue: unknown, mediaValue: unknown): string | undefined {
  const container = record(containerValue);
  const media = record(mediaValue);
  return absoluteHttpUrl(
    firstString(
      container.mediaUrl,
      container.mediaURL,
      container.MediaUrl,
      container.MediaURL,
      media.mediaUrl,
      media.mediaURL,
      media.MediaUrl,
      media.MediaURL,
      media.url,
      media.URL,
    ),
  );
}

/**
 * Normaliza mídia tanto da Evolution API v2 quanto do Evolution Go.
 *
 * No Evolution Go, `base64`/`mediaUrl` ficam no objeto Message, como irmãos de
 * `videoMessage`/`imageMessage`. O código anterior procurava apenas dentro do
 * nó específico e por isso ignorava exatamente o formato documentado.
 */
export function extractEvolutionMedia(messageValue: unknown): EvolutionMediaInfo | undefined {
  const message = record(messageValue);
  if (!Object.keys(message).length) return undefined;

  const candidates: Array<{
    key: string;
    altKey: string;
    type: EvolutionMediaKind;
    defaultMime: string;
  }> = [
    { key: "audioMessage", altKey: "AudioMessage", type: "audio", defaultMime: "audio/ogg" },
    { key: "imageMessage", altKey: "ImageMessage", type: "image", defaultMime: "image/jpeg" },
    { key: "videoMessage", altKey: "VideoMessage", type: "video", defaultMime: "video/mp4" },
    { key: "documentMessage", altKey: "DocumentMessage", type: "document", defaultMime: "application/octet-stream" },
    { key: "stickerMessage", altKey: "StickerMessage", type: "sticker", defaultMime: "image/webp" },
  ];

  for (const candidate of candidates) {
    const media = record(message[candidate.key] || message[candidate.altKey]);
    if (!Object.keys(media).length) continue;
    const base64 = inlineBase64(message, media);
    const url = providerMediaUrl(message, media);
    const caption = candidate.type === "document"
      ? firstString(media.fileName, media.FileName, media.title, media.Title)
      : firstString(media.caption, media.Caption);

    return {
      type: candidate.type,
      mime: firstString(media.mimetype, media.Mimetype) || candidate.defaultMime,
      caption: caption || "",
      url,
      base64,
      needsDownload: !base64 && !url,
      rawMessage: media,
    };
  }

  return undefined;
}

export function declaredMediaSize(media?: EvolutionMediaInfo): number | null {
  if (!media) return null;
  const raw = record(media.rawMessage);
  const declared = Number(raw.fileLength || raw.FileLength || 0);
  if (Number.isFinite(declared) && declared > 0) return declared;
  if (!media.base64) return null;
  const clean = media.base64.includes(",") ? media.base64.split(",", 2)[1] : media.base64;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - (clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0));
}

/** Vídeo é sempre desacoplado do webhook para o ACK não depender do arquivo. */
export function shouldDeferInboundMedia(media?: EvolutionMediaInfo): boolean {
  return media?.type === "video";
}

export type InboundVideoText = {
  /** Texto que pode ser persistido e exibido ao usuário no Inbox. */
  display: string;
  /** Contexto técnico-semântico enviado apenas ao agente de IA. */
  agent: string;
};

/**
 * Separa o conteúdo visível do contexto da IA.
 *
 * O player já representa visualmente um vídeo sem legenda; persistir um
 * placeholder técnico gerava uma segunda linha abaixo dele e fazia o agente
 * concluir, incorretamente, que o arquivo não havia carregado.
 */
export function inboundVideoText(caption?: unknown): InboundVideoText {
  const cleanCaption = typeof caption === "string" ? caption.trim() : "";
  const videoReply =
    "Esta regra interna vale exclusivamente para vídeos; imagens e áudios são analisados normalmente. " +
    "A resposta ao cliente deve conter somente uma mensagem curta e natural neste formato: " +
    '"<primeiro nome>, o vídeo chegou, mas eu não consigo assistir ao conteúdo dele por aqui. ' +
    'Por gentileza, poderia enviar um áudio ou texto explicando?" ' +
    'Substitua <primeiro nome> pelo primeiro nome do cliente quando ele estiver disponível; caso contrário, comece em "O vídeo chegou". ' +
    "Encerre a resposta após a pergunta.";

  if (cleanCaption) {
    return {
      display: cleanCaption,
      agent: `[Contexto do sistema: o cliente enviou um vídeo com a legenda "${cleanCaption}". ${videoReply}]`,
    };
  }

  return {
    display: "",
    agent: `[Contexto do sistema: o cliente enviou um vídeo. ${videoReply}]`,
  };
}

/** Nunca persiste uma cópia inline do arquivo dentro de metadata JSON. */
export function mediaDescriptorForPersistence(rawMessage: unknown): Record<string, unknown> | null {
  if (!rawMessage || typeof rawMessage !== "object") return null;
  const {
    base64: _base64,
    Base64: _base64Upper,
    media: _media,
    Media: _mediaUpper,
    ...descriptor
  } = rawMessage as UnknownRecord;
  return descriptor;
}
