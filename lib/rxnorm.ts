// RxNorm grounding: verify each extracted medication against the NIH RxNorm
// database. Free, public, no API key. Docs: https://lhncbc.nlm.nih.gov/RxNav/APIs/
//
// Strategy per drug:
//   1. Try an exact-ish lookup (rxcui by name).
//   2. If that misses, use approximateTerm to catch minor spelling/format issues.
//   3. If both miss, the drug is "unverified" — surfaced in the UI, not hidden.
//
// Every lookup is wrapped so one failure NEVER breaks the whole response.

const RXNORM_BASE = "https://rxnav.nlm.nih.gov/REST";

// Small timeout so a slow lookup can't hang the request.
async function fetchWithTimeout(url: string, ms = 4000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export type GroundedMedication = {
  name: string;
  dose: string;
  frequency: string;
  purpose: string;
  verified: boolean;
  rxcui: string | null;
  matchedName?: string; // the official RxNorm name, if it differs from the input
};

type IncomingMedication = {
  name: string;
  dose: string;
  frequency: string;
  purpose: string;
};

// Step 1: exact-ish lookup by name.
async function lookupExact(name: string): Promise<string | null> {
  const url = `${RXNORM_BASE}/rxcui.json?name=${encodeURIComponent(name)}&search=1`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) return null;
  const data = await res.json();
  const ids: string[] | undefined = data?.idGroup?.rxnormId;
  return ids && ids.length > 0 ? ids[0] : null;
}

// Step 2: fuzzy fallback for minor spelling/format differences.
async function lookupApproximate(
  name: string
): Promise<{ rxcui: string; matchedName: string } | null> {
  const url = `${RXNORM_BASE}/approximateTerm.json?term=${encodeURIComponent(name)}&maxEntries=1`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) return null;
  const data = await res.json();
  const candidate = data?.approximateGroup?.candidate?.[0];
  if (candidate?.rxcui) {
    return { rxcui: candidate.rxcui, matchedName: candidate.name ?? name };
  }
  return null;
}

// Ground a single medication. Always resolves — never throws.
async function groundOne(med: IncomingMedication): Promise<GroundedMedication> {
  const base: GroundedMedication = { ...med, verified: false, rxcui: null };

  const cleanName = med.name?.trim();
  if (!cleanName) return base;

  try {
    const exact = await lookupExact(cleanName);
    if (exact) return { ...base, verified: true, rxcui: exact };

    const approx = await lookupApproximate(cleanName);
    if (approx) {
      return {
        ...base,
        verified: true,
        rxcui: approx.rxcui,
        matchedName:
          approx.matchedName.toLowerCase() !== cleanName.toLowerCase()
            ? approx.matchedName
            : undefined,
      };
    }
  } catch (err) {
    console.error(`[rxnorm] lookup failed for "${cleanName}":`, err);
    // fall through to unverified — a lookup error must not block the plan
  }

  return base;
}

// Ground every medication in parallel.
export async function groundMedications(
  meds: IncomingMedication[]
): Promise<GroundedMedication[]> {
  if (!meds || meds.length === 0) return [];
  return Promise.all(meds.map(groundOne));
}
