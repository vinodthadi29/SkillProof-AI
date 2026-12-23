/*
SkillProof AI — Semantic alignment between claimed skills and the
project deep-dive explanation. Lexical-overlap + specificity +
process-depth ensemble with evidence extraction.
*/

import { clamp } from './resume_forensics.ts';

export interface SemanticOutput {
  score: number;
  signals: {
    name: string;
    value: number;
    evidence: string;
    severity: 'positive' | 'neutral' | 'warning' | 'critical';
    impact: number;
  }[];
}

const STOP = new Set([
  'the','a','an','and','or','but','in','on','at','to','for','of','with','by','from','up','about','into','over','after','is','are','was','were','be','been','being','have','has','had','do','does','did','will','would','could','should','may','might','must','can','this','that','these','those','it','its','i','my','we','our','you','your','he','she','they','them','their','as','if','not','no','so','very','just','also','than','then','there','here','when','where','which','who','what','how','all','any','both','each','few','more','most','other','some','such','only','own','same','too','s','t','don','now','m','ve','re','ll','d','o',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

const FAILURE_MARKERS = [
  'broke', 'failed', 'failure', 'bug', 'crash', 'crashed', 'outage', 'regression',
  'mistake', 'wrong', 'rewrote', 'rolled back', 'rollback', 'race condition',
  'memory leak', 'deadlock', 'bottleneck', 'incident', 'hotfix', 'migrated away',
  'tradeoff', 'trade-off', 'downside', 'limitation', 'learned the hard way',
];

const PROCESS_MARKERS = [
  'because', 'therefore', 'instead', 'compared', 'benchmark', 'measured',
  'profiled', 'tested', 'iterated', 'first', 'then', 'after that', 'initially',
  'decided', 'chose', 'tradeoff', 'trade-off', 'considered', 'evaluated',
];

export function analyzeSemantic(resume: string, explanation: string): SemanticOutput {
  const resumeTokens = new Set(tokenize(resume));
  const explTokens = tokenize(explanation);
  const explSet = new Set(explTokens);
  const explLower = explanation.toLowerCase();
  const signals: SemanticOutput['signals'] = [];

  // 1. Vocabulary overlap between claims and explanation
  const overlap = jaccard(resumeTokens, explSet);
  const overlapScore = clamp(0.25 + overlap * 1.6);
  signals.push({
    name: 'Claim–explanation vocabulary overlap',
    value: overlapScore,
    severity: overlap >= 0.25 ? 'positive' : overlap >= 0.12 ? 'neutral' : 'warning',
    evidence:
      overlap >= 0.25
        ? `Strong vocabulary alignment (${Math.round(overlap * 100)}% Jaccard) — the deep-dive uses the same concrete technical vocabulary as the resume claims.`
        : overlap >= 0.12
        ? `Moderate vocabulary alignment (${Math.round(overlap * 100)}% Jaccard). The explanation partially corroborates the resume claims.`
        : `Weak vocabulary alignment (${Math.round(overlap * 100)}% Jaccard). The deep-dive reads like it describes different work than the resume claims.`,
  });

  // 2. Process depth (causal reasoning, sequencing, evaluation)
  const processHits = PROCESS_MARKERS.filter((m) => explLower.includes(m));
  const processScore = clamp(0.3 + processHits.length * 0.12);
  signals.push({
    name: 'Reasoning & process depth',
    value: processScore,
    severity: processHits.length >= 4 ? 'positive' : processHits.length >= 2 ? 'neutral' : 'warning',
    evidence:
      processHits.length === 0
        ? 'No causal or sequential reasoning markers ("because", "first", "instead", "evaluated") — rehearsed or generated explanations tend to skip how decisions were made.'
        : `${processHits.length} reasoning markers found (${processHits.slice(0, 4).map((m) => `"${m}"`).join(', ')}) — genuine explainers narrate decisions, not just outcomes.`,
  });

  // 3. Failure & tradeoff admission
  const failHits = FAILURE_MARKERS.filter((m) => explLower.includes(m));
  const failScore = clamp(0.3 + failHits.length * 0.14);
  signals.push({
    name: 'Failure & tradeoff admission',
    value: failScore,
    severity: failHits.length >= 3 ? 'positive' : failHits.length >= 1 ? 'neutral' : 'warning',
    evidence:
      failHits.length === 0
        ? 'No mention of anything that broke, failed or involved a tradeoff. Real engineers almost always have war stories; polished AI narratives do not.'
        : `${failHits.length} failure/tradeoff marker${failHits.length > 1 ? 's' : ''} (${failHits.slice(0, 3).map((m) => `"${m}"`).join(', ')}) — a strong signal of lived experience.`,
  });

  // 4. Explanation specificity (numbers, versions, names)
  const numHits = (explanation.match(/\b\d+(?:\.\d+)?\b/g) ?? []).length;
  const specScore = clamp(0.3 + numHits * 0.1);
  signals.push({
    name: 'Explanation specificity',
    value: specScore,
    severity: numHits >= 4 ? 'positive' : numHits >= 2 ? 'neutral' : 'warning',
    evidence:
      numHits === 0
        ? 'No concrete numbers in the deep-dive (latency, counts, versions, team size). Vague narratives correlate with second-hand knowledge.'
        : `${numHits} concrete numeric detail${numHits > 1 ? 's' : ''} in the explanation — specifics that are hard to fabricate consistently.`,
  });

  // 5. Explanation length & substance
  const wordCount = explTokens.length;
  const lenScore = clamp(wordCount / 150);
  signals.push({
    name: 'Deep-dive substance',
    value: lenScore,
    severity: wordCount >= 120 ? 'positive' : wordCount >= 60 ? 'neutral' : 'warning',
    evidence:
      wordCount < 60
        ? `Deep-dive is only ${wordCount} words. Too thin to demonstrate genuine command of the project.`
        : `${wordCount} words of substantive explanation — enough surface area for real knowledge to show.`,
  });

  const totalW = signals.length;
  const score = Math.round((signals.reduce((s, x) => s + x.value, 0) / totalW) * 100);
  const withImpacts = signals.map((s) => {
    const others = signals.filter((o) => o !== s);
    const without = (others.reduce((acc, o) => acc + o.value, 0) / (others.length || 1)) * 100;
    return { ...s, impact: Math.round((score - without) * 100) / 100 };
  });

  return { score, signals: withImpacts };
}
