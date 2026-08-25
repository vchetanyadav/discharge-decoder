"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

/* ---------- shared atoms ---------- */

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5B6B6A]">{children}</p>
  );
}

/* ---------- scroll-triggered reveal (respects prefers-reduced-motion) ---------- */

function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Reduced-motion users get the CSS override below instead of this observer.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: visible ? `${delay}ms` : "0ms" }}
      className={`transition-all duration-700 ease-out motion-reduce:transition-none motion-reduce:opacity-100 motion-reduce:translate-y-0 ${
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6"
      } ${className}`}
    >
      {children}
    </div>
  );
}

/* ---------- ambient page background: a slow, quiet particle drift ---------- */
/* Plain canvas + rAF, no dependencies, fixed to the viewport so it sits behind
   the whole page as you scroll. Respects prefers-reduced-motion by drawing a
   single static frame instead of animating. */

// Same green already used for "verified" states elsewhere in the app.
const PARTICLE_GREEN: [number, number, number] = [21, 128, 61];

function PageParticles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    let width = 0;
    let height = 0;
    let particles: Array<{
      x: number;
      y: number;
      r: number;
      vx: number;
      vy: number;
      alpha: number;
    }> = [];

    function resize(rectWidth: number, rectHeight: number) {
      if (rectWidth <= 0 || rectHeight <= 0) return;
      width = rectWidth;
      height = rectHeight;
      canvas!.width = Math.round(width * dpr);
      canvas!.height = Math.round(height * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.round(Math.min(160, Math.max(50, (width * height) / 9000)));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.4 + Math.random() * 2.4,
        vx: (Math.random() - 0.5) * 0.1,
        vy: -0.04 - Math.random() * 0.1,
        alpha: 0.32 + Math.random() * 0.45,
      }));
    }

    function draw() {
      ctx!.clearRect(0, 0, width, height);
      for (const p of particles) {
        ctx!.beginPath();
        ctx!.fillStyle = `rgba(${PARTICLE_GREEN[0]},${PARTICLE_GREEN[1]},${PARTICLE_GREEN[2]},${p.alpha})`;
        ctx!.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx!.fill();
      }
    }

    // ResizeObserver re-fires whenever the canvas's actual rendered box
    // changes for any reason (window resize, or dev-mode CSS attaching a
    // beat after mount) — a plain "resize" listener only covers the former.
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      resize(w, h);
      draw();
    });
    observer.observe(canvas);

    if (reduced) {
      return () => observer.disconnect();
    }

    let frameId = 0;
    function step() {
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -4) {
          p.y = height + 4;
          p.x = Math.random() * width;
        }
        if (p.x < -4) p.x = width + 4;
        if (p.x > width + 4) p.x = -4;
      }
      draw();
      frameId = requestAnimationFrame(step);
    }
    frameId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 h-full w-full"
    />
  );
}

/* ---------- icons (inline SVG, single stroke family) ---------- */

type IconProps = { className?: string };

function IconDocumentCheck({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path
        d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V5A1.5 1.5 0 0 1 7 3.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M14 3.5V7a1 1 0 0 0 1 1h3.5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9 12h6M9 15h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="m8.7 17.6 1.2 1.2 2.4-2.6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconCapsuleCheck({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <rect
        x="3.5"
        y="9.5"
        width="17"
        height="7"
        rx="3.5"
        transform="rotate(-32 12 13)"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path d="m9.2 15.6 5.2-6.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="18.5" cy="6.5" r="4" fill="currentColor" className="opacity-[0.12]" />
      <path
        d="m16.7 6.6 1.2 1.2 2.1-2.4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconWarningTriangle({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path
        d="M12 3.75 21 19.25H3L12 3.75Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M12 9.75v4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="16.4" r="1" fill="currentColor" />
    </svg>
  );
}

function IconGlobeCheck({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <circle cx="11" cy="12" r="8" stroke="currentColor" strokeWidth="1.6" />
      <path d="M3 12h16M11 4c2.5 2.3 2.5 13.7 0 16M11 4c-2.5 2.3-2.5 13.7 0 16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="m16.5 18.2 1.4 1.4 2.6-2.9"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconTimeline({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d="M5 5v14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="5" cy="7.5" r="1.6" fill="currentColor" />
      <circle cx="5" cy="12" r="1.6" fill="currentColor" />
      <circle cx="5" cy="16.5" r="1.6" fill="currentColor" />
      <path d="M9.5 7.5h9M9.5 12h6.5M9.5 16.5h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function IconSpeaker({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path
        d="M4 9.5h3.2L12 6v12l-4.8-3.5H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M16.3 8.7a5 5 0 0 1 0 6.6M19 6.3a9 9 0 0 1 0 11.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function IconTravelCard({ className = "h-6 w-6" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <rect x="3" y="5.5" width="18" height="13" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="8.3" cy="10.7" r="1.7" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.7 15.3c.5-1.4 1.5-2.1 2.6-2.1s2.1.7 2.6 2.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M14.5 9.7h4M14.5 12.2h4M14.5 14.7h2.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IconUpload({ className = "h-7 w-7" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d="M12 15V4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="m8 8 4-4 4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconDecode({ className = "h-7 w-7" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <rect x="3.5" y="5" width="17" height="14" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M7.5 9.5h9M7.5 12.5h5.5M7.5 15.5h7.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function IconChecklist({ className = "h-7 w-7" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d="M5 6.5h14M5 12h14M5 17.5h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="opacity-40" />
      <path
        d="m4 6.5 1 1 1.6-1.8M4 17.5l1 1 1.6-1.8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="3.3" y="10.8" width="2.4" height="2.4" rx="0.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function IconArrowRight({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d="M4 12h15M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconChevronRight({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- hero signature moment: jargon -> plain language, grade countdown ---------- */

const JARGON_LINE =
  "Pt d/c’d on Metoprolol Tartrate 25mg PO BID. F/u c/o SOB or palpitations. F/u w/ cardiology in 7–10 days re: titration.";
const PLAIN_LINE =
  "Take your heart medicine (Metoprolol) twice a day — morning and night. Call your doctor right away if you feel short of breath or your heart racing. See your heart doctor again within the next week or two.";

function HeroDecoder() {
  const [isPlain, setIsPlain] = useState(false);
  const [grade, setGrade] = useState(12);

  useEffect(() => {
    // Reduced-motion users see the static "decoded" card rendered below instead.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        timers.push(setTimeout(resolve, ms));
      });

    async function cycle() {
      while (!cancelled) {
        setIsPlain(false);
        setGrade(12);
        await wait(1900);
        if (cancelled) break;

        setIsPlain(true);
        for (let g = 11; g >= 5; g--) {
          await wait(95);
          if (cancelled) break;
          setGrade(g);
        }
        await wait(3600);
      }
    }
    cycle();

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <>
      {/* Animated version — hidden entirely for prefers-reduced-motion users. */}
      <div className="motion-reduce:hidden">
        <DecoderCard isPlain={isPlain} grade={grade} animated />
      </div>
      {/* Static "decoded" end-state — the only version reduced-motion users see. */}
      <div className="hidden motion-reduce:block">
        <DecoderCard isPlain grade={5} animated={false} />
      </div>
    </>
  );
}

function DecoderCard({
  isPlain,
  grade,
  animated,
}: {
  isPlain: boolean;
  grade: number;
  animated: boolean;
}) {
  const transition = animated ? "transition-all duration-700 ease-out" : "";
  return (
    <div className="relative rounded-2xl border border-[#E2E8E7] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,22,0.04),0_20px_44px_-24px_rgba(15,23,22,0.22)] sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5B6B6A]">
          {isPlain ? "Plain language" : "Hospital paperwork"}
        </span>
        <span
          className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
            animated ? "transition-colors duration-500" : ""
          } ${isPlain ? "bg-[#E7F3EC] text-[#15803D]" : "bg-[#FBF1E4] text-[#B45309]"}`}
        >
          {isPlain ? "✓ Decoded" : "Hard to read"}
        </span>
      </div>

      <div className="mt-4 grid">
        <p
          className={`col-start-1 row-start-1 font-mono text-[13.5px] leading-relaxed text-[#16302E]/70 ${transition} ${
            isPlain ? "opacity-0 -translate-y-1" : "opacity-100 translate-y-0"
          }`}
        >
          {JARGON_LINE}
        </p>
        <p
          className={`col-start-1 row-start-1 text-[15.5px] leading-relaxed text-[#16302E] ${transition} ${
            animated ? "delay-150" : ""
          } ${isPlain ? "opacity-100 translate-y-0" : "opacity-0 translate-y-1"}`}
        >
          {PLAIN_LINE}
        </p>
      </div>

      <div className="mt-6 border-t border-[#E2E8E7] pt-5">
        <div className="flex items-end gap-2">
          <span className="text-4xl font-semibold tabular-nums leading-none text-[#0F766E] sm:text-5xl">
            {grade}
          </span>
          <span className="pb-1 text-sm text-[#5B6B6A]">reading grade level</span>
        </div>
        <div className="relative mt-4 h-2 rounded-full bg-[#E2E8E7]">
          <div
            className={`absolute -top-1 h-4 w-1.5 -translate-x-1/2 rounded bg-[#0F766E] ${
              animated ? "transition-[left] duration-300 ease-out" : ""
            }`}
            style={{ left: `${(Math.min(Math.max(grade, 0), 14) / 14) * 100}%` }}
            aria-hidden
          />
        </div>
        <div className="mt-1.5 flex justify-between text-[10px] uppercase tracking-wider text-[#9AA8A7]">
          <span>Easy</span>
          <span>Hard</span>
        </div>
      </div>

      <p className="mt-4 text-[11px] italic text-[#9AA8A7]">
        Example only — not a real patient’s information.
      </p>
    </div>
  );
}

/* ---------- feature card ---------- */

function FeatureCard({
  icon,
  iconWrapClassName = "bg-[#EAF3F2] text-[#0F766E]",
  title,
  description,
}: {
  icon: React.ReactNode;
  iconWrapClassName?: string;
  title: string;
  description: string;
}) {
  return (
    <div className="group h-full rounded-2xl border border-[#E2E8E7] bg-white p-6 transition-all duration-200 ease-out hover:-translate-y-1 hover:border-[#CFE3E1] hover:shadow-[0_20px_44px_-28px_rgba(15,23,22,0.28)]">
      <span
        className={`inline-flex h-11 w-11 items-center justify-center rounded-xl transition-transform duration-200 ease-out group-hover:scale-105 ${iconWrapClassName}`}
      >
        {icon}
      </span>
      <h3 className="mt-4 text-[15px] font-semibold text-[#16302E]">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-[#5B6B6A]">{description}</p>
    </div>
  );
}

/* ---------- how-it-works step ---------- */

function Step({
  index,
  accent,
  icon,
  title,
  description,
}: {
  index: number;
  accent: "teal" | "amber";
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  const badge =
    accent === "teal" ? "bg-[#0F766E] text-white" : "bg-[#B45309] text-white";
  const iconWrap = accent === "teal" ? "bg-[#EAF3F2] text-[#0F766E]" : "bg-[#FBF1E4] text-[#B45309]";
  return (
    <div className="flex-1 rounded-2xl border border-[#E2E8E7] bg-white p-6">
      <div className="flex items-center gap-3">
        <span className={`flex h-8 w-8 flex-none items-center justify-center rounded-full text-sm font-semibold ${badge}`}>
          {index}
        </span>
        <span className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${iconWrap}`}>
          {icon}
        </span>
      </div>
      <h3 className="mt-4 text-[15px] font-semibold text-[#16302E]">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-[#5B6B6A]">{description}</p>
    </div>
  );
}

/* ---------- page ---------- */

export default function Home() {
  return (
    <main className="isolate min-h-screen bg-[#F5F7F7] text-[#16302E]">
      <PageParticles />

      {/* nav */}
      <header className="sticky top-0 z-50 border-b border-[#E2E8E7] bg-[#F5F7F7]/85 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 sm:px-8 lg:px-10">
          <span className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-[#16302E]">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F766E] text-white">
              <IconDocumentCheck className="h-[18px] w-[18px]" />
            </span>
            Discharge Decoder
          </span>
          <Link
            href="/app"
            className="cursor-pointer rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-colors duration-200 hover:bg-[#0B5F58] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F7F7]"
          >
            Get started
          </Link>
        </div>
      </header>

      {/* hero */}
      <section className="relative overflow-hidden">
        <div className="relative mx-auto grid max-w-7xl gap-14 px-6 pb-20 pt-14 sm:px-8 sm:pt-20 lg:grid-cols-2 lg:items-center lg:px-10 lg:pb-28 lg:pt-24">
          <div>
            <Reveal>
              <Eyebrow>Plain-language care plans</Eyebrow>
            </Reveal>
            <Reveal delay={80}>
              <h1 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-tight text-[#16302E] sm:text-5xl">
                Hospital discharge papers, turned into a plan you can actually follow.
              </h1>
            </Reveal>
            <Reveal delay={160}>
              <p className="mt-5 max-w-lg text-lg leading-relaxed text-[#5B6B6A]">
                Upload a photo or PDF of your discharge summary. Get back a calm, plain-language
                care plan with verified medications, warning signs, and follow-ups — in
                minutes.
              </p>
            </Reveal>
            <Reveal delay={240}>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  href="/app"
                  className="group inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#0F766E] px-6 py-3.5 text-[15px] font-semibold text-white transition-colors duration-200 hover:bg-[#0B5F58] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F7F7]"
                >
                  Decode my discharge papers
                  <IconArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
                <a
                  href="#how-it-works"
                  className="cursor-pointer rounded-xl px-2 py-3.5 text-[15px] font-medium text-[#16302E] underline decoration-[#CFE3E1] decoration-2 underline-offset-4 transition-colors duration-200 hover:text-[#0F766E] hover:decoration-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F7F7]"
                >
                  See how it works
                </a>
              </div>
            </Reveal>
            <Reveal delay={300}>
              <p className="mt-6 text-xs text-[#9AA8A7]">
                Nothing is stored. Not a substitute for medical advice — always confirm with
                your healthcare provider.
              </p>
            </Reveal>
          </div>

          <Reveal delay={200}>
            <HeroDecoder />
          </Reveal>
        </div>
      </section>

      {/* trust / impact band */}
      <section className="border-y border-[#E2E8E7] bg-[#EFF4F3]/85 backdrop-blur-sm">
        <Reveal className="mx-auto max-w-3xl px-6 py-16 text-center sm:px-8 lg:px-10">
          <Eyebrow>Why this matters</Eyebrow>
          <p className="mx-auto mt-4 text-xl leading-relaxed text-[#16302E] sm:text-2xl">
            Discharge instructions are often written well above the reading level most patients
            are comfortable with.
          </p>
          <p className="mx-auto mt-4 max-w-2xl text-[15px] leading-relaxed text-[#5B6B6A]">
            That gap makes it harder to know which medicines to take, what symptoms mean trouble,
            and when to follow up — and low health literacy is a well-documented contributor
            to preventable hospital readmissions. Discharge Decoder closes that gap without
            changing what your care team told you, only how clearly it’s said.
          </p>
        </Reveal>
      </section>

      {/* features */}
      <section id="features" className="mx-auto max-w-7xl px-6 py-20 sm:px-8 lg:px-10">
        <Reveal className="mx-auto max-w-2xl text-center">
          <Eyebrow>Everything in one plan</Eyebrow>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#16302E] sm:text-4xl">
            One upload, a complete care plan
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-[#5B6B6A]">
            Every discharge summary gets the same careful treatment.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Reveal delay={0}>
            <FeatureCard
              icon={<IconDocumentCheck />}
              title="Plain-language rewrite"
              description="Dense medical jargon rewritten in plain language, with a measurable reading-level score so you can see the improvement."
            />
          </Reveal>
          <Reveal delay={60}>
            <FeatureCard
              icon={<IconCapsuleCheck />}
              title="RxNorm drug verification"
              description="Every medication is checked against the NIH RxNorm database, so you know exactly what you're taking and why."
            />
          </Reveal>
          <Reveal delay={120}>
            <FeatureCard
              icon={<IconWarningTriangle />}
              iconWrapClassName="bg-[#FDF0F0] text-[#B91C1C]"
              title="Warning signs, highlighted"
              description="Symptoms that mean 'call your doctor now' are pulled out and shown clearly, so they never get lost in the fine print."
            />
          </Reveal>
          <Reveal delay={180}>
            <FeatureCard
              icon={<IconGlobeCheck />}
              title="Translation with a safety check"
              description="Read your plan in another language. Each translation is back-checked against the original to catch shifts in medical meaning."
            />
          </Reveal>
          <Reveal delay={240}>
            <FeatureCard
              icon={<IconTimeline />}
              title="Interactive medication timeline"
              description="Your day, laid out by dose — morning, afternoon, evening, and night — with a simple way to check off what you've taken."
            />
          </Reveal>
          <Reveal delay={300}>
            <FeatureCard
              icon={<IconSpeaker />}
              title="Voice read-aloud"
              description="Prefer to listen? Your care plan can be read aloud, in the language you're viewing it in."
            />
          </Reveal>
          <Reveal delay={360}>
            <FeatureCard
              icon={<IconTravelCard />}
              title="Traveler Emergency Card"
              description="A compact card with your condition and medications — by generic name — in the local language, to hand a pharmacist or doctor abroad."
            />
          </Reveal>
        </div>
      </section>

      {/* how it works */}
      <section id="how-it-works" className="bg-white/85 backdrop-blur-sm">
        <div className="mx-auto max-w-7xl px-6 py-20 sm:px-8 lg:px-10">
          <Reveal className="mx-auto max-w-2xl text-center">
            <Eyebrow>How it works</Eyebrow>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#16302E] sm:text-4xl">
              Three steps, a few minutes
            </h2>
          </Reveal>

          <div className="mt-12 flex flex-col items-stretch gap-6 md:flex-row md:items-start">
            <Reveal delay={0} className="flex flex-1">
              <Step
                index={1}
                accent="teal"
                icon={<IconUpload />}
                title="Upload"
                description="Add a photo or PDF of your discharge summary, or paste the text directly. Nothing is stored."
              />
            </Reveal>
            <div className="hidden items-center justify-center text-[#CFE3E1] md:flex md:pt-10" aria-hidden>
              <IconChevronRight className="h-6 w-6" />
            </div>
            <Reveal delay={100} className="flex flex-1">
              <Step
                index={2}
                accent="teal"
                icon={<IconDecode />}
                title="We decode & verify"
                description="We rewrite it in plain language, verify every medication against RxNorm, and pull out warning signs and follow-ups."
              />
            </Reveal>
            <div className="hidden items-center justify-center text-[#CFE3E1] md:flex md:pt-10" aria-hidden>
              <IconChevronRight className="h-6 w-6" />
            </div>
            <Reveal delay={200} className="flex flex-1">
              <Step
                index={3}
                accent="amber"
                icon={<IconChecklist />}
                title="Follow your plan"
                description="Check off medications and restrictions, add appointments to your calendar, and print or share when you're ready."
              />
            </Reveal>
          </div>
        </div>
      </section>

      {/* final CTA */}
      <section className="bg-[#0F766E]/95 backdrop-blur-sm">
        <Reveal className="mx-auto max-w-3xl px-6 py-20 text-center sm:px-8 lg:px-10">
          <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Bring your discharge papers. Leave with a plan.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-[#DCF0EE]">
            It takes a few minutes to turn confusing paperwork into a care plan you can actually
            follow.
          </p>
          <div className="mt-8">
            <Link
              href="/app"
              className="group inline-flex cursor-pointer items-center gap-2 rounded-xl bg-white px-6 py-3.5 text-[15px] font-semibold text-[#0F766E] transition-colors duration-200 hover:bg-[#DCF0EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0F766E]"
            >
              Create my care plan
              <IconArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </div>
        </Reveal>
      </section>

      {/* footer */}
      <footer className="border-t border-[#E2E8E7] bg-[#F5F7F7]/85 backdrop-blur-sm">
        <div className="mx-auto max-w-7xl px-6 py-10 text-center sm:px-8 lg:px-10">
          <p className="text-sm font-semibold text-[#16302E]">Discharge Decoder</p>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-[#9AA8A7]">
            This is not medical advice. Always confirm with your healthcare provider. If it feels
            like an emergency, call your local emergency number.
          </p>
        </div>
      </footer>
    </main>
  );
}
