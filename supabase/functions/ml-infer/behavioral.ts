/*
SkillProof AI — Behavioral scoring.

Stylometric and pragmatic analysis of the free-text deep-dive: sentence
variety, hedging authenticity, consistency of voice, first-person
ownership density, and boilerplate/rehearsal markers. Uses the standard
behavioral weighting (25% of the ensemble when consented).
*/

import { clamp } from './resume_forensics.ts';

export interface BehavioralOutput {
  score: number;
  signals: {
    name: string;
    value: number;
    evidence: string;
    severity: 'positive' | 'neutral' | 'warning' | 'critical';
    impact: number;
  }[];
}

const HEDGES = ['honestly', 'to be fair', 'at first', 'initially', 'actually', 'in hindsight', 'i thought', 'i assumed', 'turns out', 'eventually', 'after some debugging'];

const REHEARSAL_MARKERS = [
  'as previously mentioned', 'as i mentioned', 'needless to say', 'in conclusion',
  'firstly', 'secondly', 'lastly', 'it is worth noting', 'it is important to note',
  'furthermore', 'moreover', 'additionally',
];

const FIRST_PERSON = /\b(i|me|my|mine|myself)\b/gi;

export function analyzeBehavioral(explanation: string, resume: string, consented: boolean): BehavioralOutput {
  if (!consented) {
    return {
      score: 50,
      signals: [
        {
          name: 'Behavioral analysis not consented',
          value: 0.5,
          severity: 'neutral',
          impact: 0,
          evidence: 'Behavioral consent was not given, so stylometric scoring is neutral and reweighted out of the ensemble emphasis.',
        },
      ],
    };
  }

  const sentences = explanation.split(/[.!?]+/).map((s) => s.trim()).filter((s) => s.length > 3);
  const words = explanation.split(/\s+/).filter(Boolean);
  const signals: BehavioralOutput['signals'] = [];

  // 1. Sentence length variety — humans vary; generators are metronomic
  const lens = sentences.map((s) => s.split(/\s+/).length);
  const meanLen = lens.length ? lens.reduce((s, x) => s + x, 0) / lens.length : 0;
  const stdLen = lens.length > 1 ? Math.sqrt(lens.reduce((s, x) => s + (x - meanLen) ** 2, 0) / lens.length) : 0;
  const cv = meanLen > 0 ? stdLen / meanLen : 0;
  const varietyScore = clamp(0.3 + cv * 1.2);
  signals.push({
    name: 'Sentence rhythm variety',
    value: varietyScore,
    severity: cv >= 0.45 ? 'positive' : cv >= 0.25 ? 'neutral' : 'warning',
    evidence:
      sentences.length < 3
        ? 'Too few sentences to evaluate natural writing rhythm.'
        : `Coefficient of variation of sentence length is ${Math.round(cv * 100)}%. Low variation (uniform rhythm) is a hallmark of generated text; humans mix short punches with long winding sentences.`,
  });

  // 2. First-person ownership density
  const fpHits = (explanation.match(FIRST_PERSON) ?? []).length;
  const fpDensity = fpHits / Math.max(1, words.length / 50);
  const fpScore = clamp(0.2 + fpDensity * 0.5);
  signals.push({
    name: 'Personal voice presence',
    value: fpScore,
    severity: fpHits >= 6 ? 'positive' : fpHits >= 2 ? 'neutral' : 'warning',
    evidence:
      fpHits < 2
        ? 'The deep-dive barely uses first-person voice. People describing their own work say "I" a lot; ghostwritten or generated narratives drift into passive third person.'
        : `${fpHits} first-person references across the deep-dive — the narrator talks like someone who was actually in the room.`,
  });

  // 3. Hedging authenticity — natural uncertainty markers
  const hedgeHits = HEDGES.filter((h) => explanation.toLowerCase().includes(h));
  const hedgeScore = clamp(0.35 + hedgeHits.length * 0.16);
  signals.push({
    name: 'Natural uncertainty markers',
    value: hedgeScore,
    severity: hedgeHits.length >= 2 ? 'positive' : hedgeHits.length >= 1 ? 'neutral' : 'warning',
    evidence:
      hedgeHits.length === 0
        ? 'No natural uncertainty language ("at first", "turns out", "in hindsight"). Overly confident narratives with zero self-correction read as manufactured.'
        : `Natural self-correction language present (${hedgeHits.slice(0, 3).map((h) => `"${h}"`).join(', ')}) — confident people still narrate their wrong turns.`,
  });

  // 4. Rehearsed / essay-style markers
  const rehHits = REHEARSAL_MARKERS.filter((m) => explanation.toLowerCase().includes(m));
  const rehScore = clamp(1 - rehHits.length * 0.22);
  signals.push({
    name: 'Rehearsal & boilerplate markers',
    value: rehScore,
    severity: rehHits.length === 0 ? 'positive' : rehHits.length <= 1 ? 'neutral' : 'warning',
    evidence:
      rehHits.length === 0
        ? 'No essay-style boilerplate ("in conclusion", "furthermore") — conversational deep-dives read as authentic.'
        : `Essay-style connectives detected (${rehHits.slice(0, 3).map((m) => `"${m}"`).join(', ')}) — this reads like prepared writing, not recalling real work.`,
  });

  // 5. Voice consistency between resume and deep-dive
  const resSentences = resume.split(/[.!?]+/).filter((s) => s.trim().length > 3);
  const resLens = resSentences.map((s) => s.split(/\s+/).length);
  const resMean = resLens.length ? resLens.reduce((s, x) => s + x, 0) / resLens.length : 0;
  const drift = Math.abs(meanLen - resMean) / Math.max(1, (meanLen + resMean) / 2);
  const consistScore = clamp(1 - drift * 0.8);
  signals.push({
    name: 'Voice consistency with resume',
    value: consistScore,
    severity: drift <= 0.4 ? 'positive' : drift <= 0.8 ? 'neutral' : 'warning',
    evidence:
      `Average sentence length drift between resume and deep-dive is ${Math.round(drift * 100)}%. A large stylometric gap suggests the two documents were not written by the same hand.`,
  });

  const weights = [1.1, 1.2, 0.9, 1.0, 0.8];
  const totalW = weights.reduce((s, w) => s + w, 0);
  const score = Math.round((signals.reduce((s, x, i) => s + x.value * weights[i], 0) / totalW) * 100);
  const withImpacts = signals.map((s, i) => {
    const others = signals.filter((_, j) => j !== i);
    const ow = weights.filter((_, j) => j !== i);
    const wo = ow.reduce((s, w) => s + w, 0);
    const without = (others.reduce((acc, o, k) => acc + o.value * ow[k], 0) / wo) * 100;
    return { ...s, impact: Math.round((score - without) * 100) / 100 };
  });

  return { score, signals: withImpacts };
}
