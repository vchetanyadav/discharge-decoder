"use client";

import { useState } from "react";
import MedicationTimeline from "../components/MedicationTimeline";
import type { CarePlan, FollowUp } from "@/types/care-plan";

/* ---------- types ---------- */

type SafetyFlag = {
  field: string;
  english: string;
  backTranslated: string;
  note: string;
};

type TranslationResponse = {
  plan: CarePlan;
  safetyFlags: SafetyFlag[];
  language: string;
};

type ApiError = { error: string };

type TravelerCard = {
  language: string;
  labels: {
    title: string;
    condition: string;
    medications: string;
    allergies: string;
    emergency: string;
    disclaimer: string;
  };
  conditionLine: string;
  medications: Array<{ genericName: string; dose: string; frequency: string }>;
  emergencyPhrases: string[];
  allergiesNote: string;
};

// Languages offered for the full plan translation (kept shorter — each is a
// heavier operation with a safety round-trip).
const LANGUAGES = ["English", "Spanish", "Hindi"] as const;

// Destination languages for the compact Traveler Card (can be broad — it's a
// small, fast localization). Grouped for a usable dropdown.
const TRAVEL_LANGUAGES = [
  "Spanish",
  "French",
  "German",
  "Italian",
  "Portuguese",
  "Mandarin Chinese",
  "Japanese",
  "Korean",
  "Hindi",
  "Arabic",
  "Russian",
  "Turkish",
  "Thai",
  "Vietnamese",
  "Indonesian",
  "Dutch",
  "Greek",
  "Polish",
];

/* ---------- calendar (.ics) export ---------- */

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function toICSDate(d: Date) {
  return (
    d.getUTCFullYear() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    "T" +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    "00Z"
  );
}

function downloadFollowUpICS(f: FollowUp) {
  const parsed = new Date(f.when);
  const hasValidDate = !isNaN(parsed.getTime());
  // If we can't parse the date text, still make a usable reminder for today,
  // with the original wording in the notes so nothing is lost.
  const start = hasValidDate ? parsed : new Date();
  const end = new Date(start.getTime() + 30 * 60 * 1000);

  const title = `Follow-up: ${f.with}`;
  const description = [f.reason, hasValidDate ? "" : `When: ${f.when}`]
    .filter(Boolean)
    .join(" — ");

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Discharge Decoder//EN",
    "BEGIN:VEVENT",
    `UID:${Date.now()}@discharge-decoder`,
    `DTSTAMP:${toICSDate(new Date())}`,
    `DTSTART:${toICSDate(start)}`,
    `DTEND:${toICSDate(end)}`,
    `SUMMARY:${title}`,
    `DESCRIPTION:${description}`,
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    "DESCRIPTION:Reminder",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "follow-up.ics";
  a.click();
  URL.revokeObjectURL(url);
}

// Google Calendar "template" link — opens in the browser, no file needed.
// This is the reliable path on Windows, where .ics files often have no
// associated app.
function googleCalUrl(f: FollowUp): string {
  const parsed = new Date(f.when);
  const valid = !isNaN(parsed.getTime());
  const start = valid ? parsed : new Date();
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  const details = [f.reason, valid ? "" : `When: ${f.when}`].filter(Boolean).join(" — ");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `Follow-up: ${f.with}`,
    dates: `${toICSDate(start)}/${toICSDate(end)}`,
    details,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/* ---------- demo HAP ID (client-side only, not stored anywhere) ---------- */

function generateHapId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let id = "";
  for (let i = 0; i < 8; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return `HAP-${id.slice(0, 4)}-${id.slice(4)}`;
}

/* ---------- small UI atoms ---------- */

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5B6B6A]">
      {children}
    </p>
  );
}

/* ---------- reading-level meter (the signature element) ---------- */

function ReadingLevelMeter({ original, simplified }: { original: number; simplified: number }) {
  const max = 14; // cap the scale at grade 14 (college)
  const pos = (g: number) => `${Math.min(Math.max(g / max, 0), 1) * 100}%`;
  const dropped = simplified < original;

  return (
    <section className="rounded-2xl bg-[#0F766E] p-6 text-white sm:p-8">
      <Eyebrow>
        <span className="text-[#9FD8D2]">Plain-language rewrite</span>
      </Eyebrow>
      <div className="mt-3 flex items-end gap-3">
        <span className="text-4xl font-semibold tabular-nums leading-none sm:text-5xl">
          {original.toFixed(1)}
        </span>
        <span className="pb-1 text-2xl text-[#9FD8D2]" aria-hidden>
          →
        </span>
        <span className="text-4xl font-semibold tabular-nums leading-none text-white sm:text-5xl">
          {simplified.toFixed(1)}
        </span>
        <span className="pb-1.5 text-sm text-[#C7E7E3]">reading grade</span>
      </div>
      <p className="mt-2 text-sm text-[#DCF0EE]">
        {dropped
          ? `We rewrote your instructions to be easier to read — from a grade ${original.toFixed(
              1
            )} level down to grade ${simplified.toFixed(1)}.`
          : `Your instructions are at a grade ${simplified.toFixed(1)} reading level.`}
      </p>

      {/* scale */}
      <div className="relative mt-6 h-2 rounded-full bg-white/25">
        <div
          className="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded bg-white/50"
          style={{ left: pos(original) }}
          aria-hidden
        />
        <div
          className="absolute -top-1.5 h-5 w-1.5 -translate-x-1/2 rounded bg-white"
          style={{ left: pos(simplified) }}
          aria-hidden
        />
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] uppercase tracking-wider text-[#9FD8D2]">
        <span>Easy</span>
        <span>Hard</span>
      </div>
    </section>
  );
}

/* ---------- read aloud (browser speech synthesis) ---------- */

const TTS_LANG: Record<string, string> = {
  English: "en-US",
  Spanish: "es-ES",
  Hindi: "hi-IN",
};

function ReadAloud({ text, language }: { text: string; language: string }) {
  const [speaking, setSpeaking] = useState(false);

  // Hide entirely if the browser has no speech synthesis.
  const supported =
    typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined";
  if (!supported) return null;

  function toggle() {
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = TTS_LANG[language] ?? "en-US";
    u.rate = 0.95;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    setSpeaking(true);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D2DEDC] bg-white px-3 py-1.5 text-xs font-medium text-[#16302E] hover:bg-[#EEF3F2]"
    >
      {speaking ? (
        <>
          <span className="h-2 w-2 rounded-sm bg-[#B91C1C]" aria-hidden /> Stop
        </>
      ) : (
        <>
          <span aria-hidden>▸</span> Read aloud
        </>
      )}
    </button>
  );
}

/* ---------- main page ---------- */

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<CarePlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [calMenu, setCalMenu] = useState<number | null>(null);
  const [lang, setLang] = useState<string>("English");
  const [translating, setTranslating] = useState(false);
  const [translated, setTranslated] = useState<TranslationResponse | null>(null);
  const [travelLang, setTravelLang] = useState<string>("Mandarin Chinese");
  const [travelLoading, setTravelLoading] = useState(false);
  const [card, setCard] = useState<TravelerCard | null>(null);
  const [originalPlan, setOriginalPlan] = useState<CarePlan | null>(null);
  const [level, setLevel] = useState<"simplest" | "balanced" | "detailed">("balanced");
  const [leveling, setLeveling] = useState(false);
  const [hapId, setHapId] = useState<string | null>(null);

  const canSubmit = (file !== null || text.trim().length > 0) && !loading;

  async function handleAnalyze() {
    setLoading(true);
    setError(null);
    setPlan(null);
    setDone(new Set());
    try {
      const formData = new FormData();
      if (file) formData.append("file", file);
      if (text.trim()) formData.append("text", text);
      const res = await fetch("/api/analyze", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) {
        setError((data as ApiError).error ?? "That did not work. Try again.");
        return;
      }
      setPlan(data as CarePlan);
      // Keep the pre-simplified grounded plan so we can re-write at other levels.
      if (data.originalPlan) setOriginalPlan(data.originalPlan as CarePlan);
      setHapId(generateHapId());
      setLevel("balanced");
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function changeLevel(next: "simplest" | "balanced" | "detailed") {
    if (next === level || !originalPlan) return;
    setError(null);
    setLevel(next);
    setLeveling(true);
    // Reading level applies to the English plan; drop any active translation.
    setTranslated(null);
    setLang("English");
    try {
      const res = await fetch("/api/resimplify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: originalPlan, level: next }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError((data as ApiError).error ?? "Could not adjust the reading level.");
        return;
      }
      setPlan(data as CarePlan);
    } catch {
      setError("Could not adjust the reading level right now.");
    } finally {
      setLeveling(false);
    }
  }

  function reset() {
    setFile(null);
    setText("");
    setPlan(null);
    setError(null);
    setDone(new Set());
    setCalMenu(null);
    setLang("English");
    setTranslated(null);
    setCard(null);
    setOriginalPlan(null);
    setLevel("balanced");
    setHapId(null);
  }

  async function generateTravelerCard() {
    setError(null);
    setTravelLoading(true);
    setCard(null);
    try {
      const res = await fetch("/api/traveler-card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, language: travelLang }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError((data as ApiError).error ?? "Could not build the card. Try again.");
        return;
      }
      setCard(data as TravelerCard);
    } catch {
      setError("Could not build the card right now. Check your connection.");
    } finally {
      setTravelLoading(false);
    }
  }

  async function selectLanguage(target: string) {
    setError(null);
    if (target === "English") {
      setLang("English");
      return;
    }
    // Reuse an existing translation if we already have it for this language.
    if (translated?.language === target) {
      setLang(target);
      return;
    }
    setLang(target);
    setTranslating(true);
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, language: target }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError((data as ApiError).error ?? "Could not translate. Try again.");
        setLang("English");
        return;
      }
      setTranslated(data as TranslationResponse);
    } catch {
      setError("Could not translate right now. Check your connection.");
      setLang("English");
    } finally {
      setTranslating(false);
    }
  }

  function toggleDone(i: number) {
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(i)) {
        next.delete(i);
      } else {
        next.add(i);
      }
      return next;
    });
  }

  /* ----- input screen ----- */
  if (!plan) {
    return (
      <main className="min-h-screen bg-[#F5F7F7] text-[#16302E]">
        <div className="mx-auto max-w-xl px-6 py-14">
          <Eyebrow>Discharge Decoder</Eyebrow>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">
            Turn hospital papers into a plan you can follow.
          </h1>
          <p className="mt-2 text-sm text-[#5B6B6A]">
            Add your discharge summary and get a calm, plain-language care plan. Nothing is stored.
          </p>

          <div className="mt-8 rounded-2xl border border-[#E2E8E7] bg-white p-6">
            <label htmlFor="file" className="block text-sm font-medium">
              Upload your discharge summary
            </label>
            <p className="mt-1 text-xs text-[#5B6B6A]">A photo or PDF works.</p>
            <input
              id="file"
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="mt-2 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#E6F1F0] file:px-3 file:py-2 file:text-sm file:font-medium file:text-[#0F766E]"
            />

            <div className="my-5 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-wider text-[#9AA8A7]">
              <span className="h-px flex-1 bg-[#E2E8E7]" />
              or
              <span className="h-px flex-1 bg-[#E2E8E7]" />
            </div>

            <label htmlFor="text" className="block text-sm font-medium">
              Paste the text instead
            </label>
            <textarea
              id="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={5}
              placeholder="Paste your discharge instructions here."
              className="mt-2 block w-full rounded-lg border border-[#E2E8E7] p-3 text-sm outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/20"
            />

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={!canSubmit}
              className="mt-5 w-full rounded-lg bg-[#0F766E] px-4 py-3 text-sm font-medium text-white transition hover:bg-[#0B5F58] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/40 disabled:opacity-40"
            >
              {loading ? "Reading your document…" : "Create my care plan"}
            </button>

            {error && (
              <p className="mt-4 rounded-lg border border-[#F1C4C4] bg-[#FCECEC] p-3 text-sm text-[#B91C1C]">
                {error}
              </p>
            )}
          </div>

          <p className="mt-6 text-xs text-[#5B6B6A]">
            This is not medical advice. Always confirm with your healthcare provider.
          </p>
        </div>
      </main>
    );
  }

  /* ----- care plan screen ----- */
  const rl = plan.reading_level;
  const showMeter = rl.original_grade != null && rl.simplified_grade != null;

  // Which plan to render: the translation if a non-English language is active,
  // otherwise the original English plan.
  const view = lang !== "English" && translated ? translated.plan : plan;
  const safetyFlags = lang !== "English" && translated ? translated.safetyFlags : [];

  // Plain narration text for read-aloud, built from the visible plan.
  const readText = [
    view.diagnosis.summary,
    view.medications.length
      ? "Your medicines. " +
        view.medications
          .map((m) => `${m.name}, ${m.dose}, ${m.frequency}. ${m.purpose}`)
          .join(" ")
      : "",
    view.warning_signs.length ? "Get help right away if: " + view.warning_signs.join(" ") : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <main className="min-h-screen bg-[#F5F7F7] text-[#16302E]">
      <div className="mx-auto max-w-xl px-6 py-10">
        <div className="flex items-center justify-between print:hidden">
          <Eyebrow>Your care plan</Eyebrow>
          <div className="flex items-center gap-2">
            <ReadAloud text={readText} language={lang} />
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0B5F58]"
            >
              <span aria-hidden>⬇</span> Download PDF
            </button>
            <button
              type="button"
              onClick={reset}
              className="rounded-lg border border-[#E2E8E7] bg-white px-3 py-1.5 text-xs font-medium text-[#16302E] hover:bg-[#EEF3F2]"
            >
              Decode another
            </button>
          </div>
        </div>

        {hapId && (
          <p className="mt-2 text-xs font-medium text-[#5B6B6A]">
            HAP ID: <span className="font-mono text-[#16302E]">{hapId}</span>
            <span className="ml-1 text-[#9AA8A7] print:hidden">(demo ID, not stored)</span>
          </p>
        )}

        {/* reading level */}
        <div className="mt-4 flex flex-wrap items-center gap-2 print:hidden">
          <span className="text-xs font-medium text-[#5B6B6A]">Detail level:</span>
          {(["simplest", "balanced", "detailed"] as const).map((lv) => {
            const labels = { simplest: "Simplest", balanced: "Balanced", detailed: "More detail" };
            const active = level === lv;
            return (
              <button
                key={lv}
                type="button"
                disabled={leveling || !originalPlan}
                onClick={() => changeLevel(lv)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition disabled:opacity-50 ${
                  active
                    ? "bg-[#16302E] text-white"
                    : "border border-[#D2DEDC] bg-white text-[#16302E] hover:bg-[#EEF3F2]"
                }`}
              >
                {labels[lv]}
              </button>
            );
          })}
          {leveling && <span className="text-xs text-[#5B6B6A]">Rewriting…</span>}
        </div>

        {/* language selector */}
        <div className="mt-3 flex flex-wrap items-center gap-2 print:hidden">
          <span className="text-xs font-medium text-[#5B6B6A]">Read in:</span>
          {LANGUAGES.map((l) => {
            const active = lang === l;
            return (
              <button
                key={l}
                type="button"
                disabled={translating}
                onClick={() => selectLanguage(l)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition disabled:opacity-50 ${
                  active
                    ? "bg-[#0F766E] text-white"
                    : "border border-[#D2DEDC] bg-white text-[#16302E] hover:bg-[#EEF3F2]"
                }`}
              >
                {l}
              </button>
            );
          })}
          {translating && (
            <span className="text-xs text-[#5B6B6A]">Translating…</span>
          )}
        </div>

        {error && (
          <p className="mt-3 rounded-lg border border-[#F1C4C4] bg-[#FCECEC] p-3 text-sm text-[#B91C1C]">
            {error}
          </p>
        )}

        <div className="mt-5 space-y-5">
          {/* back-translation safety check result */}
          {lang !== "English" && translated && (
            <section
              className={`rounded-xl border p-4 ${
                safetyFlags.length > 0
                  ? "border-[#F0DFC4] bg-[#FDF8F0]"
                  : "border-[#CDE7D6] bg-[#EEF7F1]"
              }`}
            >
              {safetyFlags.length > 0 ? (
                <>
                  <p className="text-sm font-semibold text-[#8A5A12]">
                    Translation safety check: {safetyFlags.length} item
                    {safetyFlags.length > 1 ? "s" : ""} to double-check
                  </p>
                  <p className="mt-1 text-xs text-[#5B6B6A]">
                    We translated this back to English and compared it. These may have shifted in
                    meaning — confirm with your provider:
                  </p>
                  <ul className="mt-2 space-y-2">
                    {safetyFlags.map((flag, i) => (
                      <li key={i} className="rounded-lg bg-white/70 p-2 text-xs">
                        <span className="font-medium text-[#8A5A12]">{flag.field}: </span>
                        <span className="text-[#5B6B6A]">{flag.note}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="text-sm font-medium text-[#15803D]">
                  ✓ Translation safety check passed — no change in medical meaning found.
                </p>
              )}
            </section>
          )}

          {showMeter && (
            <ReadingLevelMeter
              original={rl.original_grade as number}
              simplified={rl.simplified_grade as number}
            />
          )}

          {/* Traveler Emergency Card */}
          <section className="rounded-2xl border border-[#CBD9E6] bg-[#F4F8FC] p-6 print:hidden">
            <Eyebrow>Traveling abroad?</Eyebrow>
            <p className="mt-2 text-sm text-[#5B6B6A]">
              Make a card to show a pharmacist or doctor in another country — your condition and
              medicines (with generic names) in the local language.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                value={travelLang}
                onChange={(e) => setTravelLang(e.target.value)}
                className="rounded-lg border border-[#CBD9E6] bg-white px-3 py-2 text-sm outline-none focus:border-[#2563A6]"
              >
                {TRAVEL_LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={travelLoading}
                onClick={generateTravelerCard}
                className="rounded-lg bg-[#2563A6] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E4E85] disabled:opacity-50"
              >
                {travelLoading ? "Building card…" : "Make travel card"}
              </button>
            </div>

            {card && (
              <div className="mt-4 rounded-xl border-2 border-[#2563A6] bg-white p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-[#1E4E85]">{card.labels.title}</h3>
                  <span className="text-xs font-medium text-[#5B6B6A]">{card.language}</span>
                </div>

                <div className="mt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5B6B6A]">
                    {card.labels.condition}
                  </p>
                  <p className="mt-0.5 text-[15px]">{card.conditionLine}</p>
                </div>

                {card.medications.length > 0 && (
                  <div className="mt-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5B6B6A]">
                      {card.labels.medications}
                    </p>
                    <ul className="mt-1 space-y-1">
                      {card.medications.map((m, i) => (
                        <li key={i} className="text-[15px]">
                          <span className="font-medium">{m.genericName}</span>
                          {m.dose ? ` — ${m.dose}` : ""}
                          {m.frequency ? ` · ${m.frequency}` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="mt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5B6B6A]">
                    {card.labels.allergies}
                  </p>
                  <p className="mt-0.5 text-[15px]">{card.allergiesNote}</p>
                </div>

                {card.emergencyPhrases.length > 0 && (
                  <div className="mt-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5B6B6A]">
                      {card.labels.emergency}
                    </p>
                    <ul className="mt-1 space-y-1">
                      {card.emergencyPhrases.map((p, i) => (
                        <li key={i} className="text-[15px]">
                          {p}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <p className="mt-4 border-t border-[#E2E8E7] pt-3 text-xs text-[#9AA8A7]">
                  {card.labels.disclaimer}
                </p>
              </div>
            )}
          </section>

          {/* diagnosis */}
          <section className="rounded-2xl border border-[#E2E8E7] bg-white p-6">
            <Eyebrow>What&rsquo;s going on</Eyebrow>
            <p className="mt-2 text-[15px] leading-relaxed">{view.diagnosis.summary}</p>
          </section>

          {/* WARNING SIGNS — loudest block, placed high for safety */}
          {view.warning_signs.length > 0 && (
            <section className="rounded-2xl border-2 border-[#F0B4B4] bg-[#FDF0F0] p-6">
              <div className="flex items-center gap-2">
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-[#B91C1C] text-sm font-bold text-white"
                  aria-hidden
                >
                  !
                </span>
                <h2 className="text-base font-semibold text-[#B91C1C]">
                  Get help right away if&hellip;
                </h2>
              </div>
              <ul className="mt-3 space-y-2">
                {view.warning_signs.map((w, i) => (
                  <li key={i} className="flex gap-2 text-[15px] leading-relaxed text-[#7F1D1D]">
                    <span aria-hidden className="mt-1 text-[#B91C1C]">
                      &#9656;
                    </span>
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* medications */}
          <section className="rounded-2xl border border-[#E2E8E7] bg-white p-6">
            <Eyebrow>Your medicines</Eyebrow>
            {view.medications.length === 0 ? (
              <p className="mt-2 text-sm text-[#5B6B6A]">
                No medicines were listed on this document.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {view.medications.map((m, i) => (
                  <div key={i} className="rounded-xl border border-[#E2E8E7] p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-semibold">{m.name}</span>
                      {m.verified ? (
                        <span className="rounded-full bg-[#E7F3EC] px-2 py-0.5 text-[11px] font-medium text-[#15803D]">
                          &#10003; Verified drug
                        </span>
                      ) : (
                        <span className="rounded-full bg-[#FBF1E4] px-2 py-0.5 text-[11px] font-medium text-[#B45309]">
                          Unverified — ask your pharmacist
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-[#16302E]">
                      <span className="font-medium">{m.dose}</span>
                      {m.dose && m.frequency ? " · " : ""}
                      {m.frequency}
                    </p>
                    {m.purpose && (
                      <p className="mt-1.5 text-sm leading-relaxed text-[#5B6B6A]">{m.purpose}</p>
                    )}
                    {m.matchedName && (
                      <p className="mt-1 text-xs text-[#9AA8A7]">Matched to: {m.matchedName}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* interactive medication timeline */}
          <MedicationTimeline medications={view.medications} />

          {/* follow-ups */}
          {view.follow_ups.length > 0 && (
            <section className="rounded-2xl border border-[#E2E8E7] bg-white p-6">
              <Eyebrow>Appointments to keep</Eyebrow>
              <div className="mt-3 space-y-3">
                {view.follow_ups.map((f, i) => (
                  <div key={i} className="rounded-xl border border-[#F0DFC4] bg-[#FDF8F0] p-4">
                    <p className="text-[15px] font-semibold text-[#8A5A12]">{f.with}</p>
                    <p className="mt-0.5 text-sm font-medium text-[#B45309]">{f.when}</p>
                    {f.reason && (
                      <p className="mt-1.5 text-sm leading-relaxed text-[#5B6B6A]">{f.reason}</p>
                    )}
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => setCalMenu(calMenu === i ? null : i)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#B45309] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#96450A]"
                      >
                        + Add to calendar
                      </button>

                      {calMenu === i && (
                        <div className="mt-2 max-w-xs rounded-lg border border-[#E2E8E7] bg-white p-1.5 shadow-sm">
                          <a
                            href={googleCalUrl(f)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setCalMenu(null)}
                            className="block rounded-md px-3 py-2 hover:bg-[#F1F6F5]"
                          >
                            <span className="text-sm font-medium">Google Calendar</span>
                            <span className="block text-xs text-[#5B6B6A]">
                              Opens in your browser. Best on Windows.
                            </span>
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              downloadFollowUpICS(f);
                              setCalMenu(null);
                            }}
                            className="mt-0.5 block w-full rounded-md px-3 py-2 text-left hover:bg-[#F1F6F5]"
                          >
                            <span className="text-sm font-medium">Apple Calendar or Outlook</span>
                            <span className="block text-xs text-[#5B6B6A]">
                              Downloads a calendar file (.ics).
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* activity restrictions — check off */}
          {view.activity_restrictions.length > 0 && (
            <section className="rounded-2xl border border-[#E2E8E7] bg-white p-6">
              <Eyebrow>While you heal</Eyebrow>
              <ul className="mt-3 space-y-2">
                {view.activity_restrictions.map((r, i) => {
                  const checked = done.has(i);
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => toggleDone(i)}
                        className="flex w-full items-start gap-3 rounded-lg p-2 text-left hover:bg-[#F1F6F5]"
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-md border text-xs ${
                            checked
                              ? "border-[#0F766E] bg-[#0F766E] text-white"
                              : "border-[#C4D2D0] bg-white text-transparent"
                          }`}
                          aria-hidden
                        >
                          &#10003;
                        </span>
                        <span
                          className={`text-[15px] leading-relaxed ${
                            checked ? "text-[#9AA8A7] line-through" : "text-[#16302E]"
                          }`}
                        >
                          {r}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <p className="px-1 pb-4 text-xs leading-relaxed text-[#5B6B6A]">
            This is not medical advice. Always confirm with your healthcare provider. If it feels
            like an emergency, call your local emergency number.
          </p>
        </div>
      </div>
    </main>
  );
}
