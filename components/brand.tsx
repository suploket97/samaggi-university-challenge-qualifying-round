// Poster theme: the crest and the strip of geometric shapes from the event poster.
// Decoration only. Replace public/brand/crest.png with the graphics team's file (same name).

type Shape = "bowl" | "dome" | "stripe" | "q1" | "q2" | "q3" | "q4" | "disc" | "star" | "arch";

const SEQUENCE: [Shape, "sand" | "navy"][] = [
  ["bowl", "sand"], ["dome", "navy"], ["stripe", "sand"], ["q1", "navy"], ["disc", "sand"], ["star", "navy"], ["q3", "sand"], ["arch", "navy"],
  ["bowl", "sand"], ["stripe", "navy"], ["q2", "sand"], ["disc", "navy"], ["star", "sand"], ["q4", "navy"], ["dome", "sand"], ["stripe", "sand"],
];

const COLOURS = {
  paper: { sand: "#e9e5da", navy: "#0b2d4a", ground: "#fbfaf7" },
  navy: { sand: "#e9e5da", navy: "#3b5874", ground: "#0b2d4a" },
};

function Tile({ shape, colour, ground, size }: { shape: Shape; colour: string; ground: string; size: number }) {
  const box = { width: size, height: size, flexShrink: 0 } as const;
  const half = size / 2;
  switch (shape) {
    case "bowl":
      return <span style={{ ...box, background: colour, borderRadius: `0 0 ${half}px ${half}px` }} />;
    case "dome":
      return (
        <span style={{ ...box, display: "flex", alignItems: "flex-end" }}>
          <span style={{ width: size, height: half, background: colour, borderRadius: `${half}px ${half}px 0 0` }} />
        </span>
      );
    case "arch":
      return <span style={{ ...box, background: colour, borderRadius: `${half}px ${half}px 0 0` }} />;
    case "q1":
      return <span style={{ ...box, background: colour, borderRadius: `0 ${size}px 0 0` }} />;
    case "q2":
      return <span style={{ ...box, background: colour, borderRadius: `${size}px 0 0 0` }} />;
    case "q3":
      return <span style={{ ...box, background: colour, borderRadius: `0 0 0 ${size}px` }} />;
    case "q4":
      return <span style={{ ...box, background: colour, borderRadius: `0 0 ${size}px 0` }} />;
    case "disc":
      return <span style={{ ...box, background: colour, borderRadius: "50%" }} />;
    case "stripe": {
      const w = Math.max(5, Math.round(size / 11));
      return <span style={{ ...box, background: `repeating-linear-gradient(135deg, ${colour} 0 ${w}px, ${ground} ${w}px ${w * 2}px)` }} />;
    }
    case "star":
      return (
        <span style={{ ...box, display: "grid", placeItems: "center" }}>
          <svg width={size * 0.7} height={size * 0.7} viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z" fill={colour} />
          </svg>
        </span>
      );
  }
}

/** A row of poster shapes. It is clipped to its container, so `count` only needs to be large enough. */
export function ShapeBand({ size = 64, on = "paper", start = 0, count = 40, className }: { size?: number; on?: "paper" | "navy"; start?: number; count?: number; className?: string }) {
  const c = COLOURS[on];
  return (
    <div aria-hidden="true" className={["shape-band", className].filter(Boolean).join(" ")} style={{ height: size }}>
      {Array.from({ length: count }, (_, i) => {
        const [shape, tone] = SEQUENCE[(i + start) % SEQUENCE.length];
        return <Tile key={i} shape={shape} colour={c[tone]} ground={c.ground} size={size} />;
      })}
    </div>
  );
}

/** The event crest. */
export function Crest({ size = 48, className }: { size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brand/crest.png" alt="Samaggi Samagom University Challenge" width={size} height={size} className={className} style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} />;
}
