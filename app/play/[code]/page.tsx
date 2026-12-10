"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import type { PublicSnapshot } from "@/lib/game/engine";
import type { ChoiceId, PublicQuestion } from "@/lib/game/types";
import { playerView, type PlayerView } from "@/lib/game/projections";
import { apiTimed, ApiError, clearSession, loadSession, teamHeaders, type TeamSession } from "@/lib/client/api";
import { useAntiCheat, useAutoTick, useNow, useRoom } from "@/lib/client/hooks";
import { Button, ConnectionDot, LoadingDots, Spinner, cx, inputClass } from "@/components/ui";
import { ChoiceBadge, QuestionMedia, SafeImage, TimerBar, ZoomOverlay, choiceTileStyle, phoneQuestionSize } from "@/components/game";
import { Particles } from "@/components/Particles";
import { Crest, ShapeBand } from "@/components/brand";
import { Odometer } from "@/components/Odometer";
import { formatTieTime } from "@/components/TieBreak";
import { GRIP, arrayMove, useSortable } from "@/lib/client/useSortable";

interface MeResponse {
  snapshot: PublicSnapshot;
  me: { team_id: string; name: string; has_submitted: boolean; my_answer: string[] | null; frozen: boolean };
}

export default function PlayerPage() {
  const params = useParams<{ code: string }>();
  const code = String(params.code ?? "").toUpperCase();
  const router = useRouter();
  const [session, setSession] = useState<TeamSession | null>(null);

  useEffect(() => {
    const s = loadSession(code);
    if (!s) router.replace(`/play?code=${code}`);
    else setSession(s);
  }, [code, router]);

  if (!session) {
    return (
      <div className="grid min-h-dvh place-items-center text-muted">
        <Spinner />
      </div>
    );
  }
  return <PlayerController code={code} session={session} />;
}

function PlayerController({ code, session }: { code: string; session: TeamSession }) {
  const router = useRouter();
  // Per-question local state. Keyed by question index so a new question resets it.
  const [answered, setAnswered] = useState<{ index: number; answer: string[] } | null>(null);
  const [frozenIndex, setFrozenIndex] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const loader = useCallback(async () => {
    try {
      const r = await apiTimed<MeResponse>(`/api/rooms/${code}/me`, { headers: teamHeaders(session) });
      const idx = r.data.snapshot.current_question_index;
      if (r.data.me.has_submitted) setAnswered({ index: idx, answer: r.data.me.my_answer ?? [] });
      if (r.data.me.frozen) setFrozenIndex(idx);
      return { snapshot: r.data.snapshot, localMid: r.localMid };
    } catch (e) {
      if ((e as ApiError).status === 401) {
        clearSession(code);
        router.replace(`/play?code=${code}&gone=${(e as ApiError).code === "TEAM_MOVED" ? "moved" : "removed"}`);
      }
      throw e;
    }
  }, [code, session, router]);

  const room = useRoom(code, loader);
  const { snapshot, offset } = room;
  // Players only close the question if no stage/admin did it first (jittered to spread load).
  const jitter = useRef(3000 + Math.floor(Math.random() * 3000)).current;
  useAutoTick(code, room, jitter);
  const now = useNow(200);
  const serverNow = now + offset;

  const idx = snapshot?.current_question_index ?? -1;
  useEffect(() => {
    setNotice(null);
  }, [idx, snapshot?.phase]);

  const view: PlayerView | null = snapshot
    ? playerView(
        snapshot,
        { team_id: session.team_id, has_submitted: answered?.index === idx, frozen: frozenIndex === idx },
        serverNow,
      )
    : null;

  // Anti-cheat while answering.
  const report = useCallback(
    (duration: number, kind: "FOCUS_LOST" | "PASTE_ATTEMPT" | "WINDOW_BLUR") => {
      const qIndex = idx;
      fetch(`/api/rooms/${code}/focus`, {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json", ...teamHeaders(session) },
        body: JSON.stringify({ duration_ms: duration, kind }),
      })
        .then((r) => r.json())
        .then((r: { frozen?: boolean }) => {
          if (r.frozen) setFrozenIndex(qIndex);
        })
        .catch(() => {});
    },
    [code, session, idx],
  );
  useAntiCheat({
    active: view?.screen === "ANSWER",
    thresholdMs: snapshot?.settings.focus_violation_ms ?? 3000,
    report,
  });

  async function submit(answer: string[]) {
    if (sending || answered?.index === idx) return;
    const qIndex = idx;
    setSending(true);
    setAnswered({ index: qIndex, answer }); // lock immediately
    try {
      const r = await apiTimed<{ ok: boolean; reason?: string; message?: string }>(`/api/rooms/${code}/answer`, {
        method: "POST",
        json: { answer },
        headers: teamHeaders(session),
      });
      if (!r.data.ok && r.data.reason !== "ALREADY_ANSWERED") setNotice(r.data.message ?? "Answer not accepted");
    } catch (e) {
      const ae = e as ApiError;
      const body = (ae.body ?? {}) as { reason?: string; message?: string };
      if (ae.status === 401) {
        // Moved to another device by the host, or removed from the game.
        clearSession(code);
        router.replace(`/play?code=${code}&gone=${body.reason === "TEAM_MOVED" ? "moved" : "removed"}`);
      } else if (body.reason === "FROZEN") {
        setFrozenIndex(qIndex);
      } else if (body.reason === "NOT_ACCEPTING") {
        setNotice(body.message ?? "Too late — answers are locked.");
      } else if (body.reason === "INVALID_ANSWER" || !ae.status) {
        setAnswered(null); // let them try again
        setNotice(body.message ?? "Couldn't send your answer — check your connection and try again.");
      } else {
        setNotice(ae.message);
      }
    } finally {
      setSending(false);
    }
  }

  const row = snapshot?.leaderboard.find((r) => r.team_id === session.team_id);
  // At the end, don't give the tie-break away in the header: position by score ("#4=") until the qualified teams are shown.
  const headerRank =
    view?.screen === "STANDING" ? `#${view.rank ?? "–"}${view.shared ? "=" : ""}`
    : view?.screen === "TIE_BREAK" ? null
    : row ? `#${row.rank}` : null;

  return (
    <div className="no-select flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-3 bg-gold px-4 py-3 text-ink">
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-bold">{session.name}</p>
          <p className="text-xs text-ink/70">
            Room {code}
            {row ? ` · ${row.score} pts${headerRank ? ` · ${headerRank}` : ""}` : ""}
          </p>
        </div>
        <span className="[&>span]:!text-ink/85"><ConnectionDot connected={room.connected} /></span>
      </header>

      <main className="flex flex-1 flex-col px-4 py-5">
        {room.notFound ? (
          <Centered>
            <p className="font-headline text-2xl font-bold">This room has closed.</p>
            <Button className="mt-6" onClick={() => router.push("/play")}>Join another</Button>
          </Centered>
        ) : !view || !snapshot ? (
          <Centered>
            <Spinner className="h-8 w-8 text-muted" />
          </Centered>
        ) : (
          <Screen
            view={view}
            snapshot={snapshot}
            myAnswer={answered?.index === idx ? answered.answer : null}
            onSubmit={submit}
            sending={sending}
            reportPaste={() => report(0, "PASTE_ATTEMPT")}
          />
        )}
        {notice ? <p className="mt-4 rounded-xl border border-bad/40 bg-bad/10 p-3 text-center text-sm text-bad">{notice}</p> : null}
      </main>
    </div>
  );
}

/** Line icons for the phone screens (instead of emoji, so every phone shows the same picture). */
const PhoneIcon = {
  lock: <svg viewBox="0 0 24 24" className="h-[1em] w-[1em]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>,
  clock: <svg viewBox="0 0 24 24" className="h-[1em] w-[1em]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2M9 2h6" /></svg>,
  ban: <svg viewBox="0 0 24 24" className="h-[1em] w-[1em]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></svg>,
  check: <svg viewBox="0 0 24 24" className="h-[1em] w-[1em]" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  cross: <svg viewBox="0 0 24 24" className="h-[1em] w-[1em]" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>,
  half: <span className="font-headline text-[0.8em] leading-none" style={{ textTransform: "none" }}>½</span>,
  dash: <svg viewBox="0 0 24 24" className="h-[1em] w-[1em]" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 12h12" /></svg>,
};

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center text-center">{children}</div>;
}

function Screen({
  view, snapshot, myAnswer, onSubmit, sending, reportPaste,
}: {
  view: PlayerView;
  snapshot: PublicSnapshot;
  myAnswer: string[] | null;
  onSubmit: (a: string[]) => void;
  sending: boolean;
  reportPaste: () => void;
}) {
  switch (view.screen) {
    case "LOBBY":
      return (
        <>
          <Centered>
            <Crest size={104} />
            <p className="mt-6 font-headline text-3xl font-bold">You&apos;re in!</p>
            <p className="mt-3 text-muted">Watch the big screen. The first question will appear here.</p>
            <LoadingDots className="mt-8 text-gold" />
          </Centered>
          <ShapeBand size={56} start={3} className="-mx-4 -mb-5 mt-4" />
        </>
      );

    case "ANSWER":
      // On a laptop or tablet, keep the answer area a comfortable reading width instead of stretching edge to edge.
      return (
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
          <AnswerScreen key={view.question.question_id} q={view.question} remainingMs={view.remaining_ms} onSubmit={onSubmit} sending={sending} reportPaste={reportPaste} />
        </div>
      );

    case "LOCKED_WAITING": {
      const q = snapshot.current_question;
      const text =
        myAnswer && q
          ? q.type === "TEXT_INPUT"
            ? `“${myAnswer[0]}”`
            : q.type === "SUB_QUESTIONS_TEXT"
            ? `${myAnswer.filter((a) => a.trim()).length} of ${myAnswer.length} parts`
            : q.type === "ORDERING"
            ? myAnswer.map((id) => q.choices?.find((c) => c.choice_id === id)?.text || id).join(" → ")
            : q.type === "MATCHING"
            ? `${myAnswer.filter(Boolean).length} of ${myAnswer.length} matched`
            : myAnswer.map((id) => `${id}${q.choices?.find((c) => c.choice_id === id) ? ` · ${q.choices.find((c) => c.choice_id === id)!.text}` : ""}`).join(", ")
          : null;
      return (
        <Centered>
          {view.reason === "FROZEN" ? (
            <>
              <div className="grid h-24 w-24 place-items-center rounded-full bg-bad/10 text-5xl text-bad">{PhoneIcon.ban}</div>
              <p className="mt-6 font-headline text-3xl font-bold text-bad">Answer voided</p>
              <p className="mt-3 max-w-xs text-muted">You left the quiz screen for too long during this question. Stay on this page for the next one!</p>
            </>
          ) : (
            <>
              <div className="relative grid h-28 w-28 place-items-center">
                <span className="absolute inset-0 animate-ping rounded-full bg-gold/20" />
                <span className="relative grid h-24 w-24 place-items-center rounded-full bg-gold text-5xl text-ink">
                  {view.reason === "SUBMITTED" ? PhoneIcon.lock : PhoneIcon.clock}
                </span>
              </div>
              <p className="mt-8 font-headline text-3xl font-bold">{view.reason === "SUBMITTED" ? "Answer locked in" : "Time's up!"}</p>
              {text ? <p className="mt-3 max-w-xs break-words text-lg text-muted">You said {text}</p> : null}
              <p className="mt-8 text-muted">Waiting for the reveal</p>
              <LoadingDots className="mt-3 text-gold" />
            </>
          )}
        </Centered>
      );
    }

    case "RESULT": {
      const map = {
        CORRECT: { icon: PhoneIcon.check, title: "CORRECT", cls: "bg-good text-ink" },
        PARTIAL: { icon: PhoneIcon.half, title: "PARTLY RIGHT", cls: "bg-partial text-ink" },
        INCORRECT: { icon: PhoneIcon.cross, title: "INCORRECT", cls: "bg-gold text-ink" },
        NO_ANSWER: { icon: PhoneIcon.dash, title: "NO ANSWER", cls: "bg-panel-2 text-fg" },
        VOIDED: { icon: PhoneIcon.ban, title: "VOIDED", cls: "bg-panel-2 text-bad" },
      }[view.outcome];
      const parts =
        view.sub_correct && snapshot.current_question?.sub_questions
          ? snapshot.current_question.sub_questions.map((sq, i) => ({ prompt: sq.prompt, ok: !!view.sub_correct![i], points: sq.points }))
          : null;
      const cq = snapshot.current_question;
      const n = cq?.type === "MATCHING" ? cq.match_left?.length ?? 0 : cq?.type === "ORDERING" ? cq.choices?.length ?? 0 : 0;
      const detail =
        n && view.outcome === "PARTIAL"
          ? `${Math.round(view.fraction * n)} of ${n} ${cq!.type === "MATCHING" ? "matched correctly" : "in the right place"}`
          : null;
      return <ResultPanel {...map} outcome={view.outcome} points={view.points} rank={view.rank} teamCount={view.team_count} parts={parts} detail={detail} />;
    }

    case "STANDING":
      return (
        <>
        <Centered>
          <p className="text-sm uppercase tracking-[0.3em] text-muted">Your position</p>
          <p className="mt-4 font-mono text-8xl font-black text-gold tabular animate-pop">{view.rank ? `#${view.rank}${view.shared ? "=" : ""}` : "–"}</p>
          <p className="mt-2 text-muted">of {view.team_count} teams</p>
          {view.shared ? <p className="mt-3 max-w-xs text-sm text-fg/80">Level on score with another team. If it matters for qualifying, the tie-break decides.</p> : null}
          {view.movement ? (
            <p className={cx("mt-4 font-bold", view.movement > 0 ? "text-good" : "text-bad")}>
              {view.movement > 0 ? `▲ up ${view.movement}` : `▼ down ${-view.movement}`}
            </p>
          ) : null}
          <p className="mt-8 text-4xl">
            <Odometer key={`${view.previous_score}:${view.score}`} from={view.previous_score ?? 0} value={view.score} delayMs={400} />
            <span className="ml-2 text-xl text-muted">pts</span>
          </p>
        </Centered>
        <ShapeBand size={56} start={9} className="-mx-4 -mb-5 mt-4" />
        </>
      );

    case "TIE_BREAK":
      return (
        <Centered>
          <p className="text-sm font-bold uppercase tracking-[0.3em] text-[#b8892d]">Tie-break at the cut</p>
          <p className="mt-4 font-headline text-5xl animate-pop">{view.in_tie ? "You're in it!" : "Look at the big screen"}</p>
          <p className="mt-4 max-w-xs text-fg/80">
            {view.in_tie
              ? `Your team is one of the teams level on ${view.score} points at the cut. Correct answers decide, then time. Watch the big screen.`
              : `Some teams are level on ${view.score} points at the cut. Correct answers decide, then time.`}
          </p>
        </Centered>
      );

    case "QUALIFICATION":
      return view.passed ? (
        <div className="bg-metal-gold relative -mx-4 -my-5 flex flex-1 flex-col items-center justify-center overflow-hidden px-6 text-center">
          <Particles tone="gold" count={30} />
          <div className="relative flex flex-1 flex-col items-center justify-center">
            <div className="relative animate-pop"><Crest size={120} className="rounded-full bg-ink p-2" /></div>
            <p className="text-metal-gold relative mt-6 font-headline text-6xl animate-rise">Qualified</p>
            <p className="relative mt-3 text-lg font-semibold text-[#f2d27a]">
              You finished <span className="font-mono">#{view.rank}</span>. You&apos;re through!
            </p>
          </div>
          <ShapeBand size={56} on="navy" start={6} className="relative -mx-6 self-stretch" />
        </div>
      ) : (
        <div className="-mx-4 -my-5 flex flex-1 flex-col items-center overflow-hidden px-6 text-center text-fg">
          <div className="flex flex-1 flex-col items-center justify-center">
          <Crest size={104} />
          <p className="mt-6 font-headline text-5xl animate-rise">Thanks for playing</p>
          <p className="mt-3 text-lg text-fg/80">You finished {view.rank ? `#${view.rank}` : "outside the top"}. Good game!</p>
          {view.tie_reason ? (
            <p className="mt-4 max-w-xs rounded-xl bg-fg/10 px-4 py-3 text-sm text-fg/85">
              {view.tie_reason.by === "CORRECT"
                ? `Same score as the last team through, but ${view.tie_reason.behind} fewer correct answer${view.tie_reason.behind === 1 ? "" : "s"}.`
                : `Same score and correct answers as the last team through, but ${formatTieTime(view.tie_reason.behind_ms)} slower in total.`}
            </p>
          ) : null}
          </div>
          <ShapeBand size={56} start={11} className="-mx-6 self-stretch" />
        </div>
      );

    case "ENDED":
      return (
        <Centered>
          <p className="font-headline text-4xl font-bold">Thanks for playing!</p>
          {view.rank ? <p className="mt-4 text-xl text-muted">Final position #{view.rank} · {view.score} pts</p> : null}
        </Centered>
      );
  }
}

function ResultPanel({
  icon, title, cls, outcome, points, rank, teamCount, parts, detail,
}: {
  icon: React.ReactNode; title: string; cls: string; outcome: string; points: number; rank: number | null; teamCount: number;
  /** Ordering / matching: "3 of 4 in the right place". */
  detail?: string | null;
  /** SUB_QUESTIONS_TEXT: each part, right or wrong. */
  parts: { prompt: string; ok: boolean; points: number }[] | null;
}) {
  useEffect(() => {
    try {
      navigator.vibrate?.(outcome === "CORRECT" ? [60, 40, 60] : outcome === "INCORRECT" ? 200 : 0);
    } catch {
      /* not supported */
    }
  }, [outcome]);
  return (
    <div className={cx("-mx-4 -my-5 flex flex-1 flex-col items-center justify-center px-6 text-center", cls)}>
      <div className={cx("grid h-28 w-28 place-items-center rounded-full bg-fg/10 text-6xl", outcome === "INCORRECT" ? "animate-shake" : "animate-pop")}>{icon}</div>
      <p className="mt-6 font-headline text-5xl font-black tracking-tight">{title}</p>
      <p className="mt-4 font-mono text-3xl font-bold tabular">+{points}</p>
      {detail ? <p className="mt-2 text-lg font-semibold opacity-90">{detail}</p> : null}
      {parts ? (
        <ul className="mt-5 w-full max-w-xs space-y-1.5 text-left">
          {parts.map((p, i) => (
            <li key={i} className="flex items-center gap-2 rounded-xl bg-fg/7 px-3 py-2 text-sm font-semibold">
              <span className="w-5 text-center">{p.ok ? "✔" : "✘"}</span>
              <span className="min-w-0 flex-1 truncate">{i + 1}. {p.prompt}</span>
              <span className="tabular opacity-80">{p.ok ? `+${p.points}` : "0"}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {rank ? (
        <p className="mt-8 rounded-full bg-fg/7 px-5 py-2 font-semibold">
          You&apos;re #{rank} of {teamCount}
        </p>
      ) : null}
    </div>
  );
}

function AnswerScreen({
  q, remainingMs, onSubmit, sending, reportPaste,
}: {
  q: PublicQuestion;
  remainingMs: number;
  onSubmit: (a: string[]) => void;
  sending: boolean;
  reportPaste: () => void;
}) {
  const [picked, setPicked] = useState<ChoiceId[]>([]);
  const [text, setText] = useState("");
  const [zoom, setZoom] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (q.type === "TEXT_INPUT") inputRef.current?.focus();
  }, [q.type]);

  const header = (
    <div className="mb-5">
      <div className="mb-2 flex items-center justify-between text-sm text-muted">
        <span>
          Question {q.index + 1} / {q.total}
        </span>
        <span className="font-mono text-lg font-bold tabular text-fg">{Math.ceil(remainingMs / 1000)}s</span>
      </div>
      <TimerBar remainingMs={remainingMs} totalSec={q.time_limit_sec} />
      <p className={cx("mt-4 whitespace-pre-line break-words font-display font-semibold leading-snug", phoneQuestionSize(q.question_text))}>{q.question_text}</p>
      {q.show_media_on_player && q.media_url ? (
        <div className="mt-3 flex flex-col items-center">
          <QuestionMedia q={q} autoPlay={false} className="max-h-[38dvh] w-auto" onZoom={() => setZoom(q.media_url)} />
          {q.media_type !== "audio" && q.media_type !== "video" ? <p className="mt-1 text-xs text-muted">Tap the picture to zoom</p> : null}
        </div>
      ) : q.media_url ? (
        <p className="mt-2 text-sm text-gold">👀 Look at the big screen</p>
      ) : null}
      {zoom ? <ZoomOverlay src={zoom} onClose={() => setZoom(null)} /> : null}
    </div>
  );
  const pictureChoices = (q.choices ?? []).some((c) => c.media_url);

  const choices = useMemo(() => q.choices ?? [], [q.choices]);

  if (q.type === "MCQ_SINGLE") {
    return (
      <div className="flex flex-1 flex-col">
        {header}
        <div className={cx("grid flex-1 content-start gap-3", choices.length > 4 || pictureChoices ? "grid-cols-2" : "grid-cols-1", choices.length > 12 && "gap-2")}>
          {choices.map((c) => (
            <button
              key={c.choice_id}
              disabled={sending}
              onClick={() => onSubmit([c.choice_id])}
              className={cx(
                "flex gap-3 rounded-2xl border-2 p-3 text-left text-fg shadow-lg transition active:scale-[0.97]",
                choices.length > 12 ? "min-h-12" : "min-h-16",
                c.media_url ? "flex-col items-stretch" : "items-center",
              )}
              style={choiceTileStyle(c.choice_id)}
            >
              <span className="flex items-center gap-2">
                <ChoiceBadge id={c.choice_id} />
                {c.text ? <span className="text-lg font-semibold leading-tight">{c.text}</span> : null}
              </span>
              {c.media_url ? <SafeImage src={c.media_url} className="aspect-[4/3] w-full rounded-xl bg-fg/10 object-cover" /> : null}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (q.type === "TRUE_FALSE") {
    return (
      <div className="flex flex-1 flex-col">
        {header}
        <div className="grid flex-1 grid-cols-2 content-start gap-3">
          {choices.slice(0, 2).map((c, i) => (
            <button
              key={c.choice_id}
              disabled={sending}
              onClick={() => onSubmit([c.choice_id])}
              className={cx(
                "flex min-h-40 flex-col items-center justify-center gap-2 rounded-3xl border-2 p-4 text-center shadow-lg transition active:scale-[0.97]",
                i === 0 ? "border-good bg-good/20 text-good" : "border-bad bg-bad/20 text-bad",
              )}
            >
              <span className="text-5xl font-black">{i === 0 ? "✔" : "✘"}</span>
              <span className="break-words text-2xl font-bold text-fg">{c.text || (i === 0 ? "True" : "False")}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (q.type === "ORDERING") {
    return <OrderingForm q={q} header={header} onSubmit={onSubmit} sending={sending} />;
  }

  if (q.type === "MATCHING") {
    return <MatchingForm q={q} header={header} onSubmit={onSubmit} sending={sending} />;
  }

  if (q.type === "MCQ_MULTI") {
    const toggle = (id: ChoiceId) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
    return (
      <div className="flex flex-1 flex-col">
        {header}
        <p className="mb-3 text-sm text-gold">Select all that apply, then press Submit.</p>
        <div className={cx("grid flex-1 content-start gap-3", (pictureChoices || choices.length > 6) && "grid-cols-2")}>
          {choices.map((c) => {
            const on = picked.includes(c.choice_id);
            return (
              <button
                key={c.choice_id}
                onClick={() => toggle(c.choice_id)}
                aria-pressed={on}
                className={cx(
                  "flex min-h-14 items-center gap-3 rounded-2xl border-2 p-3 text-left text-fg transition active:scale-[0.98]",
                  on ? "ring-2 ring-gold" : "opacity-80",
                )}
                style={choiceTileStyle(c.choice_id, on ? 0.45 : 0.18)}
              >
                <ChoiceBadge id={c.choice_id} />
                {c.media_url ? <SafeImage src={c.media_url} className="h-16 min-w-0 flex-1 rounded-lg bg-fg/10 object-cover" /> : null}
                {c.text ? <span className="flex-1 text-lg font-semibold leading-tight">{c.text}</span> : null}
                <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-lg border-2 border-fg text-lg", on && "bg-fg text-ink")}>{on ? "✓" : ""}</span>
              </button>
            );
          })}
        </div>
        <Button size="lg" className="mt-5 w-full" disabled={picked.length === 0} loading={sending} onClick={() => onSubmit([...picked].sort())}>
          Submit {picked.length ? `(${picked.length})` : ""}
        </Button>
      </div>
    );
  }

  if (q.type === "SUB_QUESTIONS_TEXT") {
    return <SubQuestionsForm q={q} header={header} onSubmit={onSubmit} sending={sending} reportPaste={reportPaste} />;
  }

  return (
    <form
      className="flex flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSubmit([text.trim()]);
      }}
    >
      {header}
      <input
        ref={inputRef}
        className={`${inputClass} h-16 text-xl`}
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 200))}
        onPaste={(e) => {
          e.preventDefault();
          reportPaste();
        }}
        onDrop={(e) => e.preventDefault()}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="send"
        placeholder="Type your answer"
      />
      <p className="mt-2 text-xs text-muted">Small typos are OK. Pasting is disabled.</p>
      <Button type="submit" size="lg" className="mt-5 w-full" disabled={!text.trim()} loading={sending}>
        Submit answer
      </Button>
    </form>
  );
}

/** SUB_QUESTIONS_TEXT: one answer box per part, sent together with one Submit. */
function SubQuestionsForm({
  q, header, onSubmit, sending, reportPaste,
}: {
  q: PublicQuestion;
  header: React.ReactNode;
  onSubmit: (a: string[]) => void;
  sending: boolean;
  reportPaste: () => void;
}) {
  const parts = q.sub_questions ?? [];
  const [values, setValues] = useState<string[]>(() => parts.map(() => ""));
  const filled = values.filter((v) => v.trim()).length;
  return (
    <form
      className="flex flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (filled > 0) onSubmit(values.map((v) => v.trim()));
      }}
    >
      {header}
      <p className="mb-3 text-sm text-gold">Answer each part. Every part is marked on its own and the points add up.</p>
      <ol className="space-y-3">
        {parts.map((sq, i) => (
          <li key={sq.sub_id}>
            <label className="block">
              <span className="mb-1.5 flex items-baseline gap-2 text-base">
                <span className="shrink-0 font-bold text-gold tabular">{i + 1}.</span>
                <span className="min-w-0 flex-1 whitespace-pre-line break-words font-semibold leading-snug">{sq.prompt}</span>
                <span className="shrink-0 text-[11px] text-muted tabular">{sq.points} pts</span>
              </span>
              <input
                className={`${inputClass} h-12 text-lg`}
                value={values[i]}
                onChange={(e) => {
                  const v = e.target.value.slice(0, 200);
                  setValues((vs) => vs.map((x, j) => (j === i ? v : x)));
                }}
                onPaste={(e) => {
                  e.preventDefault();
                  reportPaste();
                }}
                onDrop={(e) => e.preventDefault()}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                enterKeyHint={i === parts.length - 1 ? "send" : "next"}
                placeholder={`Answer ${i + 1}`}
              />
            </label>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-muted">Small typos are OK. Leave a part blank if you don&apos;t know it. Pasting is disabled.</p>
      <Button type="submit" size="lg" className="mt-4 w-full" disabled={filled === 0} loading={sending}>
        Submit {filled} of {parts.length} answers
      </Button>
    </form>
  );
}

/**
 * ORDERING: tap the items in order (first → last). Placed items can then be
 * dragged by their ⠿ handle to fine-tune (the handle alone starts a drag, so
 * scrolling the page still works everywhere else). Tap a placed item to take
 * it back out. Sent once every item is placed.
 */
function OrderingForm({ q, header, onSubmit, sending }: { q: PublicQuestion; header: React.ReactNode; onSubmit: (a: string[]) => void; sending: boolean }) {
  const items = q.choices ?? [];
  const [order, setOrder] = useState<string[]>([]);
  const sort = useSortable(order.length, (from, to) => setOrder((o) => arrayMove(o, from, to)));
  const byId = (id: string) => items.find((c) => c.choice_id === id)!;
  const left = items.filter((c) => !order.includes(c.choice_id));
  return (
    <div className="flex flex-1 flex-col">
      {header}
      <p className="mb-3 text-sm text-gold">Tap the items in order, first to last. Drag ⠿ to swap places; tap an item to take it back.</p>
      <ol ref={sort.listRef} className="space-y-2">
        {sort.order.map((idx, pos) => {
          const c = byId(order[idx]);
          return (
            <li
              key={c.choice_id}
              data-sortable-item={idx}
              className={cx(
                "flex min-h-14 items-center gap-2 rounded-2xl border-2 border-gold bg-gold/10 p-2 transition",
                sort.dragging === idx && "scale-[1.02] bg-gold/25 shadow-xl shadow-black/50",
              )}
            >
              <span {...sort.handleProps(idx)} className="grid h-11 w-8 shrink-0 select-none place-items-center rounded-lg text-2xl text-gold/80">{GRIP}</span>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold font-bold text-ink tabular">{pos + 1}</span>
              <button type="button" className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left" onClick={() => setOrder((o) => o.filter((x) => x !== c.choice_id))}>
                {c.media_url ? <SafeImage src={c.media_url} className="h-12 w-16 shrink-0 rounded-lg bg-fg/10 object-cover" /> : null}
                <span className="min-w-0 break-words text-lg font-semibold leading-tight">{c.text}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {left.length ? (
        <ol className={cx("space-y-2", order.length > 0 && "mt-2")}>
          {left.map((_, k) => (
            <li key={k} className="flex min-h-14 items-center gap-2 rounded-2xl border-2 border-dashed border-line p-2">
              <span className="w-8 shrink-0" />
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-panel-2 font-bold text-muted tabular">{order.length + k + 1}</span>
              <span className="text-sm text-muted">{k === 0 ? "Tap an item below" : ""}</span>
            </li>
          ))}
        </ol>
      ) : null}
      {left.length ? (
        <div className="mt-4 grid grid-cols-1 gap-2">
          {left.map((c) => (
            <button
              key={c.choice_id}
              type="button"
              onClick={() => setOrder((o) => [...o, c.choice_id])}
              className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-line bg-panel p-3 text-left transition active:scale-[0.98]"
            >
              {c.media_url ? <SafeImage src={c.media_url} className="h-12 w-16 shrink-0 rounded-lg bg-fg/10 object-cover" /> : null}
              <span className="min-w-0 flex-1 break-words text-lg font-semibold leading-tight">{c.text}</span>
              <span className="text-xl text-gold">＋</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="mt-5 flex gap-2">
        {order.length ? (
          <Button variant="secondary" size="lg" onClick={() => setOrder([])} disabled={sending}>
            Clear
          </Button>
        ) : null}
        <Button size="lg" className="flex-1" disabled={order.length !== items.length} loading={sending} onClick={() => onSubmit(order)}>
          {order.length === items.length ? "Submit order" : `Place ${items.length - order.length} more`}
        </Button>
      </div>
    </div>
  );
}

/** One colour per pair, so a matched item and its partner are easy to spot. */
const PAIR_COLORS = ["#0b2d4a", "#a8661e", "#2f6fa3", "#1f7a4d", "#7a3e8c", "#1d6b73", "#5b6a1e", "#6e4210", "#3d4f60", "#9c2e6b"];

/**
 * MATCHING: tap an item, then tap its match in the tray at the bottom. Matched
 * pairs share a colour and number. Tapping a match that is already used moves
 * it; tapping a matched item lets you change it; ✕ clears it.
 */
function MatchingForm({ q, header, onSubmit, sending }: { q: PublicQuestion; header: React.ReactNode; onSubmit: (a: string[]) => void; sending: boolean }) {
  const lefts = q.match_left ?? [];
  const rights = q.choices ?? [];
  const [picks, setPicks] = useState<string[]>(() => lefts.map(() => ""));
  const [active, setActive] = useState<number | null>(0);
  const filled = picks.filter(Boolean).length;
  const textOf = (id: string) => rights.find((r) => r.choice_id === id)?.text ?? id;

  function choose(rightId: string) {
    if (active === null) return;
    const next = picks.map((p, j) => (j === active ? rightId : p === rightId ? "" : p));
    setPicks(next);
    // Move on to the next empty item (after this one, then from the top).
    const after = next.findIndex((p, j) => j > active && !p);
    const first = next.findIndex((p) => !p);
    setActive(after >= 0 ? after : first >= 0 ? first : null);
  }

  return (
    <div className="flex flex-1 flex-col">
      {header}
      <p className="mb-3 text-sm text-gold">Tap an item, then tap its match below. Tap a matched item to change it.</p>
      <ol className="space-y-2">
        {lefts.map((l, i) => {
          const pick = picks[i];
          const color = PAIR_COLORS[i % PAIR_COLORS.length];
          const on = active === i;
          return (
            <li key={i}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => setActive(i)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActive(i)}
                className={cx("rounded-2xl border-2 p-3 transition", on ? "border-fg bg-fg/5" : pick ? "" : "border-line bg-panel")}
                style={pick && !on ? { borderColor: color, backgroundColor: `${color}1a` } : undefined}
              >
                <span className="flex items-baseline gap-2">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-sm font-bold text-ink tabular" style={{ backgroundColor: pick || on ? color : "#3f3f46" }}>
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 break-words text-lg font-semibold leading-snug">{l}</span>
                </span>
                <span className="mt-2 flex items-center gap-2 pl-9">
                  {pick ? (
                    <>
                      <span className="min-w-0 flex-1 break-words text-lg font-bold" style={{ color }}>→ {textOf(pick)}</span>
                      <button
                        type="button"
                        aria-label="Clear this match"
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted hover:text-fg"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPicks((ps) => ps.map((p, j) => (j === i ? "" : p)));
                          setActive(i);
                        }}
                      >
                        ✕
                      </button>
                    </>
                  ) : (
                    <span className={cx("text-sm", on ? "text-fg" : "text-muted")}>{on ? "Now tap its match below ↓" : "Tap to match"}</span>
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      {/* Tray of matches: stays at the bottom of the screen while scrolling. */}
      <div className="sticky bottom-0 -mx-4 mt-4 border-t border-line bg-ink/95 px-4 pb-4 pt-3 backdrop-blur">
        <p className="mb-2 text-xs text-muted">
          {active !== null ? (
            <>
              Match for <b className="text-fg">{active + 1}. {lefts[active]}</b>
            </>
          ) : (
            "All matched. Tap an item above to change it."
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {rights.map((r) => {
            const usedBy = picks.indexOf(r.choice_id);
            const color = usedBy >= 0 ? PAIR_COLORS[usedBy % PAIR_COLORS.length] : null;
            return (
              <button
                key={r.choice_id}
                type="button"
                disabled={active === null}
                onClick={() => choose(r.choice_id)}
                className={cx(
                  "flex min-h-11 items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-left font-semibold transition active:scale-95",
                  color ? "opacity-60" : "border-line bg-panel",
                  active === null && !color && "opacity-40",
                )}
                style={color ? { borderColor: color, backgroundColor: `${color}1a` } : undefined}
              >
                {color ? (
                  <span className="grid h-5 w-5 place-items-center rounded text-[11px] font-bold text-ink tabular" style={{ backgroundColor: color }}>
                    {usedBy + 1}
                  </span>
                ) : null}
                <span className="break-words">{r.text}</span>
              </button>
            );
          })}
        </div>
        <Button size="lg" className="mt-3 w-full" disabled={filled === 0} loading={sending} onClick={() => onSubmit(picks)}>
          Submit {filled} of {lefts.length} matches
        </Button>
      </div>
    </div>
  );
}
