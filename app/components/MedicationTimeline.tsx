"use client";

import { useMemo, useState } from "react";

type Medication = {
  name: string;
  dose: string;
  frequency: string;
  purpose: string;
  verified: boolean;
  rxcui: string | null;
  matchedName?: string;
};

type ScheduledDose = {
  key: string;
  minutes: number; // minutes since midnight, for sorting
  label: string; // "8:00 AM"
  period: string; // "Morning"
  medIndex: number;
  name: string;
  dose: string;
};

type FlexibleMed = {
  name: string;
  dose: string;
  note: string; // the raw frequency, shown as-is
};

/* ---------- turn a frequency phrase into clock times ---------- */

function periodFor(hour: number): string {
  if (hour >= 5 && hour < 12) return "Morning";
  if (hour >= 12 && hour < 17) return "Afternoon";
  if (hour >= 17 && hour < 21) return "Evening";
  return "Night";
}

function fmt(hour: number, minute = 0): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const ampm = hour < 12 ? "AM" : "PM";
  const m = minute === 0 ? "" : `:${String(minute).padStart(2, "0")}`;
  return `${h12}${m} ${ampm}`;
}

// Returns scheduled hours for a frequency, or null if it should be treated as
// flexible (as-needed) or couldn't be parsed into a reliable schedule.
function hoursForFrequency(freqRaw: string): number[] | null {
  const f = freqRaw.toLowerCase();

  // As-needed always wins — never put a PRN drug on a fixed schedule.
  if (/\b(as needed|prn|if needed|when needed)\b/.test(f)) return null;

  if (/(every|q)\s*\d+\s*(h|hour)/.test(f) || /\bq\d+h\b/.test(f)) {
    const match = f.match(/(\d+)\s*(h|hour)/) || f.match(/q(\d+)h/);
    const n = match ? parseInt(match[1], 10) : 0;
    if (n > 0 && n <= 24) {
      const count = Math.max(1, Math.round(24 / n));
      const hours: number[] = [];
      for (let i = 0; i < count; i++) hours.push((8 + i * n) % 24);
      return [...new Set(hours)].sort((a, b) => a - b);
    }
  }

  if (/(four times|4 times|qid)/.test(f)) return [8, 12, 16, 20];
  if (/(three times|thrice|3 times|tid)/.test(f)) return [8, 14, 20];
  if (/(twice|two times|2 times|bid|morning\s*(&|and)\s*evening)/.test(f)) return [8, 20];
  if (/(bedtime|nightly|at night|qhs|before bed)/.test(f)) return [21];
  if (/(once|one time|1 time|daily|every day|each day|per day)/.test(f)) return [8];
  if (/\bmorning\b/.test(f)) return [8];
  if (/\b(evening|night)\b/.test(f)) return [20];

  return null; // unknown pattern → treat as flexible rather than invent a time
}

/* ---------- progress ring ---------- */

function ProgressRing({ taken, total }: { taken: number; total: number }) {
  const r = 14;
  const c = 2 * Math.PI * r;
  const pct = total === 0 ? 0 : taken / total;
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-[#EAF3F2] px-3 py-1">
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden>
        <circle cx="17" cy="17" r={r} fill="none" stroke="#CFE3E1" strokeWidth="4" />
        <circle
          cx="17"
          cy="17"
          r={r}
          fill="none"
          stroke="#0F766E"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          transform="rotate(-90 17 17)"
          style={{ transition: "stroke-dashoffset 400ms ease" }}
        />
      </svg>
      <span className="text-xs font-medium text-[#0F766E]">
        {taken} of {total} taken
      </span>
    </span>
  );
}

/* ---------- main component ---------- */

export default function MedicationTimeline({ medications }: { medications: Medication[] }) {
  const { scheduled, flexible } = useMemo(() => {
    const scheduled: ScheduledDose[] = [];
    const flexible: FlexibleMed[] = [];

    medications.forEach((m, medIndex) => {
      const hours = hoursForFrequency(m.frequency || "");
      if (hours === null) {
        flexible.push({
          name: m.name,
          dose: m.dose,
          note: m.frequency || "As needed",
        });
        return;
      }
      hours.forEach((h) => {
        scheduled.push({
          key: `${medIndex}-${h}`,
          minutes: h * 60,
          label: fmt(h),
          period: periodFor(h),
          medIndex,
          name: m.name,
          dose: m.dose,
        });
      });
    });

    scheduled.sort((a, b) => a.minutes - b.minutes);
    return { scheduled, flexible };
  }, [medications]);

  const [taken, setTaken] = useState<Set<string>>(new Set());
  // Captured once — gives the "up next" highlight a live feel without ticking.
  const [nowMinutes] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  // The next not-yet-taken dose at or after the current time.
  const upNextKey = useMemo(() => {
    const candidate = scheduled.find((d) => d.minutes >= nowMinutes && !taken.has(d.key));
    return candidate?.key ?? null;
  }, [scheduled, nowMinutes, taken]);

  function toggle(key: string) {
    setTaken((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  if (scheduled.length === 0 && flexible.length === 0) return null;

  const takenCount = scheduled.filter((d) => taken.has(d.key)).length;

  return (
    <section className="rounded-2xl border border-[#E2E8E7] bg-white p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5B6B6A]">
          Your day
        </p>
        {scheduled.length > 0 && <ProgressRing taken={takenCount} total={scheduled.length} />}
      </div>

      {scheduled.length > 0 && (
        <div className="relative mt-5">
          {/* the timeline spine */}
          <span
            className="absolute bottom-2 top-2 w-px bg-[#E2E8E7]"
            style={{ left: 7 }}
            aria-hidden
          />
          <ul className="space-y-4">
            {scheduled.map((d) => {
              const isTaken = taken.has(d.key);
              const isNext = d.key === upNextKey;
              return (
                <li key={d.key} className="relative pl-8">
                  {/* node on the spine */}
                  <span
                    className={`absolute top-3 flex h-4 w-4 items-center justify-center rounded-full border-2 transition-colors ${
                      isTaken
                        ? "border-[#0F766E] bg-[#0F766E]"
                        : isNext
                          ? "border-[#0F766E] bg-white"
                          : "border-[#C4D2D0] bg-white"
                    }`}
                    style={{ left: 0 }}
                    aria-hidden
                  >
                    {isTaken && (
                      <svg width="9" height="9" viewBox="0 0 12 12">
                        <path
                          d="M2.5 6.5l2.2 2.2 4.8-5"
                          fill="none"
                          stroke="#fff"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </span>

                  <button
                    type="button"
                    onClick={() => toggle(d.key)}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${
                      isTaken
                        ? "border-[#E2E8E7] bg-[#F7FAFA]"
                        : isNext
                          ? "border-[#0F766E] bg-[#F1F8F7] ring-1 ring-[#0F766E]/20"
                          : "border-[#E2E8E7] bg-white hover:bg-[#F7FAFA]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-baseline gap-2">
                        <span
                          className={`text-sm font-semibold tabular-nums ${
                            isTaken ? "text-[#9AA8A7]" : "text-[#16302E]"
                          }`}
                        >
                          {d.label}
                        </span>
                        <span className="text-[11px] uppercase tracking-wide text-[#9AA8A7]">
                          {d.period}
                        </span>
                        {isNext && !isTaken && (
                          <span className="rounded-full bg-[#0F766E] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                            Up next
                          </span>
                        )}
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          isTaken ? "text-[#15803D]" : "text-[#0F766E]"
                        }`}
                      >
                        {isTaken ? "Taken ✓" : "Mark taken"}
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-[15px] ${
                        isTaken ? "text-[#9AA8A7] line-through" : "text-[#16302E]"
                      }`}
                    >
                      <span className="font-medium">{d.name}</span>
                      {d.dose ? ` · ${d.dose}` : ""}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {flexible.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-medium text-[#5B6B6A]">Take as needed</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {flexible.map((m, i) => (
              <div
                key={i}
                className="rounded-xl border border-[#F0DFC4] bg-[#FDF8F0] px-3 py-2"
              >
                <p className="text-sm font-medium text-[#8A5A12]">
                  {m.name}
                  {m.dose ? ` · ${m.dose}` : ""}
                </p>
                <p className="text-xs text-[#B45309]">{m.note}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="mt-4 text-[11px] leading-relaxed text-[#9AA8A7]">
        Dose times are suggestions based on how often each medicine is taken. Follow your
        provider&rsquo;s exact instructions.
      </p>
    </section>
  );
}
