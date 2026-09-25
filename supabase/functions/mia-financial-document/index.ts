/* eslint-disable @typescript-eslint/no-explicit-any */
// Recebe um comprovante/documento privado, extrai apenas fatos verificáveis e
// devolve um rascunho. A contabilização acontece exclusivamente após a ação
// create_financial_transaction ser confirmada pelo usuário.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { aiChat, describeAIError } from "../_shared/ai-call.ts";
import { recordAIUsage, resolveAIConfig } from "../_shared/ai-router.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BUCKET = "mia-financial-documents";
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PDF_BYTES = 15 * 1024 * 1024;
const ALLOWED_ROLES = ["super_admin", "admin", "manager"];
const ALLOWED_MIME = new Set([
  "image/jpeg", "image/png", "image/webp", "application/pdf",
  "audio/webm", "audio/mp4", "audio/mpeg", "audio/ogg", "audio/wav", "audio/x-m4a",
]);

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function safeFileName(value: string) {
  const cleaned = value.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-");
  return cleaned.slice(-120) || "documento";
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function parseJsonObject(raw: string): Record<string, any> {
  const clean = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("analysis_not_json");
  return JSON.parse(clean.slice(start, end + 1));
}

function normalizeDate(value: unknown): string | null {
  const text = String(value ?? "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function normalizeAnalysis(raw: Record<string, any>, fallbackKind: string, sourceText?: string) {
  const amount = Number(raw.amount);
  const confidence = Math.max(0, Math.min(1, Number(raw.confidence ?? 0)));
  const direction = ["income", "expense"].includes(raw.direction) ? raw.direction : "unknown";
  const status = ["paid", "pending"].includes(raw.status) ? raw.status : "pending";
  const kind = ["receipt", "invoice", "bank_statement", "audio", "image", "other"].includes(raw.document_kind)
    ? raw.document_kind : fallbackKind;
  return {
    document_kind: kind,
    direction,
    nature: raw.nature === "fixed" ? "fixed" : "variable",
    status,
    amount: Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : null,
    competence_date: normalizeDate(raw.competence_date),
    due_date: normalizeDate(raw.due_date),
    description: String(raw.description ?? "").trim().slice(0, 240) || null,
    counterparty: String(raw.counterparty ?? "").trim().slice(0, 180) || null,
    document_number: String(raw.document_number ?? "").trim().slice(0, 100) || null,
    payment_method: String(raw.payment_method ?? "").trim().slice(0, 80) || null,
    category_suggestion: String(raw.category_suggestion ?? "").trim().slice(0, 100) || null,
    confidence,
    evidence: Array.isArray(raw.evidence) ? raw.evidence.map((item: unknown) => String(item).slice(0, 220)).slice(0, 8) : [],
    warnings: Array.isArray(raw.warnings) ? raw.warnings.map((item: unknown) => String(item).slice(0, 220)).slice(0, 8) : [],
    source_excerpt: String(sourceText ?? raw.source_excerpt ?? "").trim().slice(0, 4000) || null,
  };
}

async function extractPdfText(bytes: Uint8Array) {
  const { extractText, getDocumentProxy } = await import("https://esm.sh/unpdf@0.12.1");
  const document = await getDocumentProxy(bytes);
  const { text } = await extractText(document, { mergePages: true });
  const extracted = (Array.isArray(text) ? text.join("\n") : String(text || "")).replace(/\n{3,}/g, "\n\n").trim();
  return extracted.slice(0, 18000);
}

async function transcribeAudio(admin: any, orgId: string, file: File) {
  const config = await resolveAIConfig(admin, orgId, "audio_transcription", "gpt-4o-mini-transcribe", "mia");
  if (config.provider !== "openai") throw new Error("A transcrição de áudio requer uma chave OpenAI configurada para a Mia.");
  const form = new FormData();
  form.append("file", file, file.name || "documento-audio.webm");
  form.append("model", config.model || "gpt-4o-mini-transcribe");
  form.append("language", "pt");
  form.append("response_format", "json");
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST", headers: { Authorization: `Bearer ${config.apiKey}` }, body: form,
    signal: AbortSignal.timeout(90_000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error("Não consegui transcrever este áudio.");
  const text = String(payload?.text ?? "").trim();
  if (!text) throw new Error("Não identifiquei fala suficiente no áudio.");
  return text.slice(0, 12000);
}

async function analyze(admin: any, orgId: string, mime: string, bytes: Uint8Array, sourceText: string, note: string) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const instruction = `Analise o material financeiro e devolva SOMENTE JSON válido.
Data de hoje no Brasil: ${today}.

REGRAS DE SEGURANÇA:
- Extraia apenas dados que estejam legíveis no material ou explicitamente informados na observação.
- Nunca complete valor, data, nome, direção ou documento por suposição.
- Pagamento realizado pela empresa é expense. Valor recebido pela empresa é income.
- Se não for possível determinar o ponto de vista da empresa, direction deve ser unknown.
- confidence deve refletir a legibilidade e a certeza geral, de 0 a 1.
- Em evidence, cite trechos/campos curtos que sustentem valor, data e direção.
- Em warnings, liste ambiguidades, campos ausentes, possível duplicidade ou necessidade de confirmação.
- status é paid apenas quando o material comprovar liquidação; senão pending.
- nature é fixed apenas se houver evidência de recorrência.

FORMATO:
{"document_kind":"receipt|invoice|bank_statement|audio|image|other","direction":"income|expense|unknown","nature":"fixed|variable","status":"paid|pending","amount":number|null,"competence_date":"YYYY-MM-DD"|null,"due_date":"YYYY-MM-DD"|null,"description":string|null,"counterparty":string|null,"document_number":string|null,"payment_method":string|null,"category_suggestion":string|null,"confidence":number,"evidence":string[],"warnings":string[]}`;

  const userContent: any = mime.startsWith("image/")
    ? [
        { type: "text", text: `${instruction}\n\nObservação do usuário: ${note || "nenhuma"}` },
        { type: "image_url", image_url: { url: `data:${mime};base64,${bytesToBase64(bytes)}` } },
      ]
    : `${instruction}\n\nObservação do usuário: ${note || "nenhuma"}\n\nCONTEÚDO EXTRAÍDO:\n${sourceText}`;

  const { response, config, usedFallback } = await aiChat({
    organizationId: orgId,
    capability: mime.startsWith("image/") ? "vision_analysis" : "document_analysis",
    keyPurpose: "mia",
    model: mime.startsWith("image/") ? "google/gemini-2.5-flash" : "google/gemini-2.5-flash-lite",
    supabase: admin,
    label: "mia-financial-document",
    edgeFunction: "mia-financial-document",
    timeoutMs: 120_000,
    body: {
      messages: [
        { role: "system", content: "Você é um extrator financeiro conservador. Nunca invente campos e sempre devolva JSON válido." },
        { role: "user", content: userContent },
      ],
      temperature: 0.1,
      max_tokens: 1200,
      response_format: { type: "json_object" },
    },
  });
  if (!response.ok) throw new Error(await describeAIError(response, config.provider));
  const payload = await response.json();
  await recordAIUsage(admin, orgId, config, mime.startsWith("image/") ? "vision_analysis" : "document_analysis", payload?.usage ?? null, "mia-financial-document", { fallback_reason: usedFallback ? "provider_error" : null });
  return parseJsonObject(String(payload?.choices?.[0]?.message?.content ?? ""));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let storedPath: string | null = null;
  let documentId: string | null = null;
  let admin: any = null;
  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "unauthorized" }, 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const client = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    admin = createClient(url, service);
    const { data: claims, error: claimsError } = await client.auth.getClaims(authHeader.slice(7));
    const userId = String(claims?.claims?.sub ?? "");
    if (claimsError || !userId) return json({ error: "unauthorized" }, 401);

    const [{ data: profile }, { data: roles }] = await Promise.all([
      admin.from("profiles").select("organization_id").eq("id", userId).maybeSingle(),
      admin.from("user_roles").select("role").eq("user_id", userId),
    ]);
    const orgId = String(profile?.organization_id ?? "");
    if (!orgId || !(roles ?? []).some((row: any) => ALLOWED_ROLES.includes(row.role))) return json({ error: "forbidden" }, 403);
    const { data: enabled } = await admin.rpc("organization_has_mia", { p_org_id: orgId });
    if (enabled !== true) return json({ error: "mia_not_in_plan" }, 403);

    const form = await req.formData();
    const file = form.get("file");
    const note = String(form.get("message") ?? "").trim().slice(0, 2000);
    const threadId = String(form.get("thread_id") ?? "").trim() || null;
    if (!(file instanceof File)) return json({ error: "file_required", message: "Selecione uma imagem, PDF ou áudio." }, 400);
    const mime = String(file.type || "").toLowerCase();
    if (!ALLOWED_MIME.has(mime)) return json({ error: "unsupported_file", message: "Formato não suportado. Use JPG, PNG, WebP, PDF ou áudio." }, 415);
    const typeLimit = mime.startsWith("image/") ? MAX_IMAGE_BYTES : mime === "application/pdf" ? MAX_PDF_BYTES : MAX_FILE_BYTES;
    if (file.size < 100 || file.size > typeLimit) return json({ error: "file_size", message: `O arquivo deve ter até ${Math.round(typeLimit / 1024 / 1024)} MB.` }, 413);

    if (threadId) {
      const { data: thread } = await admin.from("mia_chat_threads").select("id").eq("id", threadId).eq("organization_id", orgId).eq("created_by", userId).eq("workspace", "financial").maybeSingle();
      if (!thread) return json({ error: "invalid_thread" }, 403);
    }

    documentId = crypto.randomUUID();
    storedPath = `${orgId}/${userId}/${documentId}/${safeFileName(file.name)}`;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { error: uploadError } = await admin.storage.from(BUCKET).upload(storedPath, bytes, { contentType: mime, upsert: false });
    if (uploadError) throw new Error(`Falha ao proteger o arquivo: ${uploadError.message}`);

    const fallbackKind = mime.startsWith("audio/") ? "audio" : mime.startsWith("image/") ? "image" : "other";
    const { error: insertError } = await admin.from("financial_documents").insert({
      id: documentId, organization_id: orgId, uploaded_by: userId, thread_id: threadId,
      storage_path: storedPath, file_name: file.name.slice(0, 240), mime_type: mime,
      file_size: file.size, document_kind: fallbackKind, processing_status: "processing",
    });
    if (insertError) {
      await admin.storage.from(BUCKET).remove([storedPath]);
      storedPath = null;
      throw new Error(insertError.message);
    }

    let sourceText = "";
    if (mime === "application/pdf") sourceText = await extractPdfText(bytes);
    if (mime.startsWith("audio/")) sourceText = await transcribeAudio(admin, orgId, file);
    if (mime === "application/pdf" && sourceText.length < 20) {
      throw new Error("Este PDF parece ser digitalizado e não possui texto legível. Envie uma foto ou captura da página principal.");
    }

    const raw = await analyze(admin, orgId, mime, bytes, sourceText, note);
    const analysis = normalizeAnalysis(raw, fallbackKind, sourceText);
    const sufficient = analysis.direction !== "unknown" && analysis.amount !== null && analysis.confidence >= 0.65;
    const processingStatus = sufficient ? "processed" : "needs_review";
    const { error: updateError } = await admin.from("financial_documents").update({
      document_kind: analysis.document_kind,
      processing_status: processingStatus,
      extracted_data: analysis,
      extraction_confidence: analysis.confidence,
      error_message: null,
    }).eq("id", documentId).eq("organization_id", orgId);
    if (updateError) throw new Error(updateError.message);

    return json({
      document: { id: documentId, file_name: file.name, mime_type: mime, file_size: file.size, status: processingStatus },
      analysis,
      can_prepare_transaction: sufficient,
      message: sufficient
        ? "Documento analisado. Revise o lançamento preparado pela Mia antes de confirmar."
        : "Consegui ler o arquivo, mas preciso que você confirme os campos ambíguos antes de preparar o lançamento.",
    });
  } catch (error: any) {
    console.error("[mia-financial-document]", error);
    if (admin && documentId) {
      await admin.from("financial_documents").update({ processing_status: "failed", error_message: String(error?.message ?? error).slice(0, 500) }).eq("id", documentId);
    }
    return json({ error: "document_analysis_failed", document_id: documentId, message: String(error?.message ?? "Não consegui analisar este arquivo.") }, 422);
  }
});
