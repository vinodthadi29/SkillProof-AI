/*
SkillProof AI — Resume authenticity forensics.

Heuristic-statistical ensemble over lexical, stylometric and specificity
features of the resume text. Each detector returns a value in [0,1]
(higher = more authentic) plus evidence. The component score is the
weighted mean; impacts are the per-detector point contributions
detected by leave-one-out reweighting of the mean.
*/

export interface DetectorOutput {
  name: string;
  value: number;
  evidence: string;
  severity: 'positive' | 'neutral' | 'warning' | 'critical';
  weight: number;
}

const AI_PHRASES = [
  'spearheaded end-to-end', 'leveraged cutting-edge', 'seamlessly integrated',
  "in today's fast-paced", 'dynamic and results-driven', 'passionate about leveraging',
  'proven track record of success', 'excellent communication skills',
  'highly motivated individual', 'think outside the box', 'synergy',
  'responsible for various tasks', 'worked on various projects',
  'utilized best practices', 'delivered impactful results', 'results-oriented professional',
];

const BUZZWORDS = [
  'synergy', 'ninja', 'rockstar', 'guru', 'wizard', 'thought leader',
  'disruptive', 'revolutionary', 'world-class', 'best-in-class',
  'go-getter', 'self-starter extraordinaire',
];

const VAGUE_CLAIMS = [
  'improved performance', 'increased efficiency', 'reduced costs',
  'improved user experience', 'worked with a team', 'helped build',
  'contributed to', 'involved in', 'participated in', 'assisted with',
];

const SPECIFICITY_RE = /\b\d+(?:\.\d+)?\s?(%|percent|x|ms|s|kb|mb|gb|qps|rps|users|requests|instances|nodes|records|rows|tickets|customers)\b/gi;

const TOOL_RE = /\b(react|vue|angular|svelte|node\.?js|deno|bun|python|django|flask|fastapi|pytorch|tensorflow|scikit-learn|sklearn|pandas|numpy|postgresql|postgres|mysql|mongodb|redis|kafka|docker|kubernetes|k8s|terraform|aws|gcp|azure|s3|lambda|graphql|grpc|rest|rust|golang|go|java|kotlin|swift|c\+\+|c#|typescript|javascript|tailwind|next\.?js|vue|svelte|prisma|supabase|nginx|linux|git|ci\/cd|jenkins|airflow|spark|hadoop|elixir|rails|spring|laravel)\b/gi;

const OWNERSHIP_RE = /\b(i designed|i built|i implemented|i architected|i debugged|i migrated|i owned|i led|my design|my implementation|i chose|i decided|i profiled|i optimized|i wrote)\b/gi;

export function splitSections(text: string): { name: string; body: string }[] {
  const lines = text.split(/\r?\n/);
  const sections: { name: string; body: string }[] = [];
  let current = { name: 'header', body: '' as string[] };
  const headerish = /^(skills?|experience|work experience|education|projects?|summary|profile|certifications?|achievements?|publications?)\s*[:\-–—]?\s*$/i;
  for (const line of lines) {
    if (headerish.test(line.trim())) {
      sections.push({ name: current.name, body: current.body.join('\n') });
      current = { name: line.trim().replace(/[:\-–—]\s*$/, '').toLowerCase(), body: [] as unknown as string[] };
    } else {
      current.body.push(line);
    }
  }
  sections.push({ name: current.name, body: current.body.join('\n') });
  return sections.filter((s) => s.body.trim().length > 0);
}

function countMatches(text: string, re: RegExp): number {
  const m = text.match(re);
  return m ? m.length : 0;
}

export function analyzeResume(text: string): { score: number; detectors: DetectorOutput[] } {
  const lower = text.toLowerCase();
  const words = text.split(/\s+/).filter(Boolean);
  const wordCount = words.length || 1;

  const detectors: DetectorOutput[] = [];

  // 1. AI boilerplate density
  const aiHits = AI_PHRASES.filter((p) => lower.includes(p));
  const aiDensity = aiHits.length / Math.max(1, wordCount / 120);
  const aiScore = clamp(1 - aiDensity * 0.6);
  detectors.push({
    name: 'AI boilerplate density',
    value: aiScore,
    weight: 1.4,
    severity: aiHits.length === 0 ? 'positive' : aiHits.length <= 2 ? 'warning' : 'critical',
    evidence:
      aiHits.length === 0
        ? 'No stock AI-generation phrases found ("spearheaded end-to-end", "leveraged cutting-edge", etc.).'
        : `Found ${aiHits.length} boilerplate phrase${aiHits.length > 1 ? 's' : ''} commonly produced by resume generators: "${aiHits.slice(0, 3).join('", "')}".`,
  });

  // 2. Buzzword stacking
  const buzzHits = BUZZWORDS.filter((b) => new RegExp(`\\b${b}\\b`, 'i').test(lower));
  const buzzScore = clamp(1 - buzzHits.length * 0.18);
  detectors.push({
    name: 'Buzzword stacking',
    value: buzzScore,
    weight: 0.8,
    severity: buzzHits.length === 0 ? 'positive' : buzzHits.length <= 1 ? 'neutral' : 'warning',
    evidence:
      buzzHits.length === 0
        ? 'No filler buzzwords ("ninja", "rockstar", "world-class") detected.'
        : `Filler buzzwords present: ${buzzHits.slice(0, 4).map((b) => `"${b}"`).join(', ')}. Real practitioners rarely need these.`,
  });

  // 3. Quantified specificity
  const quantHits = countMatches(text, SPECIFICITY_RE);
  const quantScore = clamp(0.35 + quantHits * 0.11);
  detectors.push({
    name: 'Quantified specificity',
    value: quantScore,
    weight: 1.2,
    severity: quantHits >= 4 ? 'positive' : quantHits >= 2 ? 'neutral' : 'warning',
    evidence:
      quantHits === 0
        ? 'No measurable outcomes found (%, latency, scale, counts). Real work almost always leaves numbers.'
        : `${quantHits} quantified outcome${quantHits > 1 ? 's' : ''} found (e.g. "${(text.match(SPECIFICITY_RE) ?? []).slice(0, 3).join('", "')}") — a strong authenticity marker.`,
  });

  // 4. Named-technology depth
  const toolHits = new Set((lower.match(TOOL_RE) ?? []).map((t) => t));
  const toolScore = clamp(0.3 + toolHits.size * 0.09);
  detectors.push({
    name: 'Technology naming depth',
    value: toolScore,
    weight: 1.0,
    severity: toolHits.size >= 6 ? 'positive' : toolHits.size >= 3 ? 'neutral' : 'warning',
    evidence: `${toolHits.size} distinct named technologies detected${toolHits.size ? ` (${[...toolHits].slice(0, 6).join(', ')})` : ''}. Vague resumes name few or none.`,
  });

  // 5. Vague claim density
  const vagueHits = VAGUE_CLAIMS.filter((v) => lower.includes(v));
  const vagueDensity = vagueHits.length / Math.max(1, wordCount / 120);
  const vagueScore = clamp(1 - vagueDensity * 0.5);
  detectors.push({
    name: 'Vague claim density',
    value: vagueScore,
    weight: 0.9,
    severity: vagueHits.length <= 1 ? 'positive' : vagueHits.length <= 3 ? 'warning' : 'critical',
    evidence:
      vagueHits.length === 0
        ? 'No unattributed vague claims ("improved performance", "contributed to") detected.'
        : `Vague, unverifiable phrasing found: "${vagueHits.slice(0, 3).join('", "')}". These hide the absence of ownership.`,
  });

  // 6. Ownership language
  const ownHits = countMatches(text, OWNERSHIP_RE);
  const ownScore = clamp(0.35 + ownHits * 0.1);
  detectors.push({
    name: 'Ownership language',
    value: ownScore,
    weight: 1.1,
    severity: ownHits >= 4 ? 'positive' : ownHits >= 2 ? 'neutral' : 'warning',
    evidence:
      ownHits === 0
        ? 'No first-person ownership statements ("I designed", "I chose") — resumes written by tools tend to use passive collective phrasing.'
        : `${ownHits} first-person ownership statement${ownHits > 1 ? 's' : ''} detected, indicating personal accountability for decisions.`,
  });

  // 7. Section structure realism
  const sections = splitSections(text);
  const expected = ['skills', 'experience', 'education', 'projects', 'summary'];
  const found = sections.filter((s) => expected.includes(s.name)).map((s) => s.name);
  const structureScore = clamp(0.3 + found.length * 0.16);
  detectors.push({
    name: 'Section structure realism',
    value: structureScore,
    weight: 0.6,
    severity: found.length >= 3 ? 'positive' : found.length >= 2 ? 'neutral' : 'warning',
    evidence: `Recognized sections: ${found.length ? found.join(', ') : 'none'}. Human-written resumes almost always carry standard sections.`,
  });

  // Weighted mean
  const totalW = detectors.reduce((s, d) => s + d.weight, 0);
  const score = Math.round(
    (detectors.reduce((s, d) => s + d.value * d.weight, 0) / totalW) * 100
  );

  // Leave-one-out impact attribution
  const detectorsWithImpact = detectors.map((d) => {
    const others = detectors.filter((o) => o !== d);
    const wo = others.reduce((s, o) => s + o.weight, 0);
    const without = (others.reduce((s, o) => s + o.value * o.weight, 0) / wo) * 100;
    return { ...d, impact: Math.round((score - without) * 100) / 100 };
  });

  return { score, detectors: detectorsWithImpact };
}

export function clamp(v: number, lo = 0, hi = 1): number {
  return Math.min(hi, Math.max(lo, v));
}
