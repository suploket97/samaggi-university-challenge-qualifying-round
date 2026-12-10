"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { Logo, cx } from "@/components/ui";
import { APP_VERSION } from "@/lib/version";

export function AdminShell({ children, title, actions, fill = false }: { children: React.ReactNode; title?: React.ReactNode; actions?: React.ReactNode; /** On a computer, fill the window exactly: the page itself never scrolls, long lists scroll inside their own box. */ fill?: boolean }) {
  const router = useRouter();
  const path = usePathname() ?? "";
  // The section you are in is underlined, as in the design.
  const link = (href: string, label: string, active: boolean) => (
    <Link href={href} className={cx("whitespace-nowrap border-b-2 pb-0.5 text-sm hover:text-ink", active ? "border-ink font-semibold text-ink" : "border-transparent text-ink/75")}>{label}</Link>
  );
  return (
    <div className={cx("min-h-dvh", fill && "lg:flex lg:h-dvh lg:flex-col lg:overflow-hidden")}>
      <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 bg-gold px-5 py-3 text-ink">
        <Link href="/admin"><Logo className="text-lg" onDark /></Link>
        {link("/admin", "Rooms", path === "/admin" || path.startsWith("/admin/room"))}
        {link("/admin/bank", "Question bank", path.startsWith("/admin/bank"))}
        {link("/admin/competitions", "Competition log", path.startsWith("/admin/competitions"))}
        <button
          className="ml-auto text-sm text-ink/75 hover:text-ink"
          onClick={async () => {
            await api("/api/admin/logout", { method: "POST" }).catch(() => {});
            router.refresh();
          }}
        >
          Log out
        </button>
      </nav>
      <div className={cx("mx-auto w-full max-w-7xl px-5 py-6", fill && "lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:py-5")}>
        {title || actions ? (
          <div className={cx("flex flex-wrap items-center justify-between gap-4", fill ? "mb-6 lg:mb-4" : "mb-6")}>
            <h1 className="font-headline text-3xl font-bold">{title}</h1>
            <div className="flex flex-wrap gap-2">{actions}</div>
          </div>
        ) : null}
        {children}
        <p className={cx("text-xs text-muted/60 tabular", fill ? "mt-12 lg:mt-2" : "mt-12")}>Version {APP_VERSION}</p>
      </div>
    </div>
  );
}
