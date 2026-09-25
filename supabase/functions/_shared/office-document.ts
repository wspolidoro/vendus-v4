export const MAX_OFFICE_XML_BYTES = 12 * 1024 * 1024;

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const LEGACY_WORD_MIME = "application/msword";
const LEGACY_POWERPOINT_MIME = "application/vnd.ms-powerpoint";

export type DocumentKind = "text" | "pdf" | "docx" | "pptx";
export type OfficeDocumentKind = Extract<DocumentKind, "docx" | "pptx">;

function decodeXmlCodePoint(value: string, radix: number) {
  const codePoint = Number.parseInt(value, radix);
  return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
    ? String.fromCodePoint(codePoint)
    : "";
}

function decodeXmlEntities(value: string) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, codePoint: string) => decodeXmlCodePoint(codePoint, 16))
    .replace(/&#([0-9]+);/g, (_, codePoint: string) => decodeXmlCodePoint(codePoint, 10))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function normalizeDocumentText(value: string) {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function officeXmlToText(xml: string) {
  const text = xml
    .replace(/<w:tab\b[^>]*\/?\s*>/gi, "\t")
    .replace(/<(?:w:br|w:cr|a:br)\b[^>]*\/?\s*>/gi, "\n")
    .replace(/<w:noBreakHyphen\b[^>]*\/?\s*>/gi, "-")
    .replace(/<w:softHyphen\b[^>]*\/?\s*>/gi, "")
    .replace(/<\/w:tc>/gi, "\t")
    .replace(/<\/w:tr>/gi, "\n")
    .replace(/<\/(?:w:p|a:p)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return normalizeDocumentText(decodeXmlEntities(text));
}

export function officeEntryAllowed(kind: OfficeDocumentKind, name: string) {
  if (kind === "docx") {
    return name === "word/document.xml"
      || /^word\/(?:header|footer)\d+\.xml$/i.test(name)
      || /^word\/(?:footnotes|endnotes)\.xml$/i.test(name);
  }
  return /^ppt\/slides\/slide\d+\.xml$/i.test(name);
}

function officeEntryOrder(kind: OfficeDocumentKind, name: string) {
  if (kind === "docx") {
    if (name === "word/document.xml") return 0;
    if (/^word\/header/i.test(name)) return 1;
    if (/^word\/footer/i.test(name)) return 2;
    return 3;
  }
  const slideNumber = name.match(/slide(\d+)\.xml$/i)?.[1];
  return slideNumber ? Number(slideNumber) : Number.MAX_SAFE_INTEGER;
}

export function extractOfficeEntries(entries: Record<string, Uint8Array>, kind: OfficeDocumentKind) {
  const requiredEntry = kind === "docx" ? "word/document.xml" : "ppt/slides/slide1.xml";
  if (!entries[requiredEntry]) throw new Error(`Estrutura interna de ${kind.toUpperCase()} não reconhecida`);

  const relevantEntries = Object.entries(entries)
    .filter(([name]) => officeEntryAllowed(kind, name))
    .sort(([left], [right]) => officeEntryOrder(kind, left) - officeEntryOrder(kind, right));
  const decoder = new TextDecoder();
  let extractedBytes = 0;
  const sections = relevantEntries.map(([name, data]) => {
    extractedBytes += data.byteLength;
    if (extractedBytes > MAX_OFFICE_XML_BYTES) {
      throw new Error(`O conteúdo interno do ${kind.toUpperCase()} excede o limite de processamento`);
    }
    const content = officeXmlToText(decoder.decode(data));
    if (kind === "pptx") {
      const slideNumber = name.match(/slide(\d+)\.xml$/i)?.[1] || "?";
      return content ? `Slide ${slideNumber}\n${content}` : "";
    }
    return content;
  });

  return normalizeDocumentText(sections.filter(Boolean).join("\n\n"));
}

export function detectDocumentKind(mimeType: string, filename: string): DocumentKind {
  const normalizedMime = mimeType.toLowerCase();
  const normalizedName = filename.toLowerCase();
  if (normalizedMime === LEGACY_WORD_MIME || normalizedName.endsWith(".doc")) {
    throw new Error("O formato DOC antigo não é suportado. Converta o arquivo para DOCX ou PDF e envie novamente.");
  }
  if (normalizedMime === LEGACY_POWERPOINT_MIME || normalizedName.endsWith(".ppt")) {
    throw new Error("O formato PPT antigo não é suportado. Converta o arquivo para PPTX ou PDF e envie novamente.");
  }
  if (normalizedMime.startsWith("text/") || /\.(txt|md|csv)$/i.test(normalizedName)) return "text";
  if (normalizedMime === DOCX_MIME || normalizedName.endsWith(".docx")) return "docx";
  if (normalizedMime === PPTX_MIME || normalizedName.endsWith(".pptx")) return "pptx";
  if (normalizedMime === "application/pdf" || normalizedName.endsWith(".pdf")) return "pdf";
  throw new Error("Formato de arquivo não suportado. Envie PDF, DOCX, PPTX, TXT, MD ou CSV.");
}
