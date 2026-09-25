export interface IsoBmffInspection {
  isIsoBmff: boolean;
  isFragmented: boolean;
  hasMoov: boolean;
  hasMdat: boolean;
  hasMp4a: boolean;
  hasEsds: boolean;
  topLevelBoxes: string[];
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] * 0x1000000
    + bytes[offset + 1] * 0x10000
    + bytes[offset + 2] * 0x100
    + bytes[offset + 3]
  );
}

function readUint64(bytes: Uint8Array, offset: number): number | null {
  const high = readUint32(bytes, offset);
  const low = readUint32(bytes, offset + 4);
  const value = high * 0x100000000 + low;
  return Number.isSafeInteger(value) ? value : null;
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let value = '';
  for (let i = 0; i < length; i += 1) value += String.fromCharCode(bytes[offset + i]);
  return value;
}

function containsFourCc(bytes: Uint8Array, code: string): boolean {
  const a = code.charCodeAt(0);
  const b = code.charCodeAt(1);
  const c = code.charCodeAt(2);
  const d = code.charCodeAt(3);
  for (let i = 0; i <= bytes.length - 4; i += 1) {
    if (bytes[i] === a && bytes[i + 1] === b && bytes[i + 2] === c && bytes[i + 3] === d) {
      return true;
    }
  }
  return false;
}

/**
 * Inspeciona apenas a estrutura necessária para decidir se um M4A pode ser
 * entregue à Meta. MediaRecorder pode produzir fMP4 (moof/mvex), que toca no
 * navegador mas é rejeitado pelo processador de mídia do WhatsApp.
 */
export function inspectIsoBmff(bytes: Uint8Array): IsoBmffInspection {
  const topLevelBoxes: string[] = [];
  let offset = 0;
  let structurallyValid = bytes.length >= 8;

  while (structurallyValid && offset + 8 <= bytes.length && topLevelBoxes.length < 4096) {
    let size = readUint32(bytes, offset);
    const type = ascii(bytes, offset + 4, 4);
    let headerSize = 8;

    if (size === 1) {
      if (offset + 16 > bytes.length) {
        structurallyValid = false;
        break;
      }
      const extended = readUint64(bytes, offset + 8);
      if (extended == null) {
        structurallyValid = false;
        break;
      }
      size = extended;
      headerSize = 16;
    } else if (size === 0) {
      size = bytes.length - offset;
    }

    if (size < headerSize || offset + size > bytes.length) {
      structurallyValid = false;
      break;
    }

    topLevelBoxes.push(type);
    offset += size;
  }

  if (offset !== bytes.length) structurallyValid = false;

  const isIsoBmff = structurallyValid && topLevelBoxes[0] === 'ftyp';
  const hasMoov = topLevelBoxes.includes('moov');
  const hasMdat = topLevelBoxes.includes('mdat');
  const isFragmented = topLevelBoxes.includes('moof') || containsFourCc(bytes, 'mvex');

  return {
    isIsoBmff,
    isFragmented,
    hasMoov,
    hasMdat,
    hasMp4a: containsFourCc(bytes, 'mp4a'),
    hasEsds: containsFourCc(bytes, 'esds'),
    topLevelBoxes,
  };
}

export function isMetaCompatibleM4a(bytes: Uint8Array): boolean {
  const inspection = inspectIsoBmff(bytes);
  return inspection.isIsoBmff
    && inspection.hasMoov
    && inspection.hasMdat
    && inspection.hasMp4a
    && inspection.hasEsds
    && !inspection.isFragmented;
}
