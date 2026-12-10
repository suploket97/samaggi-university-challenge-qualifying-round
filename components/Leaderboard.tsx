"use client";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import type { ScoreRow } from "@/lib/game/types";
import { rowsByScore } from "@/lib/game/scoring";
import { cx } from "./ui";
import { Odometer } from "./Odometer";

/**
 * Animated standings. Starts in the previous order, then re-sorts so teams
 * visibly overtake each other.
 */
export function Leaderboard({
  rows: input, limit = 10, highlight, final = false, byScore = false, columns = 1,
}: {
  rows: ScoreRow[];
  limit?: number;
  highlight?: string;
  /** The standings after the last question: medal colours for the top three. */
  final?: boolean;
  /** Position by score alone, "4=" for shared scores, tied teams by name: the tie-break is shown separately. */
  byScore?: boolean;
  /** 2 = two columns (1–5 left, 6–10 right), as on the big screen. */
  columns?: 1 | 2;
}) {
  const scored = byScore ? rowsByScore(input) : null;
  const rows: ScoreRow[] = scored ? scored.map((r) => ({ ...r, rank: r.position })) : input;
  const shared = new Set(scored?.filter((r) => r.shared).map((r) => r.team_id) ?? []);
  const [settled, setSettled] = useState(false);
  // Replay the animation only when the standings really change, not on every re-render.
  const rowsKey = rows.map((r) => `${r.team_id}:${r.score}:${r.rank}`).join("|");
  useEffect(() => {
    setSettled(false);
    const t = setTimeout(() => setSettled(true), 900);
    return () => clearTimeout(t);
  }, [rowsKey]);

  const ordered = settled
    ? rows
    : [...rows].sort((a, b) => (a.previous_rank ?? 1e9) - (b.previous_rank ?? 1e9) || a.rank - b.rank);
  const shown = ordered.slice(0, limit);
  const top = Math.max(1, ...rows.map((r) => r.score));

  return (
    <ol
      className={cx("w-full gap-2", columns === 2 ? "grid grid-flow-col gap-x-6" : "flex flex-col")}
      style={columns === 2 ? { gridTemplateRows: `repeat(${Math.ceil(Math.min(limit, rows.length) / 2)}, minmax(0, auto))` } : undefined}
    >
      {shown.map((r) => {
        const move = r.previous_rank !== null ? r.previous_rank - r.rank : 0;
        // Everyday standings stay near-black; amber marks the leader. The final table gets gold, silver and bronze.
        const place = settled ? r.rank : null;
        // Everyday standings: the top three rows are navy, as in the design.
        const topRow = !final && settled && r.rank <= 3;
        const medal = final && place === 1 ? "card-metal-gold"
          : final && place === 2 ? "card-metal-silver"
          : final && place === 3 ? "card-metal-bronze"
          : topRow ? "bg-ink/15 text-ink" : "bg-panel-2 text-fg";
        // On the final table the whole row carries the medal colour too.
        const rowTint = final && place !== null && place <= 3
          ? { borderColor: ["#e0b544", "#9aa8b6", "#c08552"][place - 1], boxShadow: `0 0 24px ${["rgb(224 181 68 / .25)", "rgb(154 168 182 / .25)", "rgb(192 133 82 / .25)"][place - 1]}` }
          : undefined;
        return (
          <motion.li
            key={r.team_id}
            layout
            transition={{ type: "spring", stiffness: 260, damping: 30 }}
            className={cx(
              "relative flex items-center gap-4 overflow-hidden rounded-2xl border-2 px-4 py-3 transition-colors duration-500",
              topRow ? "border-gold bg-gold text-ink" : "border-line bg-panel",
              highlight === r.team_id && "border-gold",
            )}
            style={rowTint}
          >
            <motion.div
              className={cx("absolute inset-y-0 left-0", topRow ? "bg-ink/10" : "bg-gold/10")}
              initial={false}
              animate={{ width: settled ? `${(r.score / top) * 100}%` : "0%" }}
              transition={{ duration: 0.9, ease: "easeOut" }}
            />
            <span className={cx("relative grid h-11 min-w-11 shrink-0 px-1.5 place-items-center rounded-xl font-mono text-xl font-bold tabular", medal)}>
              {settled ? `${r.rank}${shared.has(r.team_id) ? "=" : ""}` : r.previous_rank ?? "–"}
            </span>
            <span className="relative flex-1 truncate font-headline text-xl font-semibold md:text-2xl">{r.name}</span>
            {settled && move !== 0 ? (
              <span className={cx("relative text-sm font-bold animate-pop", move > 0 ? "text-good" : "text-bad")}>
                {move > 0 ? `▲${move}` : `▼${-move}`}
              </span>
            ) : null}
            <span className={cx("relative w-24 text-right text-3xl", topRow ? "text-ink" : "text-fg")}>
              <Odometer key={`${r.team_id}:${r.previous_score}:${r.score}`} from={r.previous_score ?? 0} value={r.score} delayMs={900} />
            </span>
          </motion.li>
        );
      })}
    </ol>
  );
}
