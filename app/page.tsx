"use client";

import { useState } from "react";

/* ---------- types ---------- */

type Medication = {
  name: string;
  dose: string;
  frequency: string;
  purpose: string;
  verified: boolean;
  rxcui: string | null;
  matchedName?: string;
};

type FollowUp = { with: string; when: string; reason: string };

type CarePlan = {
  source?: { kind: string; name?: string };
  diagnosis: { summary: string; original_text: string };
  medications: Medication[];
  follow_ups: FollowUp[];
  activity_restrictions: string[];
  warning_signs: string[];
  reading_level: { original_grade: number | null; simplified_grade: number | null };
};

type ApiError = { error: string };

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

/* ---------- main page ---------- */

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<CarePlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [calMenu, setCalMenu] = useState<number | null>(null);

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
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setFile(null);
    setText("");
    setPlan(null);
    setError(null);
    setDone(new Set());
    setCalMenu(null);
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

  return (
    <main className="min-h-screen bg-[#F5F7F7] text-[#16302E]">
      <div className="mx-auto max-w-xl px-6 py-10">
        <div className="flex items-center justify-between">
          <Eyebrow>Your care plan</Eyebrow>
          <button
            type="button"
            onClick={reset}
            className="rounded-lg border border-[#E2E8E7] bg-white px-3 py-1.5 text-xs font-medium text-[#16302E] hover:bg-[#EEF3F2]"
          >
            Decode another
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {showMeter && (
            <ReadingLevelMeter
              original={rl.original_grade as number}
              simplified={rl.simplified_grade as number}
            />
          )}

          {/* diagnosis */}
          <section className="rounded-2xl border border-[#E2E8E7] bg-white p-6">
            <Eyebrow>What&rsquo;s going on</Eyebrow>
            <p className="mt-2 text-[15px] leading-relaxed">{plan.diagnosis.summary}</p>
          </section>

          {/* WARNING SIGNS — loudest block, placed high for safety */}
          {plan.warning_signs.length > 0 && (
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
                {plan.warning_signs.map((w, i) => (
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
            {plan.medications.length === 0 ? (
              <p className="mt-2 text-sm text-[#5B6B6A]">
                No medicines were listed on this document.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {plan.medications.map((m, i) => (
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

          {/* follow-ups */}
          {plan.follow_ups.length > 0 && (
            <section className="rounded-2xl border border-[#E2E8E7] bg-white p-6">
              <Eyebrow>Appointments to keep</Eyebrow>
              <div className="mt-3 space-y-3">
                {plan.follow_ups.map((f, i) => (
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
          {plan.activity_restrictions.length > 0 && (
            <section className="rounded-2xl border border-[#E2E8E7] bg-white p-6">
              <Eyebrow>While you heal</Eyebrow>
              <ul className="mt-3 space-y-2">
                {plan.activity_restrictions.map((r, i) => {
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
