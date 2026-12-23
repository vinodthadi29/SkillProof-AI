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

interface AnalysisRow {
  id: string;
  user_id: string;
  created_at: string;
  score: number;
  risk_category: string;
  github_username: string | null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader) return json({ error: 'Authentication required' }, 401);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userErr } = await supabase.auth.getUser();
    if (userErr || !user) return json({ error: 'Authentication required' }, 401);

    const { data: profile, error: profileErr } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();

    if (profileErr || !profile || profile.role !== 'admin') {
      return json({ error: 'Not authorized' }, 403);
    }

    const service = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { data: profiles } = await service
      .from('profiles')
      .select('id, role, created_at');

    const totalUsers = profiles?.filter((p: { role: string }) => p.role === 'candidate').length ?? 0;
    const totalAdmins = profiles?.filter((p: { role: string }) => p.role === 'admin').length ?? 0;

    const { data: analyses } = await service
      .from('analyses')
      .select('id, user_id, created_at, score, risk_category, github_username')
      .order('created_at', { ascending: false })
      .limit(500);

    const rows = (analyses ?? []) as AnalysisRow[];

    const avgScore = rows.length
      ? Math.round(rows.reduce((s, a) => s + a.score, 0) / rows.length)
      : 0;

    const riskDistribution: Record<string, number> = {
      authentic: 0,
      likely_authentic: 0,
      uncertain: 0,
      high_risk: 0,
    };
    for (const a of rows) {
      if (a.risk_category in riskDistribution) riskDistribution[a.risk_category] += 1;
    }

    const dailyMap = new Map<string, { count: number; total: number }>();
    for (const a of rows) {
      const day = a.created_at.slice(0, 10);
      const cur = dailyMap.get(day) ?? { count: 0, total: 0 };
      cur.count += 1;
      cur.total += a.score;
      dailyMap.set(day, cur);
    }
    const dailyAnalyses = [...dailyMap.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-14)
      .map(([date, v]) => ({ date, count: v.count, avg_score: Math.round(v.total / v.count) }));

    const { data: logs } = await service
      .from('audit_logs')
      .select('id, user_id, action, details, created_at')
      .order('created_at', { ascending: false })
      .limit(20);

    return json({
      total_users: totalUsers,
      total_admins: totalAdmins,
      total_analyses: rows.length,
      avg_score: avgScore,
      risk_distribution: riskDistribution,
      daily_analyses: dailyAnalyses,
      recent_analyses: rows.slice(0, 10),
      recent_logs: logs ?? [],
    });
  } catch (_err) {
    return json({ error: 'Failed to load admin stats' }, 500);
  }
});
