import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// A Matriz declara verify_jwt=true explicitamente. Quando a Lovable normaliza
// config.toml durante um Remix e omite esse bloco, o default do gateway continua
// sendo verify_jwt=true; o manifesto portátil certifica essa expectativa.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

// Contrato público intencional. Campos internos de platform_settings nunca são
// serializados, mesmo que sejam adicionados futuramente à tabela.
const PUBLIC_BRANDING_COLUMNS = [
  "platform_name",
  "support_email",
  "primary_color",
  "accent_color",
  "gradient_style",
  "gradient_custom",
  "border_radius",
  "default_theme",
  "font_family",
  "font_url",
  "base_font_size",
  "footer_text",
  "terms_url",
  "privacy_url",
  "logo_url",
  "logo_dark_url",
  "favicon_url",
  "login_headline",
  "login_subheadline",
  "login_stats_enabled",
  "login_bg_image_url",
  "login_bg_layout",
  "login_logo_position",
  "hide_widget_branding",
  "widget_accent_color",
  "powered_by_text",
  "browser_title",
  "meta_description",
  "og_image_url",
  "twitter_handle",
  "default_language",
  "public_app_url",
].join(",");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "GET" && req.method !== "POST") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data, error } = await admin
      .from("platform_settings")
      .select(PUBLIC_BRANDING_COLUMNS)
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return new Response(JSON.stringify(data ?? null), {
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      },
    });
  } catch (error) {
    console.error("[public-branding] read failed", error);
    return new Response(JSON.stringify({ error: "branding_unavailable" }), {
      status: 503,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
