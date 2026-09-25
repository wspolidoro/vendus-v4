export interface OggOpusInspection {
  isOgg: boolean;
  hasOpusHead: boolean;
  channels: number | null;
  hasValidGranules: boolean;
  isMonoVoice: boolean;
}

const OGG_SIGNATURE = [0x4f, 0x67, 0x67, 0x53]; // OggS
const OPUS_HEAD = [0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64]; // OpusHead
const OPUS_TAGS = [0x4f, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73]; // OpusTags
const OGG_CRC_POLYNOMIAL = 0x04c11db7;
const UNSET_GRANULE = -1n;

function matchesAt(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  return signature.every((value, index) => bytes[offset + index] === value);
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset]
    | (bytes[offset + 1] << 8)
    | (bytes[offset + 2] << 16)
    | (bytes[offset + 3] << 24)
  ) >>> 0;
}

function readGranule(bytes: Uint8Array, offset: number): bigint {
  let value = 0n;
  for (let index = 7; index >= 0; index -= 1) {
    value = (value << 8n) | BigInt(bytes[offset + index]);
  }
  return value === 0xffffffffffffffffn ? UNSET_GRANULE : value;
}

function hasValidPageChecksum(bytes: Uint8Array, start: number, end: number): boolean {
  const expected = readUint32LE(bytes, start + 22);
  let checksum = 0;
  for (let index = start; index < end; index += 1) {
    const value = index >= start + 22 && index < start + 26 ? 0 : bytes[index];
    checksum = (checksum ^ (value << 24)) >>> 0;
    for (let bit = 0; bit < 8; bit += 1) {
      checksum = ((checksum & 0x80000000) !== 0
        ? (checksum << 1) ^ OGG_CRC_POLYNOMIAL
        : checksum << 1) >>> 0;
    }
  }
  return checksum === expected;
}

/** Duração do pacote Opus em amostras a 48 kHz, derivada do byte TOC. */
function opusPacketSamples(packet: Uint8Array): number | null {
  if (packet.length === 0) return null;
  const toc = packet[0];
  const frameCode = toc & 0x03;
  let frameCount: number;
  if (frameCode === 0) frameCount = 1;
  else if (frameCode === 1 || frameCode === 2) frameCount = 2;
  else {
    if (packet.length < 2) return null;
    frameCount = packet[1] & 0x3f;
    if (frameCount === 0) return null;
  }

  let samplesPerFrame: number;
  if ((toc & 0x80) !== 0) {
    samplesPerFrame = (48000 << ((toc >> 3) & 0x03)) / 400;
  } else if ((toc & 0x60) === 0x60) {
    samplesPerFrame = (toc & 0x08) !== 0 ? 48000 / 50 : 48000 / 100;
  } else {
    samplesPerFrame = (toc & 0x08) !== 0 ? 48000 / 50 : 48000 / 100;
    samplesPerFrame *= 1 << ((toc >> 3) & 0x03);
  }

  const total = samplesPerFrame * frameCount;
  return total > 0 && total <= 5760 ? total : null;
}

/**
 * Valida o contêiner inteiro, inclusive CRC, sequência, pacotes e granule
 * positions. A Meta rejeita OGGs que tocam no navegador mas têm granules atrás
 * da quantidade real de amostras.
 */
export function inspectOggOpus(bytes: Uint8Array): OggOpusInspection {
  const isOgg = bytes.length >= 4 && matchesAt(bytes, OGG_SIGNATURE);
  let hasOpusHead = false;
  let channels: number | null = null;
  let hasValidGranules = false;

  if (isOgg) {
    let offset = 0;
    let serial: number | null = null;
    let expectedSequence: number | null = null;
    let packetIndex = 0;
    let partialPacket: number[] = [];
    let preSkip = 0n;
    let cumulativeSamples = 0n;
    let previousAudioGranule: bigint | null = null;
    let sawAudioPacket = false;
    let sawBeginning = false;
    let sawEnd = false;
    let valid = true;

    while (valid && offset < bytes.length) {
      const pageStart = offset;
      if (pageStart + 27 > bytes.length || !matchesAt(bytes, OGG_SIGNATURE, pageStart)) {
        valid = false;
        break;
      }

      const version = bytes[pageStart + 4];
      const headerType = bytes[pageStart + 5];
      const granule = readGranule(bytes, pageStart + 6);
      const pageSerial = readUint32LE(bytes, pageStart + 14);
      const sequence = readUint32LE(bytes, pageStart + 18);
      const segmentCount = bytes[pageStart + 26];
      const segmentTableStart = pageStart + 27;
      const bodyStart = segmentTableStart + segmentCount;
      if (version !== 0 || bodyStart > bytes.length || sawEnd) {
        valid = false;
        break;
      }

      let bodyLength = 0;
      for (let index = 0; index < segmentCount; index += 1) {
        bodyLength += bytes[segmentTableStart + index];
      }
      const pageEnd = bodyStart + bodyLength;
      if (pageEnd > bytes.length || !hasValidPageChecksum(bytes, pageStart, pageEnd)) {
        valid = false;
        break;
      }

      if (serial === null) serial = pageSerial;
      if (expectedSequence === null) expectedSequence = sequence;
      if (pageSerial !== serial || sequence !== expectedSequence) {
        valid = false;
        break;
      }
      expectedSequence = (sequence + 1) >>> 0;

      const isContinued = (headerType & 0x01) !== 0;
      const isBeginning = (headerType & 0x02) !== 0;
      const isEnd = (headerType & 0x04) !== 0;
      if ((packetIndex === 0 && !isBeginning) || isContinued !== (partialPacket.length > 0)) {
        valid = false;
        break;
      }
      if (isBeginning) {
        if (sawBeginning || pageStart !== 0) {
          valid = false;
          break;
        }
        sawBeginning = true;
      }

      let bodyOffset = bodyStart;
      let pageCompletedAudio = false;
      let lastPacketSamples = 0n;
      for (let segmentIndex = 0; segmentIndex < segmentCount && valid; segmentIndex += 1) {
        const segmentLength = bytes[segmentTableStart + segmentIndex];
        for (let index = 0; index < segmentLength; index += 1) {
          partialPacket.push(bytes[bodyOffset + index]);
        }
        bodyOffset += segmentLength;

        if (segmentLength < 255) {
          const packet = Uint8Array.from(partialPacket);
          partialPacket = [];
          if (packetIndex === 0) {
            hasOpusHead = packet.length >= 19 && matchesAt(packet, OPUS_HEAD);
            channels = hasOpusHead ? packet[9] : null;
            preSkip = hasOpusHead ? BigInt(packet[10] | (packet[11] << 8)) : 0n;
            valid = hasOpusHead;
          } else if (packetIndex === 1) {
            valid = packet.length >= OPUS_TAGS.length && matchesAt(packet, OPUS_TAGS);
          } else {
            const samples = opusPacketSamples(packet);
            if (samples === null) valid = false;
            else {
              lastPacketSamples = BigInt(samples);
              cumulativeSamples += lastPacketSamples;
              pageCompletedAudio = true;
              sawAudioPacket = true;
            }
          }
          packetIndex += 1;
        }
      }
      if (!valid) break;

      if (pageCompletedAudio) {
        const expectedGranule = cumulativeSamples + preSkip;
        const minimumFinalGranule = expectedGranule - lastPacketSamples;
        const matchesTimeline = isEnd
          ? granule > minimumFinalGranule && granule <= expectedGranule
          : granule === expectedGranule;
        if (
          granule === UNSET_GRANULE
          || !matchesTimeline
          || (previousAudioGranule !== null && granule <= previousAudioGranule)
        ) {
          valid = false;
          break;
        }
        previousAudioGranule = granule;
      } else if (granule !== 0n && granule !== UNSET_GRANULE) {
        valid = false;
        break;
      }

      sawEnd = isEnd;
      offset = pageEnd;
    }

    hasValidGranules = valid
      && offset === bytes.length
      && partialPacket.length === 0
      && packetIndex >= 3
      && sawBeginning
      && sawEnd
      && sawAudioPacket;
  }

  return {
    isOgg,
    hasOpusHead,
    channels,
    hasValidGranules,
    isMonoVoice: isOgg && hasOpusHead && channels === 1 && hasValidGranules,
  };
}

export function isMonoOggOpus(bytes: Uint8Array): boolean {
  return inspectOggOpus(bytes).isMonoVoice;
}
