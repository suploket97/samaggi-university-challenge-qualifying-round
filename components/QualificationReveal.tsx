"use client";
import { useEffect, useState } from "react";
import type { ScoreRow } from "@/lib/game/types";
import { cx } from "./ui";
import { Particles } from "./Particles";
import { Crest, ShapeBand } from "./brand";

/**
 * Stage cinematic: a short build-up, then qualified teams appear one by one
 * from the last qualifying place up to first, then the eliminated teams fade in.
 */
export function QualificationReveal({ qualified, eliminated, qualifyCount }: { qualified: ScoreRow[]; eliminated: ScoreRow[]; qualifyCount: number }) {
  const [shown, setShown] = useState(0); // number of qualified teams revealed
  const [intro, setIntro] = useState(true);
  const total = qualified.length;
  const step = Math.max(350, Math.min(1400, 14000 / Math.max(1, total)));

  // The stage re-renders ten times a second (countdown clock), and each render
  // builds a new `qualified` array. Restart the cinematic only when the actual
  // list of teams changes, or it would restart forever and stick on the drum.
  const listKey = qualified.map((r) => r.team_id).join(",");
  useEffect(() => {
    setShown(0);
    setIntro(true);
    const t0 = setTimeout(() => setIntro(false), 2600);
    return () => clearTimeout(t0);
  }, [listKey]);

  useEffect(() => {
    if (intro || shown >= total) return;
    const t = setTimeout(() => setShown((n) => n + 1), step);
    return () => clearTimeout(t);
  }, [intro, shown, total, step]);

  // Reveal from the bottom of the qualifying list upward.
  const revealed = new Set(qualified.slice(total - shown).map((r) => r.team_id));
  const done = !intro && shown >= total;

  if (intro) {
    return (
      <div className="bg-metal-gold relative grid h-full place-items-center overflow-hidden text-center">
        <Particles tone="gold" count={40} />
        <div className="relative animate-rise">
          <p className="font-headline text-5xl text-[#f2d27a] md:text-6xl">The top {qualifyCount} going through are…</p>
          <p className="mt-6 text-7xl animate-pulse md:text-8xl">🥁</p>
        </div>
      </div>
    );
  }

  const cols = total > 12 ? "grid-cols-3" : total > 6 ? "grid-cols-2" : "grid-cols-1";
  return (
    <div className="relative grid h-full grid-cols-[minmax(16rem,27%)_minmax(0,1fr)] overflow-hidden">
      {/* Left: the navy panel from the design, with the crest. The gold particles keep falling here. */}
      <div className="bg-metal-gold relative flex min-h-0 flex-col overflow-hidden px-10 pt-10">
        <Particles tone="gold" count={28} />
        <div className="relative flex flex-1 flex-col justify-center gap-5">
          <Crest size={130} className="rounded-full bg-ink p-2" />
          <p className="text-base font-bold uppercase tracking-[0.18em] text-[#c9d3dd]">Qualifying round · final</p>
          <h2 className="font-headline text-6xl leading-[1.02] text-ink">Qualified teams</h2>
          <p className="text-xl leading-snug text-[#c9d3dd]">Top {qualifyCount} go through to the buzzer rounds.</p>
        </div>
        <ShapeBand size={80} on="navy" start={2} className="relative -mx-10" />
      </div>
      <div className="flex min-h-0 flex-col justify-center gap-6 px-12 py-8">
        <ol className={cx("grid w-full gap-4", cols)}>
          {qualified.map((r) =>
            revealed.has(r.team_id) ? (
              <li
                key={r.team_id}
                className={cx(
                  "relative flex items-center gap-6 rounded-2xl border-[3px] border-gold px-7 py-4 animate-pop",
                  r.rank === 1 ? "bg-gold text-ink" : "bg-panel text-fg",
                )}
              >
                <span className="font-mono text-3xl">#{r.rank}</span>
                <span className="flex-1 truncate font-headline text-4xl">{r.name}</span>
                <span className="font-mono text-2xl">{r.score}</span>
              </li>
            ) : (
              <li key={r.team_id} className="relative h-[4.6rem] rounded-2xl border-2 border-dashed border-line" />
            ),
          )}
        </ol>
        {done && eliminated.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 animate-rise">
            <span className="mr-2 text-sm font-bold uppercase tracking-[0.18em] text-muted">Not this time</span>
            {eliminated.map((r) => (
              <span key={r.team_id} className="rounded-full bg-sand px-3 py-1 text-sm font-semibold text-slate-ink">
                <span className="font-mono">#{r.rank}</span> {r.name}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
