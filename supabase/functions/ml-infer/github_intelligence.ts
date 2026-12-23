/*
SkillProof AI — GitHub code intelligence.

Fetches the user's public GitHub events + repos via the REST API and
scores activity authenticity: sustained cadence vs. burst-commit theatre,
repo depth vs. template forks, and timing regularity. Falls back to a
neutral "no data" posture when the username is missing or the API is
unreachable, so the ensemble degrades gracefully instead of failing.
*/

import { clamp } from './resume_forensics.ts';

export interface GithubOutput {
  score: number;
  has_data: boolean;
  signals: {
    name: string;
    value: number;
    evidence: string;
    severity: 'positive' | 'neutral' | 'warning' | 'critical';
    impact: number;
  }[];
}

interface GithubEvent {
  type: string;
  created_at: string;
  repo?: { name?: string };
  payload?: { commits?: unknown[]; size?: number };
}

interface GithubRepo {
  name: string;
  fork: boolean;
  stargazers_count: number;
  description: string | null;
  language: string | null;
  created_at: string;
  pushed_at: string;
}

const GH_HEADERS: Record<string, string> = {
  'User-Agent': 'SkillProof-AI',
  Accept: 'application/vnd.github+json',
};

async function ghFetch<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: GH_HEADERS });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function analyzeGithub(username: string | null, resumeText: string): Promise<GithubOutput> {
  if (!username) {
    return {
      score: 50,
      has_data: false,
      signals: [
        {
          name: 'No GitHub profile provided',
          value: 0.5,
          severity: 'neutral',
          impact: 0,
          evidence: 'No GitHub username was submitted, so code-intelligence scoring is neutral and the ensemble leans on the other three engines.',
        },
      ],
    };
  }

  const events = (await ghFetch<GithubEvent[]>(`https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=100`)) ?? [];
  const repos = (await ghFetch<GithubRepo[]>(`https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=pushed`)) ?? [];

  if (events.length === 0 && repos.length === 0) {
    return {
      score: 45,
      has_data: false,
      signals: [
        {
          name: 'GitHub profile not found or no public activity',
          value: 0.45,
          severity: 'warning',
          impact: -5,
          evidence: `No public GitHub data was reachable for "${username}". Either the handle is wrong, the profile is private, or there is no activity — claimed engineering skills currently have zero public corroboration.`,
        },
      ],
    };
  }

  const signals: GithubOutput['signals'] = [];

  // 1. Commit cadence spread — real contributors spread activity over weeks
  const pushDays = new Set(
    events.filter((e) => e.type === 'PushEvent').map((e) => e.created_at.slice(0, 10))
  );
  const totalPushes = events.filter((e) => e.type === 'PushEvent').length;
  const cadenceScore = clamp(0.2 + pushDays.size * 0.06);
  signals.push({
    name: 'Commit cadence sustainability',
    value: cadenceScore,
    severity: pushDays.size >= 10 ? 'positive' : pushDays.size >= 4 ? 'neutral' : 'warning',
    evidence:
      pushDays.size === 0
        ? 'No push events in recent public activity — claimed hands-on coding has no recent evidence.'
        : `Push activity spread across ${pushDays.size} distinct day${pushDays.size > 1 ? 's' : ''} (${totalPushes} pushes). Sustained cadence indicates real ongoing work; single-day bursts indicate repository theatre.`,
  });

  // 2. Push size realism — real commits vary in size
  const sizes = events
    .filter((e) => e.type === 'PushEvent')
    .map((e) => e.payload?.size ?? (e.payload?.commits?.length ?? 0));
  const avgSize = sizes.length ? sizes.reduce((s, x) => s + x, 0) / sizes.length : 0;
  const sizeVar = sizes.length
    ? Math.sqrt(sizes.reduce((s, x) => s + (x - avgSize) ** 2, 0) / sizes.length)
    : 0;
  const sizeScore = clamp(0.25 + avgSize * 0.15 + sizeVar * 0.05);
  signals.push({
    name: 'Commit size realism',
    value: sizeScore,
    severity: avgSize > 0 && sizeVar > 0 ? 'positive' : avgSize > 0 ? 'neutral' : 'warning',
    evidence:
      sizes.length === 0
        ? 'No push events to evaluate commit sizes.'
        : `Average ${Math.round(avgSize * 10) / 10} commits per push with variance ${Math.round(sizeVar * 10) / 10}. Human work is irregular; automated repo inflation produces uniform pushes.`,
  });

  // 3. Repo depth — original repos vs forks, with descriptions and languages
  const originals = repos.filter((r) => !r.fork);
  const described = originals.filter((r) => (r.description ?? '').trim().length > 10);
  const withLang = originals.filter((r) => !!r.language);
  const depthScore = clamp(0.15 + originals.length * 0.05 + described.length * 0.05 + withLang.length * 0.03);
  signals.push({
    name: 'Original repository depth',
    value: depthScore,
    severity: originals.length >= 5 && described.length >= 2 ? 'positive' : originals.length >= 2 ? 'neutral' : 'warning',
    evidence: `${originals.length} original repositor${originals.length === 1 ? 'y' : 'ies'} (${described.length} with real descriptions, ${withLang.length} with a detected language), out of ${repos.length} total. Fork-heavy profiles with no originals correlate with inflated skill claims.`,
  });

  // 4. Cross-check: languages on GitHub vs technologies claimed in resume
  const ghLangs = new Set(repos.map((r) => (r.language ?? '').toLowerCase()).filter(Boolean));
  const claimed = new Set(
    (resumeText.toLowerCase().match(/\b(typescript|javascript|python|go|rust|java|kotlin|swift|c\+\+|c#|ruby|php|elixir|scala|r)\b/g) ?? [])
  );
  const claimedArr = [...claimed];
  const matched = claimedArr.filter((c) => ghLangs.has(c === 'c++' ? 'c++' : c));
  const langScore = claimedArr.length === 0 ? 0.5 : clamp(0.3 + (matched.length / claimedArr.length) * 0.7);
  signals.push({
    name: 'Claimed languages corroborated',
    value: langScore,
    severity: claimedArr.length === 0 ? 'neutral' : matched.length >= 2 ? 'positive' : matched.length >= 1 ? 'neutral' : 'warning',
    evidence:
      claimedArr.length === 0
        ? 'No programming languages explicitly claimed in the resume to cross-check against GitHub.'
        : `${matched.length} of ${claimedArr.length} language claims (${matched.join(', ') || 'none'}) appear in the user's public repositories' detected languages.`,
  });

  // 5. Repo age & push recency — sustained projects vs hit-and-run
  const now = Date.now();
  const pushedRecently = repos.filter((r) => now - new Date(r.pushed_at).getTime() < 90 * 24 * 3600 * 1000).length;
  const oldRepos = repos.filter((r) => now - new Date(r.created_at).getTime() > 180 * 24 * 3600 * 1000).length;
  const sustainScore = clamp(0.2 + pushedRecently * 0.08 + oldRepos * 0.04);
  signals.push({
    name: 'Project sustainability',
    value: sustainScore,
    severity: pushedRecently >= 3 && oldRepos >= 2 ? 'positive' : pushedRecently >= 1 ? 'neutral' : 'warning',
    evidence: `${pushedRecently} repos pushed in the last 90 days; ${oldRepos} repos older than 6 months. Long-lived projects with recent pushes evidence maintained skills, not crash courses.`,
  });

  const weights = [1.3, 0.9, 1.1, 1.2, 0.8];
  const totalW = weights.reduce((s, w) => s + w, 0);
  const score = Math.round(
    (signals.reduce((s, x, i) => s + x.value * weights[i], 0) / totalW) * 100
  );
  const withImpacts = signals.map((s, i) => {
    const others = signals.filter((_, j) => j !== i);
    const wo = weights.filter((_, j) => j !== i).reduce((s, w) => s + w, 0);
    const without = (others.reduce((acc, o, k) => acc + o.value * weights.filter((_, j) => j !== i)[k], 0) / wo) * 100;
    return { ...s, impact: Math.round((score - without) * 100) / 100 };
  });

  return { score, has_data: true, signals: withImpacts };
}
