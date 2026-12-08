import Link from "next/link";
import { Crest, ShapeBand } from "@/components/brand";

const cards = [
  { href: "/play", title: "Join a quiz", body: "On your phone. Enter the room code shown on the big screen.", cta: "Play", accent: "from-sand" },
  { href: "/stage", title: "Big screen", body: "For the projector or TV. Shows questions, timer and leaderboard.", cta: "Open stage", accent: "from-panel-2" },
  { href: "/admin", title: "Host", body: "Run the game, manage question packs and import from CSV or Excel.", cta: "Host login", accent: "from-panel-2" },
];

export default function Home() {
  // One screen, no scrolling: on a phone the cards stack compactly, on a laptop they sit in one row.
  return (
    <div className="flex min-h-dvh flex-col">
      <ShapeBand size={48} />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-5 py-6 md:py-8">
        <div className="flex items-center gap-4 md:gap-6">
          <Crest size={88} className="shrink-0" />
          <h1 className="font-headline text-3xl sm:text-4xl lg:text-6xl">
            <span className="block text-gold">Samaggi</span>
            <span className="block">University Challenge</span>
            <span className="mt-2 block font-sans text-sm font-bold uppercase tracking-[0.3em] text-muted md:text-lg">Qualifying Round</span>
          </h1>
        </div>
        <p className="mt-4 max-w-xl text-muted md:text-lg [@media(max-height:700px)]:hidden">Everyone plays the same question at the same time. Answers are sealed until the host reveals them.</p>
        <div className="mt-6 grid gap-3 md:mt-8 md:grid-cols-3 md:gap-4">
          {cards.map((c) => (
            <Link
              key={c.href}
              href={c.href}
              className={`group rounded-2xl border border-line bg-gradient-to-br ${c.accent} to-panel p-4 transition hover:-translate-y-1 hover:border-muted md:p-6`}
            >
              <h2 className="flex items-center justify-between gap-3 font-headline text-2xl md:text-3xl">
                {c.title}
                <span aria-hidden className="text-xl text-gold md:hidden">→</span>
              </h2>
              <p className="mt-1 text-sm text-muted md:mt-2 md:text-base">{c.body}</p>
              <span className="mt-6 hidden font-semibold text-gold group-hover:underline md:inline-block">{c.cta} →</span>
            </Link>
          ))}
        </div>
      </main>
      <ShapeBand size={48} start={8} />
    </div>
  );
}
