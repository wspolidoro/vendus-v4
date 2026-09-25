import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { unzipSync } from "npm:fflate@0.8.2";
import { recordLovableUsage } from "../_shared/ai-router.ts";
import {
  detectDocumentKind,
  extractOfficeEntries,
  MAX_OFFICE_XML_BYTES,
  officeEntryAllowed,
  type OfficeDocumentKind,
} from "../_shared/office-document.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 50_000;

interface ProcessRequest {
  sourceType: "website" | "youtube" | "file";
  url?: string;
  productId?: string;
  sourceId?: string;
  force?: boolean;
}

interface YouTubeVideoInfo {
  title?: string;
  author_name?: string;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Falha ao processar fonte de conhecimento";
}

async function extractOfficeArchive(fileData: Blob, kind: OfficeDocumentKind) {
  const bytes = new Uint8Array(await fileData.arrayBuffer());
  let declaredBytes = 0;
  let exceededLimit = false;
  let entries: Record<string, Uint8Array>;

  try {
    entries = unzipSync(bytes, {
      filter(file) {
        if (!officeEntryAllowed(kind, file.name)) return false;
        declaredBytes += file.originalSize ?? 0;
        if (declaredBytes > MAX_OFFICE_XML_BYTES) {
          exceededLimit = true;
          return false;
        }
        return true;
      },
    });
  } catch {
    throw new Error(`Arquivo ${kind.toUpperCase()} inválido, protegido por senha ou corrompido`);
  }

  if (exceededLimit) throw new Error(`O conteúdo interno do ${kind.toUpperCase()} excede o limite de processamento`);
  return extractOfficeEntries(entries, kind);
}

function extractYouTubeId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/,
    /youtube\.com\/shorts\/([^&\n?#]+)/,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}

async function fetchYouTubeInfo(videoId: string) {
  const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
  try {
    const response = await fetch(oembedUrl);
    if (!response.ok) throw new Error("Failed to fetch video info");
    return await response.json();
  } catch (error) {
    console.error("[process-knowledge-source] YouTube info failed:", error);
    return null;
  }
}

async function extractWebsiteContent(url: string): Promise<{ title: string; content: string; description: string }> {
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; KnowledgeBot/1.0)" },
  });
  if (!response.ok) throw new Error(`HTTP error: ${response.status}`);

  const html = await response.text();
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : new URL(url).hostname;
  const descMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*name=["']description["']/i);
  const description = descMatch ? descMatch[1].trim() : "";

  let content = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript[^>]*>[\s\S]*?<\/noscript>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const bodyMatch = content.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (bodyMatch) content = bodyMatch[1];
  content = content
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_EXTRACTED_CHARS);

  return { title, content, description };
}

async function generateYouTubeSummary(videoInfo: YouTubeVideoInfo, videoId: string, productId?: string): Promise<string> {
  const apiKey = Deno.env.get("LOVABLE_API_KEY");
  if (!apiKey) {
    return `Vídeo: ${videoInfo.title}\nAutor: ${videoInfo.author_name}\n\nNota: Transcrição automática não disponível. Adicione manualmente os pontos-chave do vídeo.`;
  }

  try {
    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: "Você é um assistente que cria resumos estruturados de vídeos do YouTube para treinar uma IA de vendas." },
          { role: "user", content: `Crie um template de resumo para o vídeo:\nTítulo: ${videoInfo.title}\nAutor: ${videoInfo.author_name}\nURL: https://www.youtube.com/watch?v=${videoId}` },
        ],
        max_tokens: 1000,
      }),
    });
    if (!response.ok) throw new Error("AI request failed");

    const data = await response.json();
    try {
      if (productId) {
        const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
        const { data: product } = await admin.from("products").select("organization_id").eq("id", productId).maybeSingle();
        await recordLovableUsage(admin, product?.organization_id, "content_generation", "google/gemini-2.5-flash", data?.usage, "process-knowledge-source");
      }
    } catch {
      // A contabilização não deve invalidar o conteúdo já gerado.
    }
    return data.choices?.[0]?.message?.content || `Vídeo: ${videoInfo.title}\nAutor: ${videoInfo.author_name}`;
  } catch (error) {
    console.error("[process-knowledge-source] YouTube summary failed:", error);
    return `Vídeo: ${videoInfo.title}\nAutor: ${videoInfo.author_name}\n\nNota: Adicione manualmente os pontos-chave do vídeo.`;
  }
}

function storageFileName(fileUrl: string) {
  const parsed = new URL(fileUrl);
  return decodeURIComponent(parsed.pathname.split("/").pop() || "documento");
}

function assertTrustedStorageUrl(fileUrl: string, supabaseUrl: string) {
  const parsed = new URL(fileUrl);
  const expected = new URL(supabaseUrl);
  if (parsed.origin !== expected.origin || !parsed.pathname.includes("/storage/v1/object/public/product-documents/")) {
    throw new Error("URL do arquivo não pertence ao bucket product-documents deste projeto");
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 32_768;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function extractDocumentWithAi(
  fileData: Blob,
  mimeType: string,
  filename: string,
  admin: SupabaseClient<any, any, any>,
  organizationId: string,
) {
  const apiKey = Deno.env.get("LOVABLE_API_KEY");
  if (!apiKey) throw new Error("LOVABLE_API_KEY não configurada para extração de documentos");

  const base64 = await blobToBase64(fileData);
  const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash",
      messages: [
        {
          role: "system",
          content: "Extraia todo o texto do documento de forma fiel, mantendo títulos, listas e tabelas. Não resuma nem acrescente comentários. Retorne apenas o texto extraído.",
        },
        {
          role: "user",
          content: [
            { type: "text", text: "Extraia todo o texto deste documento:" },
            { type: "file", file: { filename, file_data: `data:${mimeType};base64,${base64}` } },
          ],
        },
      ],
      max_tokens: 16_000,
      temperature: 0.1,
    }),
  });

  if (!response.ok) {
    const details = (await response.text()).slice(0, 200);
    throw new Error(`Falha na extração do documento (${response.status}): ${details}`);
  }

  const data = await response.json();
  try {
    await recordLovableUsage(admin, organizationId, "content_generation", "google/gemini-2.5-flash", data?.usage, "process-knowledge-source");
  } catch (error) {
    console.warn("[process-knowledge-source] Usage accounting failed:", errorMessage(error));
  }
  return data.choices?.[0]?.message?.content || "";
}

async function processFileSource(req: Request, body: ProcessRequest) {
  if (!body.sourceId || !body.productId) return json({ success: false, error: "sourceId e productId são obrigatórios" }, 400);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return json({ success: false, error: "Não autenticado" }, 401);

  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) return json({ success: false, error: "Sessão inválida" }, 401);

  const { data: source, error: sourceError } = await userClient
    .from("product_knowledge_sources")
    .select("id, product_id, organization_id, source_type, file_url, file_type, file_size, processing_status, extracted_content")
    .eq("id", body.sourceId)
    .eq("product_id", body.productId)
    .eq("source_type", "file")
    .maybeSingle();
  if (sourceError) throw sourceError;
  if (!source) return json({ success: false, error: "Arquivo não encontrado ou sem acesso" }, 404);
  if (source.processing_status === "completed" && source.extracted_content && !body.force) {
    return json({ success: true, sourceId: source.id, status: "completed", idempotent: true });
  }
  if (source.processing_status === "processing") {
    return json({ success: false, error: "Arquivo já está em processamento" }, 409);
  }
  const admin = createClient(supabaseUrl, serviceKey);
  const rejectFile = async (message: string, status: number) => {
    await admin
      .from("product_knowledge_sources")
      .update({ processing_status: "failed", processing_error: message })
      .eq("id", source.id);
    return json({ success: false, error: message }, status);
  };
  if (!source.file_url) return await rejectFile("Arquivo sem URL de Storage", 400);
  if ((source.file_size || 0) > MAX_FILE_BYTES) return await rejectFile("Arquivo excede o limite de 50 MB", 413);

  const { data: claimed, error: claimError } = await admin
    .from("product_knowledge_sources")
    .update({ processing_status: "processing", processing_error: null })
    .eq("id", source.id)
    .eq("processing_status", source.processing_status)
    .select("id")
    .maybeSingle();
  if (claimError) throw claimError;
  if (!claimed) return json({ success: false, error: "Processamento já iniciado por outra requisição" }, 409);

  try {
    assertTrustedStorageUrl(source.file_url, supabaseUrl);
    const response = await fetch(source.file_url);
    if (!response.ok) throw new Error(`Falha ao baixar arquivo do Storage (${response.status})`);
    const blob = await response.blob();
    if (blob.size > MAX_FILE_BYTES) throw new Error("Arquivo excede o limite de 50 MB");

    const mimeType = source.file_type || blob.type || "application/octet-stream";
    const filename = storageFileName(source.file_url);
    const documentKind = detectDocumentKind(mimeType, filename);
    const extracted = documentKind === "text"
      ? await blob.text()
      : documentKind === "docx" || documentKind === "pptx"
        ? await extractOfficeArchive(blob, documentKind)
        : await extractDocumentWithAi(blob, mimeType, filename, admin, source.organization_id);
    const cleanContent = extracted.split("\u0000").join("").trim().slice(0, MAX_EXTRACTED_CHARS);
    if (cleanContent.length < 10) throw new Error("Arquivo vazio ou sem texto legível");

    const { error: updateError } = await admin
      .from("product_knowledge_sources")
      .update({
        extracted_content: cleanContent,
        processing_status: "completed",
        processing_error: null,
        processed_at: new Date().toISOString(),
      })
      .eq("id", source.id);
    if (updateError) throw updateError;

    return json({ success: true, sourceId: source.id, status: "completed", contentLength: cleanContent.length });
  } catch (error) {
    const message = errorMessage(error);
    await admin
      .from("product_knowledge_sources")
      .update({ processing_status: "failed", processing_error: message })
      .eq("id", source.id);
    console.error("[process-knowledge-source] File processing failed:", message);
    return json({ success: false, error: message }, 500);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json() as ProcessRequest;
    if (!body.sourceType) return json({ success: false, error: "sourceType é obrigatório" }, 400);
    if (body.sourceType === "file") return await processFileSource(req, body);
    if (!body.url) return json({ success: false, error: "url é obrigatória" }, 400);

    if (body.sourceType === "youtube") {
      const videoId = extractYouTubeId(body.url);
      if (!videoId) return json({ success: false, error: "Invalid YouTube URL" }, 400);
      const videoInfo = await fetchYouTubeInfo(videoId);
      if (!videoInfo) return json({ success: false, error: "Could not fetch video information" }, 400);
      const summary = await generateYouTubeSummary(videoInfo, videoId, body.productId);
      return json({
        success: true,
        data: {
          title: videoInfo.title,
          content: summary,
          description: `Vídeo por ${videoInfo.author_name}`,
          videoId,
          thumbnail: videoInfo.thumbnail_url,
          author: videoInfo.author_name,
        },
      });
    }

    if (body.sourceType === "website") {
      let validUrl: URL;
      try {
        validUrl = new URL(body.url);
      } catch {
        return json({ success: false, error: "Invalid URL format" }, 400);
      }
      const extracted = await extractWebsiteContent(body.url);
      return json({
        success: true,
        data: {
          title: extracted.title,
          content: extracted.content,
          description: extracted.description || `Conteúdo extraído de ${validUrl.hostname}`,
        },
      });
    }

    return json({ success: false, error: "Invalid sourceType" }, 400);
  } catch (error) {
    const message = errorMessage(error);
    console.error("[process-knowledge-source] Error:", message);
    return json({ success: false, error: message }, 500);
  }
});
