/*
# RPC layer + security hardening

Moves every privileged operation that previously relied on undeployed edge
functions into the database, where it runs transactionally under RLS-exempt
SECURITY DEFINER functions that still verify the caller.

1. run_analysis(resume, github, explanation, consent)
   Ports the skill-authenticity heuristics (resume forensics, semantic
   alignment, behavioral stylometry) from supabase/functions/_shared into
   PL/pgSQL. Validates input, computes the weighted ensemble, writes
   analyses + analysis_signals + audit_logs in one transaction and returns
   the result payload. Callable only by authenticated users.
   GitHub corpus fetching needs outbound HTTP and is neutral (50) here.
2. admin_stats()
   Admin-only dashboard aggregate (users, analyses, recruitment pipeline,
   recent activity).
3. admin_set_role(user_id, role)
   Admin-only role management. Blocks self-promotion/demotion and logs audit.
4. Reference skill catalogue seed (synthetic, non-ephemeral).
*/

-- ============================================================
-- helpers
-- ============================================================
CREATE OR REPLACE FUNCTION public._sp_clamp(p numeric, p_lo numeric DEFAULT 0, p_hi numeric DEFAULT 1)
RETURNS numeric
LANGUAGE sql IMMUTABLE
AS $$ SELECT least(p_hi, greatest(p_lo, p)); $$;

CREATE OR REPLACE FUNCTION public._sp_tokenize(p_text text)
RETURNS text[]
LANGUAGE sql IMMUTABLE
AS $$
  SELECT coalesce(array_agg(DISTINCT w), '{}')
  FROM unnest(
    regexp_split_to_array(
      regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9+#.\s-]', ' ', 'g'),
      '\s+'
    )
  ) AS w
  WHERE length(w) > 2
    AND w NOT IN (
      'the','and','but','for','with','from','into','over','after','are','was','were','been',
      'being','have','has','had','does','did','will','would','could','should','might','must',
      'can','this','that','these','those','its','our','your','they','them','their','not','very',
      'just','also','than','then','there','here','when','where','which','who','what','how',
      'all','any','both','each','few','more','most','other','some','such','only','own','same',
      'too','now','about','because','while'
    );
$$;

REVOKE ALL ON FUNCTION public._sp_clamp(numeric, numeric, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._sp_tokenize(text) FROM PUBLIC, anon, authenticated;

-- ============================================================
-- run_analysis
-- ============================================================
CREATE OR REPLACE FUNCTION public.run_analysis(
  p_resume_text text,
  p_github_username text,
  p_project_explanation text,
  p_behavioral_consent boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_resume text := btrim(coalesce(p_resume_text, ''));
  v_expl text := btrim(coalesce(p_project_explanation, ''));
  v_gh text := nullif(btrim(coalesce(p_github_username, '')), '');
  v_consent boolean := coalesce(p_behavioral_consent, false);
  v_rl text;
  v_words numeric;
  v_phrases text[];
  v_hits integer;
  v_matches text[];
  v_val numeric;
  v_tools text[];
  v_sections text[];
  v_found integer;
  v_tool_re text;
  -- generic detector vectors (current component)
  v_names text[] := '{}';
  v_vals numeric[] := '{}';
  v_weights numeric[] := '{}';
  v_evid text[] := '{}';
  v_sev text[] := '{}';
  v_impacts numeric[] := '{}';
  -- per-component outputs
  v_resume_score numeric;
  v_semantic_score numeric;
  v_github_score numeric := 50;
  v_behavioral_score numeric;
  -- semantic locals
  v_rt text[];
  v_et text[];
  v_inter integer;
  v_union integer;
  v_overlap numeric;
  -- behavioral locals
  v_sent_count integer;
  v_mean numeric;
  v_std numeric;
  v_cv numeric;
  v_fp integer;
  v_words_raw numeric;
  v_expl_sent_mean numeric := 0;
  v_res_sent_mean numeric := 0;
  v_drift numeric;
  -- score locals
  v_score integer;
  v_risk text;
  v_component_scores jsonb;
  v_signals jsonb := '[]'::jsonb;
  v_analysis_id uuid;
  v_total_w numeric;
  v_sum_vw numeric;
  v_i integer;
  v_j integer;
  v_others_vw numeric;
  v_others_w numeric;
  v_without numeric;
  v_top text;
  v_summary text;
  v_model text := 'ensemble-sql-v1';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF length(v_resume) < 100 OR length(v_resume) > 20000 THEN
    RAISE EXCEPTION 'Resume text must be 100-20000 characters';
  END IF;
  IF length(v_expl) < 40 OR length(v_expl) > 8000 THEN
    RAISE EXCEPTION 'Project explanation must be 40-8000 characters';
  END IF;
  IF length(coalesce(v_gh, '')) > 100 THEN
    RAISE EXCEPTION 'GitHub username too long';
  END IF;

  v_rl := lower(v_resume);
  v_words := greatest(1, array_length(regexp_split_to_array(v_resume, '\s+'), 1));

  -- ================= RESUME FORENSICS =================
  -- 1. AI boilerplate density
  v_phrases := ARRAY[
    'spearheaded end-to-end','leveraged cutting-edge','seamlessly integrated',
    'in today''s fast-paced','dynamic and results-driven','passionate about leveraging',
    'proven track record of success','excellent communication skills','highly motivated individual',
    'think outside the box','synergy','responsible for various tasks','worked on various projects',
    'utilized best practices','delivered impactful results','results-oriented professional'
  ];
  SELECT count(*), coalesce(array_agg(p), '{}') INTO v_hits, v_matches
  FROM unnest(v_phrases) p WHERE strpos(v_rl, p) > 0;
  v_val := public._sp_clamp(1 - (v_hits / greatest(1, v_words / 120)) * 0.6);
  v_names := array_append(v_names, ('AI boilerplate density')::text);
  v_vals := v_vals || v_val;
  v_weights := v_weights || 1.4;
  v_sev := array_append(v_sev, (CASE WHEN v_hits = 0 THEN 'positive' WHEN v_hits <= 2 THEN 'warning' ELSE 'critical' END)::text);
  v_evid := v_evid || CASE WHEN v_hits = 0
      THEN 'No stock AI-generation phrases found ("spearheaded end-to-end", "leveraged cutting-edge", etc.).'
      ELSE format('Found %s boilerplate phrase%s commonly produced by resume generators: "%s".',
                  v_hits, CASE WHEN v_hits > 1 THEN 's' ELSE '' END, array_to_string(v_matches[1:3], '", "'))
    END;

  -- 2. Buzzword stacking
  v_phrases := ARRAY['synergy','ninja','rockstar','guru','wizard','thought leader','disruptive',
    'revolutionary','world-class','best-in-class','go-getter','self-starter extraordinaire'];
  SELECT count(*), coalesce(array_agg(b), '{}') INTO v_hits, v_matches
  FROM unnest(v_phrases) b WHERE v_rl ~* ('\y' || replace(b, ' ', '\s+') || '\y');
  v_val := public._sp_clamp(1 - v_hits * 0.18);
  v_names := array_append(v_names, ('Buzzword stacking')::text);
  v_vals := v_vals || v_val;
  v_weights := v_weights || 0.8;
  v_sev := array_append(v_sev, (CASE WHEN v_hits = 0 THEN 'positive' WHEN v_hits <= 1 THEN 'neutral' ELSE 'warning' END)::text);
  v_evid := v_evid || CASE WHEN v_hits = 0
      THEN 'No filler buzzwords ("ninja", "rockstar", "world-class") detected.'
      ELSE format('Filler buzzwords present: %s. Real practitioners rarely need these.',
                  array_to_string((SELECT array_agg('"' || x || '"') FROM unnest(v_matches[1:4]) x), ', '))
    END;

  -- 3. Quantified specificity
  SELECT count(*) INTO v_hits
  FROM regexp_matches(v_resume, '\m\d+(\.\d+)?\s?(%|percent|x|ms|s|kb|mb|gb|qps|rps|users|requests|instances|nodes|records|rows|tickets|customers)\y', 'gi');
  SELECT coalesce(array_agg(m[1]), '{}') INTO v_matches
  FROM regexp_matches(v_resume, '\m(\d+(?:\.\d+)?\s?(?:%|percent|x|ms|s|kb|mb|gb|qps|rps|users|requests|instances|nodes|records|rows|tickets|customers))\y', 'gi') m;
  v_val := public._sp_clamp(0.35 + v_hits * 0.11);
  v_names := array_append(v_names, ('Quantified specificity')::text);
  v_vals := v_vals || v_val;
  v_weights := v_weights || 1.2;
  v_sev := array_append(v_sev, (CASE WHEN v_hits >= 4 THEN 'positive' WHEN v_hits >= 2 THEN 'neutral' ELSE 'warning' END)::text);
  v_evid := v_evid || CASE WHEN v_hits = 0
      THEN 'No measurable outcomes found (%, latency, scale, counts). Real work almost always leaves numbers.'
      ELSE format('%s quantified outcome%s found (e.g. "%s") — a strong authenticity marker.',
                  v_hits, CASE WHEN v_hits > 1 THEN 's' ELSE '' END, array_to_string(v_matches[1:3], '", "'))
    END;

  -- 4. Named-technology depth
  v_tool_re := '\m(react|vue|angular|svelte|node\.?js|deno|bun|python|django|flask|fastapi|pytorch|tensorflow|scikit-learn|sklearn|pandas|numpy|postgresql|postgres|mysql|mongodb|redis|kafka|docker|kubernetes|k8s|terraform|aws|gcp|azure|s3|lambda|graphql|grpc|rest|rust|golang|go|java|kotlin|swift|typescript|javascript|tailwind|next\.?js|prisma|supabase|nginx|linux|git|ci/cd|jenkins|airflow|spark|hadoop|elixir|rails|spring|laravel)\M';
  SELECT coalesce(array_agg(DISTINCT lower(m[1])), '{}') INTO v_tools
  FROM regexp_matches(v_rl, v_tool_re, 'gi') m;
  v_hits := cardinality(v_tools);
  v_val := public._sp_clamp(0.3 + v_hits * 0.09);
  v_names := array_append(v_names, ('Technology naming depth')::text);
  v_vals := v_vals || v_val;
  v_weights := v_weights || 1.0;
  v_sev := array_append(v_sev, (CASE WHEN v_hits >= 6 THEN 'positive' WHEN v_hits >= 3 THEN 'neutral' ELSE 'warning' END)::text);
  v_evid := v_evid || format('%s distinct named technologies detected%s. Vague resumes name few or none.',
      v_hits, CASE WHEN v_hits > 0 THEN ' (' || array_to_string(v_tools[1:6], ', ') || ')' ELSE '' END);

  -- 5. Vague claim density
  v_phrases := ARRAY['improved performance','increased efficiency','reduced costs','improved user experience',
    'worked with a team','helped build','contributed to','involved in','participated in','assisted with'];
  SELECT count(*), coalesce(array_agg(p), '{}') INTO v_hits, v_matches
  FROM unnest(v_phrases) p WHERE strpos(v_rl, p) > 0;
  v_val := public._sp_clamp(1 - (v_hits / greatest(1, v_words / 120)) * 0.5);
  v_names := array_append(v_names, ('Vague claim density')::text);
  v_vals := v_vals || v_val;
  v_weights := v_weights || 0.9;
  v_sev := array_append(v_sev, (CASE WHEN v_hits <= 1 THEN 'positive' WHEN v_hits <= 3 THEN 'warning' ELSE 'critical' END)::text);
  v_evid := v_evid || CASE WHEN v_hits = 0
      THEN 'No unattributed vague claims ("improved performance", "contributed to") detected.'
      ELSE format('Vague, unverifiable phrasing found: "%s". These hide the absence of ownership.',
                  array_to_string(v_matches[1:3], '", "'))
    END;

  -- 6. Ownership language
  SELECT count(*) INTO v_hits FROM regexp_matches(v_resume,
    '\m(i designed|i built|i implemented|i architected|i debugged|i migrated|i owned|i led|my design|my implementation|i chose|i decided|i profiled|i optimized|i wrote)\M', 'gi');
  v_val := public._sp_clamp(0.35 + v_hits * 0.1);
  v_names := array_append(v_names, ('Ownership language')::text);
  v_vals := v_vals || v_val;
  v_weights := v_weights || 1.1;
  v_sev := array_append(v_sev, (CASE WHEN v_hits >= 4 THEN 'positive' WHEN v_hits >= 2 THEN 'neutral' ELSE 'warning' END)::text);
  v_evid := v_evid || CASE WHEN v_hits = 0
      THEN 'No first-person ownership statements ("I designed", "I chose") — resumes written by tools tend to use passive collective phrasing.'
      ELSE format('%s first-person ownership statement%s detected, indicating personal accountability for decisions.',
                  v_hits, CASE WHEN v_hits > 1 THEN 's' ELSE '' END)
    END;

  -- 7. Section structure realism
  SELECT coalesce(array_agg(DISTINCT lower(regexp_replace(btrim(line), '[\s:\-–—]+$', ''))), '{}') INTO v_sections
  FROM regexp_split_to_table(v_resume, E'\r?\n') AS line
  WHERE btrim(line) ~* '^(skills?|experience|work experience|education|projects?|summary|profile|certifications?|achievements?|publications?)\s*[:\-–—]*\s*$';
  SELECT count(*) INTO v_found FROM (
    SELECT unnest(v_sections) INTERSECT SELECT unnest(ARRAY['skills','experience','education','projects','summary'])
  ) f;
  v_val := public._sp_clamp(0.3 + v_found * 0.16);
  v_names := array_append(v_names, ('Section structure realism')::text);
  v_vals := v_vals || v_val;
  v_weights := v_weights || 0.6;
  v_sev := array_append(v_sev, (CASE WHEN v_found >= 3 THEN 'positive' WHEN v_found >= 2 THEN 'neutral' ELSE 'warning' END)::text);
  v_evid := v_evid || format('Recognized sections: %s. Human-written resumes almost always carry standard sections.',
      CASE WHEN v_found > 0 THEN array_to_string(v_sections, ', ') ELSE 'none' END);

  -- weighted mean + leave-one-out impacts
  v_total_w := 0; v_sum_vw := 0;
  FOR v_i IN 1..cardinality(v_names) LOOP
    v_total_w := v_total_w + v_weights[v_i];
    v_sum_vw := v_sum_vw + v_vals[v_i] * v_weights[v_i];
  END LOOP;
  v_resume_score := round(100 * v_sum_vw / v_total_w);
  FOR v_i IN 1..cardinality(v_names) LOOP
    v_others_w := 0; v_others_vw := 0;
    FOR v_j IN 1..cardinality(v_names) LOOP
      IF v_j <> v_i THEN
        v_others_w := v_others_w + v_weights[v_j];
        v_others_vw := v_others_vw + v_vals[v_j] * v_weights[v_j];
      END IF;
    END LOOP;
    v_without := 100 * v_others_vw / greatest(v_others_w, 0.0001);
    v_impacts[v_i] := round(v_resume_score - v_without, 2);
    v_signals := v_signals || jsonb_build_array(jsonb_build_object(
      'component', 'resume',
      'signal_name', v_names[v_i],
      'value', round(v_vals[v_i], 4),
      'impact', v_impacts[v_i],
      'evidence', v_evid[v_i],
      'severity', v_sev[v_i]
    ));
  END LOOP;

  -- ================= SEMANTIC ALIGNMENT =================
  v_names := '{}'; v_vals := '{}'; v_weights := '{}'; v_evid := '{}'; v_sev := '{}'; v_impacts := '{}';

  v_rt := public._sp_tokenize(v_resume);
  v_et := public._sp_tokenize(v_expl);
  SELECT count(*) INTO v_inter FROM (
    SELECT unnest(v_rt) INTERSECT SELECT unnest(v_et)
  ) x;
  SELECT count(*) INTO v_union FROM (
    SELECT unnest(v_rt) UNION SELECT unnest(v_et)
  ) x;
  v_overlap := CASE WHEN v_union = 0 THEN 0 ELSE v_inter::numeric / v_union END;
  v_val := public._sp_clamp(0.25 + v_overlap * 1.6);
  v_names := array_append(v_names, ('Claim–explanation vocabulary overlap')::text);
  v_vals := v_vals || v_val;
  v_weights := v_weights || 1;
  v_sev := array_append(v_sev, (CASE WHEN v_overlap >= 0.25 THEN 'positive' WHEN v_overlap >= 0.12 THEN 'neutral' ELSE 'warning' END)::text);
  v_evid := v_evid || CASE
      WHEN v_overlap >= 0.25 THEN format('Strong vocabulary alignment (%s%% Jaccard) — the deep-dive uses the same concrete technical vocabulary as the resume claims.', round(v_overlap * 100))
      WHEN v_overlap >= 0.12 THEN format('Moderate vocabulary alignment (%s%% Jaccard). The explanation partially corroborates the resume claims.', round(v_overlap * 100))
      ELSE format('Weak vocabulary alignment (%s%% Jaccard). The deep-dive reads like it describes different work than the resume claims.', round(v_overlap * 100))
    END;

  v_phrases := ARRAY['because','therefore','instead','compared','benchmark','measured','profiled','tested',
    'iterated','first','then','after that','initially','decided','chose','tradeoff','trade-off','considered','evaluated'];
  SELECT count(*), coalesce(array_agg(p), '{}') INTO v_hits, v_matches
  FROM unnest(v_phrases) p WHERE strpos(lower(v_expl), p) > 0;
  v_val := public._sp_clamp(0.3 + v_hits * 0.12);
  v_names := array_append(v_names, ('Reasoning & process depth')::text);
  v_vals := v_vals || v_val;
  v_weights := v_weights || 1;
  v_sev := array_append(v_sev, (CASE WHEN v_hits >= 4 THEN 'positive' WHEN v_hits >= 2 THEN 'neutral' ELSE 'warning' END)::text);
  v_evid := v_evid || CASE WHEN v_hits = 0
      THEN 'No causal or sequential reasoning markers ("because", "first", "instead", "evaluated") — rehearsed or generated explanations tend to skip how decisions were made.'
      ELSE format('%s reasoning markers found (%s) — genuine explainers narrate decisions, not just outcomes.',
                  v_hits, array_to_string((SELECT array_agg('"' || x || '"') FROM unnest(v_matches[1:4]) x), ', '))
    END;

  v_phrases := ARRAY['broke','failed','failure','bug','crash','crashed','outage','regression','mistake','wrong',
    'rewrote','rolled back','rollback','race condition','memory leak','deadlock','bottleneck','incident','hotfix',
    'migrated away','tradeoff','trade-off','downside','limitation','learned the hard way'];
  SELECT count(*), coalesce(array_agg(p), '{}') INTO v_hits, v_matches
  FROM unnest(v_phrases) p WHERE strpos(lower(v_expl), p) > 0;
  v_val := public._sp_clamp(0.3 + v_hits * 0.14);
  v_names := array_append(v_names, ('Failure & tradeoff admission')::text);
  v_vals := v_vals || v_val;
  v_weights := v_weights || 1;
  v_sev := array_append(v_sev, (CASE WHEN v_hits >= 3 THEN 'positive' WHEN v_hits >= 1 THEN 'neutral' ELSE 'warning' END)::text);
  v_evid := v_evid || CASE WHEN v_hits = 0
      THEN 'No mention of anything that broke, failed or involved a tradeoff. Real engineers almost always have war stories; polished AI narratives do not.'
      ELSE format('%s failure/tradeoff marker%s (%s) — a strong signal of lived experience.',
                  v_hits, CASE WHEN v_hits > 1 THEN 's' ELSE '' END,
                  array_to_string((SELECT array_agg('"' || x || '"') FROM unnest(v_matches[1:3]) x), ', '))
    END;

  SELECT count(*) INTO v_hits FROM regexp_matches(v_expl, '\m\d+(\.\d+)?\M', 'g');
  v_val := public._sp_clamp(0.3 + v_hits * 0.1);
  v_names := array_append(v_names, ('Explanation specificity')::text);
  v_vals := v_vals || v_val;
  v_weights := v_weights || 1;
  v_sev := array_append(v_sev, (CASE WHEN v_hits >= 4 THEN 'positive' WHEN v_hits >= 2 THEN 'neutral' ELSE 'warning' END)::text);
  v_evid := v_evid || CASE WHEN v_hits = 0
      THEN 'No concrete numbers in the deep-dive (latency, counts, versions, team size). Vague narratives correlate with second-hand knowledge.'
      ELSE format('%s concrete numeric detail%s in the explanation — specifics that are hard to fabricate consistently.',
                  v_hits, CASE WHEN v_hits > 1 THEN 's' ELSE '' END)
    END;

  SELECT cardinality(v_et) INTO v_hits;
  v_val := public._sp_clamp(v_hits / 150.0);
  v_names := array_append(v_names, ('Deep-dive substance')::text);
  v_vals := v_vals || v_val;
  v_weights := v_weights || 1;
  v_sev := array_append(v_sev, (CASE WHEN v_hits >= 120 THEN 'positive' WHEN v_hits >= 60 THEN 'neutral' ELSE 'warning' END)::text);
  v_evid := v_evid || CASE WHEN v_hits < 60
      THEN format('Deep-dive is only %s words. Too thin to demonstrate genuine command of the project.', v_hits)
      ELSE format('%s words of substantive explanation — enough surface area for real knowledge to show.', v_hits)
    END;

  v_total_w := 0; v_sum_vw := 0;
  FOR v_i IN 1..cardinality(v_names) LOOP
    v_total_w := v_total_w + v_weights[v_i];
    v_sum_vw := v_sum_vw + v_vals[v_i] * v_weights[v_i];
  END LOOP;
  v_semantic_score := round(100 * v_sum_vw / v_total_w);
  FOR v_i IN 1..cardinality(v_names) LOOP
    v_others_w := 0; v_others_vw := 0;
    FOR v_j IN 1..cardinality(v_names) LOOP
      IF v_j <> v_i THEN
        v_others_w := v_others_w + v_weights[v_j];
        v_others_vw := v_others_vw + v_vals[v_j] * v_weights[v_j];
      END IF;
    END LOOP;
    v_without := 100 * v_others_vw / greatest(v_others_w, 0.0001);
    v_impacts[v_i] := round(v_semantic_score - v_without, 2);
    v_signals := v_signals || jsonb_build_array(jsonb_build_object(
      'component', 'semantic',
      'signal_name', v_names[v_i],
      'value', round(v_vals[v_i], 4),
      'impact', v_impacts[v_i],
      'evidence', v_evid[v_i],
      'severity', v_sev[v_i]
    ));
  END LOOP;

  -- ================= GITHUB (neutral in this deployment) =================
  v_signals := v_signals || jsonb_build_array(jsonb_build_object(
    'component', 'github',
    'signal_name', CASE WHEN v_gh IS NULL THEN 'No GitHub profile provided' ELSE 'GitHub corpus not fetched' END,
    'value', 0.5,
    'impact', 0,
    'evidence', CASE WHEN v_gh IS NULL
      THEN 'No GitHub username was submitted, so code-intelligence scoring is neutral and the ensemble leans on the other three engines.'
      ELSE format('GitHub handle @%s was recorded, but outbound GitHub API access is not enabled in this deployment, so code-intelligence scoring stays neutral.', v_gh)
    END,
    'severity', 'neutral'
  ));

  -- ================= BEHAVIORAL =================
  v_names := '{}'; v_vals := '{}'; v_weights := '{}'; v_evid := '{}'; v_sev := '{}'; v_impacts := '{}';

  IF NOT v_consent THEN
    v_behavioral_score := 50;
    v_signals := v_signals || jsonb_build_array(jsonb_build_object(
      'component', 'behavioral',
      'signal_name', 'Behavioral analysis not consented',
      'value', 0.5,
      'impact', 0,
      'evidence', 'Behavioral consent was not given, so stylometric scoring is neutral and reweighted out of the ensemble emphasis.',
      'severity', 'neutral'
    ));
  ELSE
    -- 1. Sentence rhythm variety
    WITH sentences AS (
      SELECT array_length(regexp_split_to_array(btrim(x), '\s+'), 1) AS len
      FROM regexp_split_to_table(v_expl, '[.!?]+') AS x
      WHERE length(btrim(x)) > 3
    )
    SELECT count(*), coalesce(avg(len), 0), coalesce(stddev_pop(len), 0)
      INTO v_sent_count, v_mean, v_std
    FROM sentences;
    v_cv := CASE WHEN v_mean > 0 THEN v_std / v_mean ELSE 0 END;
    v_val := public._sp_clamp(0.3 + v_cv * 1.2);
    v_names := array_append(v_names, ('Sentence rhythm variety')::text);
    v_vals := v_vals || v_val;
    v_weights := v_weights || 1.1;
    v_sev := array_append(v_sev, (CASE WHEN v_cv >= 0.45 THEN 'positive' WHEN v_cv >= 0.25 THEN 'neutral' ELSE 'warning' END)::text);
    v_evid := v_evid || CASE WHEN v_sent_count < 3
        THEN 'Too few sentences to evaluate natural writing rhythm.'
        ELSE format('Coefficient of variation of sentence length is %s%%. Low variation (uniform rhythm) is a hallmark of generated text; humans mix short punches with long winding sentences.', round(v_cv * 100))
      END;

    -- 2. First-person ownership density
    SELECT count(*) INTO v_fp FROM regexp_matches(v_expl, '\m(i|me|my|mine|myself)\M', 'gi');
    v_words_raw := greatest(1, array_length(regexp_split_to_array(v_expl, '\s+'), 1));
    v_val := public._sp_clamp(0.2 + (v_fp / greatest(1, v_words_raw / 50)) * 0.5);
    v_names := array_append(v_names, ('Personal voice presence')::text);
    v_vals := v_vals || v_val;
    v_weights := v_weights || 1.2;
    v_sev := array_append(v_sev, (CASE WHEN v_fp >= 6 THEN 'positive' WHEN v_fp >= 2 THEN 'neutral' ELSE 'warning' END)::text);
    v_evid := v_evid || CASE WHEN v_fp < 2
        THEN 'The deep-dive barely uses first-person voice. People describing their own work say "I" a lot; ghostwritten or generated narratives drift into passive third person.'
        ELSE format('%s first-person references across the deep-dive — the narrator talks like someone who was actually in the room.', v_fp)
      END;

    -- 3. Natural uncertainty markers
    v_phrases := ARRAY['honestly','to be fair','at first','initially','actually','in hindsight','i thought',
      'i assumed','turns out','eventually','after some debugging'];
    SELECT count(*), coalesce(array_agg(p), '{}') INTO v_hits, v_matches
    FROM unnest(v_phrases) p WHERE strpos(lower(v_expl), p) > 0;
    v_val := public._sp_clamp(0.35 + v_hits * 0.16);
    v_names := array_append(v_names, ('Natural uncertainty markers')::text);
    v_vals := v_vals || v_val;
    v_weights := v_weights || 0.9;
    v_sev := array_append(v_sev, (CASE WHEN v_hits >= 2 THEN 'positive' WHEN v_hits >= 1 THEN 'neutral' ELSE 'warning' END)::text);
    v_evid := v_evid || CASE WHEN v_hits = 0
        THEN 'No natural uncertainty language ("at first", "turns out", "in hindsight"). Overly confident narratives with zero self-correction read as manufactured.'
        ELSE format('Natural self-correction language present (%s) — confident people still narrate their wrong turns.',
                    array_to_string((SELECT array_agg('"' || x || '"') FROM unnest(v_matches[1:3]) x), ', '))
      END;

    -- 4. Rehearsed / essay-style markers
    v_phrases := ARRAY['as previously mentioned','as i mentioned','needless to say','in conclusion','firstly',
      'secondly','lastly','it is worth noting','it is important to note','furthermore','moreover','additionally'];
    SELECT count(*), coalesce(array_agg(p), '{}') INTO v_hits, v_matches
    FROM unnest(v_phrases) p WHERE strpos(lower(v_expl), p) > 0;
    v_val := public._sp_clamp(1 - v_hits * 0.22);
    v_names := array_append(v_names, ('Rehearsal & boilerplate markers')::text);
    v_vals := v_vals || v_val;
    v_weights := v_weights || 1.0;
    v_sev := array_append(v_sev, (CASE WHEN v_hits = 0 THEN 'positive' WHEN v_hits <= 1 THEN 'neutral' ELSE 'warning' END)::text);
    v_evid := v_evid || CASE WHEN v_hits = 0
        THEN 'No essay-style boilerplate ("in conclusion", "furthermore") — conversational deep-dives read as authentic.'
        ELSE format('Essay-style connectives detected (%s) — this reads like prepared writing, not recalling real work.',
                    array_to_string((SELECT array_agg('"' || x || '"') FROM unnest(v_matches[1:3]) x), ', '))
      END;

    -- 5. Voice consistency between resume and deep-dive
    SELECT coalesce(avg(array_length(regexp_split_to_array(btrim(s), '\s+'), 1)), 0) INTO v_res_sent_mean
    FROM regexp_split_to_table(v_resume, '[.!?]+') AS s WHERE length(btrim(s)) > 3;
    v_expl_sent_mean := v_mean;
    v_drift := abs(v_expl_sent_mean - v_res_sent_mean) / greatest(1, (v_expl_sent_mean + v_res_sent_mean) / 2);
    v_val := public._sp_clamp(1 - v_drift * 0.8);
    v_names := array_append(v_names, ('Voice consistency with resume')::text);
    v_vals := v_vals || v_val;
    v_weights := v_weights || 0.8;
    v_sev := array_append(v_sev, (CASE WHEN v_drift <= 0.4 THEN 'positive' WHEN v_drift <= 0.8 THEN 'neutral' ELSE 'warning' END)::text);
    v_evid := array_append(v_evid, (format('Average sentence length drift between resume and deep-dive is %s%%. A large stylometric gap suggests the two documents were not written by the same hand.', round(v_drift * 100)))::text);

    v_total_w := 0; v_sum_vw := 0;
    FOR v_i IN 1..cardinality(v_names) LOOP
      v_total_w := v_total_w + v_weights[v_i];
      v_sum_vw := v_sum_vw + v_vals[v_i] * v_weights[v_i];
    END LOOP;
    v_behavioral_score := round(100 * v_sum_vw / v_total_w);
    FOR v_i IN 1..cardinality(v_names) LOOP
      v_others_w := 0; v_others_vw := 0;
      FOR v_j IN 1..cardinality(v_names) LOOP
        IF v_j <> v_i THEN
          v_others_w := v_others_w + v_weights[v_j];
          v_others_vw := v_others_vw + v_vals[v_j] * v_weights[v_j];
        END IF;
      END LOOP;
      v_without := 100 * v_others_vw / greatest(v_others_w, 0.0001);
      v_impacts[v_i] := round(v_behavioral_score - v_without, 2);
      v_signals := v_signals || jsonb_build_array(jsonb_build_object(
        'component', 'behavioral',
        'signal_name', v_names[v_i],
        'value', round(v_vals[v_i], 4),
        'impact', v_impacts[v_i],
        'evidence', v_evid[v_i],
        'severity', v_sev[v_i]
      ));
    END LOOP;
  END IF;

  -- ================= ENSEMBLE =================
  v_score := round(v_resume_score * 0.35 + v_semantic_score * 0.25 + v_github_score * 0.25 + v_behavioral_score * 0.15);
  v_risk := CASE
    WHEN v_score >= 75 THEN 'authentic'
    WHEN v_score >= 55 THEN 'likely_authentic'
    WHEN v_score >= 40 THEN 'uncertain'
    ELSE 'high_risk' END;
  v_component_scores := jsonb_build_object(
    'resume', v_resume_score,
    'semantic', v_semantic_score,
    'github', v_github_score,
    'behavioral', v_behavioral_score
  );

  SELECT string_agg(
           format('%s (%s%s pts)', s->>'signal_name',
                  CASE WHEN (s->>'impact')::numeric > 0 THEN '+' ELSE '' END,
                  trim_scale((s->>'impact')::numeric)),
           ', ' ORDER BY abs((s->>'impact')::numeric) DESC)
    INTO v_top
  FROM (
    SELECT s FROM jsonb_array_elements(v_signals) s
    WHERE (s->>'impact')::numeric <> 0
    ORDER BY abs((s->>'impact')::numeric) DESC
    LIMIT 3
  ) t;
  v_summary := CASE WHEN v_top IS NULL THEN 'All signals were near-neutral.'
                    ELSE 'Score driven mainly by ' || v_top || '.' END;

  INSERT INTO public.analyses (
    user_id, tenant_id, resume_text, github_username, project_explanation, behavioral_consent,
    score, risk_category, component_scores, model_version
  )
  SELECT v_uid, (SELECT tenant_id FROM public.profiles WHERE id = v_uid), v_resume, v_gh, v_expl, v_consent,
         v_score, v_risk, v_component_scores, v_model
  RETURNING id INTO v_analysis_id;

  INSERT INTO public.analysis_signals (analysis_id, component, signal_name, value, impact, evidence, severity)
  SELECT v_analysis_id, s->>'component', s->>'signal_name',
         (s->>'value')::real, (s->>'impact')::real, s->>'evidence', s->>'severity'
  FROM jsonb_array_elements(v_signals) s;

  INSERT INTO public.audit_logs (actor_id, action, target_id, details)
  VALUES (v_uid, 'analysis.run', v_analysis_id, jsonb_build_object('score', v_score, 'risk_category', v_risk));

  RETURN jsonb_build_object(
    'analysis_id', v_analysis_id,
    'score', v_score,
    'risk_category', v_risk,
    'component_scores', v_component_scores,
    'signals', v_signals,
    'model_version', v_model,
    'summary', v_summary
  );
END $$;

REVOKE ALL ON FUNCTION public.run_analysis(text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.run_analysis(text, text, text, boolean) TO authenticated;

-- ============================================================
-- admin_stats
-- ============================================================
CREATE OR REPLACE FUNCTION public.admin_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT jsonb_build_object(
    'total_users', (SELECT count(*) FROM public.profiles),
    'total_admins', (SELECT count(*) FROM public.profiles WHERE role = 'admin'),
    'total_analyses', (SELECT count(*) FROM public.analyses),
    'avg_score', coalesce((SELECT round(avg(score)) FROM public.analyses), 0),
    'risk_distribution', jsonb_build_object(
      'authentic', (SELECT count(*) FROM public.analyses WHERE risk_category = 'authentic'),
      'likely_authentic', (SELECT count(*) FROM public.analyses WHERE risk_category = 'likely_authentic'),
      'uncertain', (SELECT count(*) FROM public.analyses WHERE risk_category = 'uncertain'),
      'high_risk', (SELECT count(*) FROM public.analyses WHERE risk_category = 'high_risk')
    ),
    'daily_analyses', coalesce((
      SELECT jsonb_agg(jsonb_build_object('date', d::date, 'count', c, 'avg_score', a) ORDER BY d)
      FROM (
        SELECT date_trunc('day', created_at) AS d, count(*) AS c, round(avg(score)) AS a
        FROM public.analyses
        WHERE created_at >= now() - interval '14 days'
        GROUP BY 1
      ) x
    ), '[]'::jsonb),
    'recent_analyses', coalesce((
      SELECT jsonb_agg(row_to_json(r)) FROM (
        SELECT id, user_id, score, risk_category, github_username, behavioral_consent,
               model_version, component_scores, created_at
        FROM public.analyses ORDER BY created_at DESC LIMIT 10
      ) r
    ), '[]'::jsonb),
    'recent_logs', coalesce((
      SELECT jsonb_agg(row_to_json(l)) FROM (
        SELECT id, action, details, created_at
        FROM public.audit_logs ORDER BY created_at DESC LIMIT 20
      ) l
    ), '[]'::jsonb),
    'jobs_by_status', coalesce((
      SELECT jsonb_object_agg(status, c) FROM (
        SELECT status, count(*) c FROM public.jobs GROUP BY status
      ) j
    ), '{}'::jsonb),
    'applications_by_status', coalesce((
      SELECT jsonb_object_agg(status, c) FROM (
        SELECT status, count(*) c FROM public.applications GROUP BY status
      ) a
    ), '{}'::jsonb),
    'total_jobs', (SELECT count(*) FROM public.jobs),
    'published_jobs', (SELECT count(*) FROM public.jobs WHERE status = 'PUBLISHED'),
    'total_applications', (SELECT count(*) FROM public.applications),
    'upcoming_interviews', (SELECT count(*) FROM public.interviews WHERE scheduled_at >= now()),
    'hired_count', (SELECT count(*) FROM public.applications WHERE status = 'HIRED')
  ) INTO v;

  RETURN v;
END $$;

REVOKE ALL ON FUNCTION public.admin_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_stats() TO authenticated;

-- ============================================================
-- admin_set_role
-- ============================================================
CREATE OR REPLACE FUNCTION public.admin_set_role(p_user_id uuid, p_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_previous text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_role NOT IN ('candidate', 'admin') THEN
    RAISE EXCEPTION 'Invalid role';
  END IF;
  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot change your own role';
  END IF;

  SELECT role INTO v_previous FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF v_previous IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  UPDATE public.profiles SET role = p_role WHERE id = p_user_id;

  INSERT INTO public.audit_logs (actor_id, action, target_id, details)
  VALUES (auth.uid(), 'user.role_changed', p_user_id, jsonb_build_object('from', v_previous, 'to', p_role));
END $$;

REVOKE ALL ON FUNCTION public.admin_set_role(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_role(uuid, text) TO authenticated;

-- ============================================================
-- reference skill catalogue (synthetic, generic industry skills)
-- ============================================================
INSERT INTO public.skills (name, category) VALUES
  ('TypeScript', 'LANGUAGE'), ('JavaScript', 'LANGUAGE'), ('Python', 'LANGUAGE'),
  ('Go', 'LANGUAGE'), ('Rust', 'LANGUAGE'), ('Java', 'LANGUAGE'), ('SQL', 'LANGUAGE'),
  ('React', 'FRONTEND'), ('Vue', 'FRONTEND'), ('Next.js', 'FRONTEND'), ('Tailwind CSS', 'FRONTEND'),
  ('Accessibility', 'FRONTEND'), ('Node.js', 'BACKEND'), ('Express', 'BACKEND'),
  ('PostgreSQL', 'DATABASE'), ('Supabase', 'DATABASE'), ('Redis', 'DATABASE'),
  ('Docker', 'DEVOPS'), ('Kubernetes', 'DEVOPS'), ('CI/CD', 'DEVOPS'), ('Terraform', 'DEVOPS'),
  ('AWS', 'CLOUD'), ('Git', 'TOOLING'), ('Testing', 'QUALITY'), ('System Design', 'ARCHITECTURE'),
  ('REST APIs', 'BACKEND'), ('GraphQL', 'BACKEND'), ('Data Modelling', 'DATABASE')
ON CONFLICT (name) DO NOTHING;
