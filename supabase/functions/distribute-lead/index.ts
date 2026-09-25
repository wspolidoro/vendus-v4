import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { authorizeOrgCaller, authErrorResponse, isServiceRoleCall } from '../_shared/caller-auth.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { action, lead_id, squad_id, organization_id, product_id, user_id } = await req.json();

    if (action === 'distribute') {
      if (!lead_id || !squad_id || !organization_id) {
        return new Response(JSON.stringify({ error: 'lead_id, squad_id, organization_id required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const auth = await authorizeOrgCaller(req, organization_id);
      if (!auth.ok) return authErrorResponse(auth, corsHeaders);

      const checks = [
        supabase.from('leads').select('id').eq('id', lead_id).eq('organization_id', organization_id).maybeSingle(),
        supabase.from('sales_squads').select('id').eq('id', squad_id).eq('organization_id', organization_id).maybeSingle(),
        product_id
          ? supabase.from('products').select('id').eq('id', product_id).eq('organization_id', organization_id).maybeSingle()
          : Promise.resolve({ data: { id: null }, error: null }),
      ];
      const [leadCheck, squadCheck, productCheck] = await Promise.all(checks);
      if (leadCheck.error || !leadCheck.data || squadCheck.error || !squadCheck.data || productCheck.error || !productCheck.data) {
        return new Response(JSON.stringify({ error: 'resource_outside_organization' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: assignedUserId, error } = await supabase.rpc('distribute_lead', {
        p_lead_id: lead_id,
        p_squad_id: squad_id,
        p_organization_id: organization_id,
        p_product_id: product_id || null,
      });

      if (error) {
        console.error('Distribution error:', error);
        return new Response(JSON.stringify({ error: error.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(
        JSON.stringify({
          success: true,
          assigned_to: assignedUserId,
          queued: assignedUserId === null,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'process_queue') {
      if (!isServiceRoleCall(req)) {
        return new Response(JSON.stringify({ error: 'service_role_required' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (!user_id) {
        return new Response(JSON.stringify({ error: 'user_id required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data, error } = await supabase.rpc('process_pending_queue', {
        p_user_id: user_id,
      });

      if (error) {
        console.error('Queue processing error:', error);
        return new Response(JSON.stringify({ error: error.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(
        JSON.stringify({
          success: true,
          assigned: data && data.length > 0 ? data[0] : null,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ error: 'Invalid action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Unknown error';
    console.error('distribute-lead error:', error);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
