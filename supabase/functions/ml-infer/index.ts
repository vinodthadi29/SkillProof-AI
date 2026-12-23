import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { analyzeResume } from './resume_forensics.ts';
import { analyzeSemantic } from './semantic_alignment.ts';
import { analyzeBehavioral } from './behavioral.ts';
import { analyzeGithub } from './github_intelligence.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface InferBody {
  resume_text?: unknown;
  github_username?: unknown;
  project_explanation?: unknown;
  behavioral_consent?: unknown;
}

function bad(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.replace('Bearer ', '');
    if (!token) return bad('Authentication required', 401);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
    );

    const { data: { user }, error: userErr } = await supabase.auth.getUser();
    if (userErr || !user) return bad('Authentication required', 401);

    let body: InferBody;
    try {
      body = await req.json();
    } catch {
      return bad('Invalid JSON body', 400);
    }

    const resumeText = typeof body.resume_text === 'string' ? body.resume_text.trim() : '';
    const explanation = typeof body.project_explanation === 'string' ? body.project_explanation.trim() : '';
    const githubUsername = typeof body.github_username === 'string' ? body.github_username.trim() : '';
    const consent = body.behavioral_consent === true;

    if (resumeText.length < 100 || resumeText.length > 20000) {
      return bad('Resume text must be 100-20000 characters', 400);
    }
    if (explanation.length < 40 || explanation.length > 8000) {
      return bad('Project explanation must be 40-8000 characters', 400);
    }
    if (githubUsername.length > 100) return bad('GitHub username too long', 400);

    const [resumeRes, semantic, github, bhv] = await Promise.all([
      Promise.resolve(analyzeResume(resumeText)),
      Promise.resolve(analyzeSemantic(resumeText, explanation)),
      analyzeGithub(githubUsername || null, resumeText),
      Promise.resolve(analyzeBehavioral(explanation, resumeText, consent)),
    ]);
    const resumeScore = resumeRes.score;
    const detectors = resumeRes.detectors;
    const componentScores = {
      resume: resumeScore,
      semantic: semantic.score,
      github: github.score,
      behavioral: bhv.score,
    };

    const raw =
      resumeScore * 0.35 + semantic.score * 0.25 + github.score * 0.25 + bhv.score * 0.15;
    const score = Math.round(raw);

    const risk =
      score >= 75 ? 'authentic' : score >= 55 ? 'likely_authentic' : score >= 40 ? 'uncertain' : 'high_risk';

    const signals = [
      ...detectors.map((d) => ({
        component: 'resume' as const,
        signal_name: d.name,
        value: d.value,
        impact: d.impact,
        evidence: d.evidence,
        severity: d.severity,
      })),
      ...semantic.signals.map((s) => ({
        component: 'semantic' as const,
        signal_name: s.name,
        value: s.value,
        impact: s.impact,
        evidence: s.evidence,
        severity: s.severity,
      })),
      ...github.signals.map((s) => ({ component: 'github' as const, signal_name: s.name, value: s.value, impact: s.impact, evidence: s.evidence, severity: s.severity })),
      ...bhv.signals.map((s) => ({ component: 'behavioral' as const, signal_name: s.name, value: s.value, impact: s.impact, evidence: s.evidence, severity: s.severity })),
    ];

    const topMovers = [...signals]
      .filter((s) => s.impact !== 0)
      .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
      .slice(0, 3)
      .map((s) => `${s.signal_name} (${s.impact > 0 ? '+' : ''}${s.impact} pts)`);

    const summary = topMovers.length
      ? `Score driven mainly by ${topMovers.join(', ')}.`
      : 'All signals were near-neutral.';

    const modelVersion = 'ensemble-heuristic-v1';

    const serviceClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { data: analysis, error: insertErr } = await serviceClient
      .from('analyses')
      .insert({
        user_id: user.id,
        resume_text: resumeText,
        github_username: githubUsername || null,
        project_explanation: explanation,
        behavioral_consent: consent,
        score,
        risk_category: risk,
        component_scores: componentScores,
        model_version: modelVersion,
      })
      .select('id')
      .single();

    if (insertErr || !analysis) {
      console.error('analysis insert failed');
      return bad('Failed to save the analysis. Please try again.', 500);
    }

    const { error: signalsErr } = await serviceClient.from('analysis_signals').insert(
      signals.map((s) => ({ ...s, analysis_id: analysis.id }))
    );

    if (signalsErr) {
      console.error('signals insert failed');
      return bad('Failed to save analysis signals.', 500);
    }

    await serviceClient.from('audit_logs').insert({
      user_id: user.id,
      action: 'analysis.run',
      resource: analysis.id,
      details: { score, risk_category: risk },
    });

    return new Response(
      JSON.stringify({
        score,
        risk_category: risk,
        component_scores: componentScores,
        signals: signals.map((s) => ({
          component: s.component,
          signal_name: s.signal_name,
          value: s.value,
          impact: s.impact,
          evidence: s.evidence,
          severity: s.severity,
        })),
        model_version: modelVersion,
        summary,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (_err) {
    return bad('Analysis failed. Please try again.', 500);
  }
});
