import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader) return json({ error: 'Authentication required' }, 401);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userErr } = await supabase.auth.getUser();
    if (userErr || !user) return json({ error: 'Authentication required' }, 401);

    const { data: caller, error: callerErr } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();

    if (callerErr || !caller || caller.role !== 'admin') {
      return json({ error: 'Not authorized' }, 403);
    }

    let body: { user_id?: unknown; role?: unknown };
    try {
      body = await req.json();
    } catch {
      return json({ error: 'Invalid JSON body' }, 400);
    }

    const targetId = typeof body.user_id === 'string' ? body.user_id : '';
    const role = body.role;
    if (!/^[0-9a-f-]{36}$/i.test(targetId)) return json({ error: 'Invalid user id' }, 400);
    if (role !== 'candidate' && role !== 'admin') return json({ error: 'Invalid role' }, 400);
    if (targetId === user.id) return json({ error: 'You cannot change your own role' }, 400);

    const service = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Service auth admin update carries role in app_metadata (user-immutable),
    // then mirror into profiles for RLS checks.
    const { error: metaErr } = await service.auth.admin.updateUserById(targetId, {
      app_metadata: { role },
    });
    if (metaErr) {
      console.error('app_metadata update failed');
      return json({ error: 'Role change failed' }, 500);
    }

    const { error: updateErr } = await service
      .from('profiles')
      .update({ role })
      .eq('id', targetId);

    if (updateErr) {
      console.error('profile role update failed');
      return json({ error: 'Role change failed' }, 500);
    }

    await service.from('audit_logs').insert({
      user_id: user.id,
      action: 'user.role_changed',
      resource: targetId,
      details: { to: role },
    });

    return json({ ok: true });
  } catch (_err) {
    return json({ error: 'Role change failed' }, 500);
  }
});
