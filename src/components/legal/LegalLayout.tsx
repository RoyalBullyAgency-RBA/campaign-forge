import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useDocumentMeta } from "@/hooks/useDocumentMeta";
import { LegalFooter } from "./LegalFooter";
import { ArrowLeft } from "lucide-react";

export interface LegalSection {
  id: string;
  heading: string;
  /** Rendered as paragraphs / lists inside a <section>. */
  body: React.ReactNode;
}

interface LegalLayoutProps {
  title: string;
  metaDescription: string;
  intro?: React.ReactNode;
  effectiveDate?: string;
  sections: LegalSection[];
  /**
   * HTML comment reminder shown to app admins only.
   * The comment itself lives permanently in the JSX so business owners
   * can grep for placeholders.
   */
  ownerNotice?: string;
  /** Optional element rendered above the section list (e.g. deletion-status lookup). */
  extraTop?: React.ReactNode;
}

/**
 * Public legal page shell.
 * - No AppLayout sidebar / no ProtectedRoute.
 * - Works signed out and during maintenance mode.
 * - Provides branded header, back link, and shared footer.
 *
 * NOTE FOR BUSINESS OWNER:
 * This content is starter copy only. Replace every [Bracketed Placeholder]
 * and obtain legal review BEFORE Meta App Review or public launch.
 */
export function LegalLayout({
  title,
  metaDescription,
  intro,
  effectiveDate,
  sections,
  ownerNotice,
  extraTop,
}: LegalLayoutProps) {
  useDocumentMeta({ title: `${title} · Anchor Campaign Generator`, description: metaDescription });
  const { isAuthenticated, role } = useAuth();
  const backHref = isAuthenticated ? "/dashboard" : "/login";
  const backLabel = isAuthenticated ? "Back to dashboard" : "Back to sign in";

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="sticky top-0 z-40 h-16 border-b border-border bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-full max-w-3xl items-center justify-between px-4 lg:px-6">
          <Link
            to="/"
            aria-label="Anchor Campaign Generator home"
            className="flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            <img
              src="/anchor-logo.png"
              alt="Anchor"
              className="w-auto max-h-7 max-w-[160px] object-contain object-left"
            />
          </Link>
          <Link
            to={backHref}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:underline underline-offset-4"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{backLabel}</span>
            <span className="sm:hidden">Back</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-3xl px-4 py-10 lg:px-6 lg:py-14">
        <article className="prose-legal">
          <header className="mb-8 space-y-2">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              Anchor Campaign Generator
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">{title}</h1>
            {effectiveDate && (
              <p className="text-sm text-muted-foreground">
                Effective date: <span className="text-foreground">{effectiveDate}</span>
              </p>
            )}
          </header>

          {role === "admin" && ownerNotice && (
            <div
              role="note"
              className="mb-8 rounded-lg border border-warning/40 bg-warning/5 px-4 py-3 text-sm text-warning"
            >
              <strong className="font-semibold">Admin reminder:</strong> {ownerNotice}
            </div>
          )}

          {/*
            REMINDER FOR BUSINESS OWNER:
            Replace every [Bracketed Placeholder] below and obtain
            qualified legal review before Meta App Review or launch.
            The bracketed strings are intentionally verbatim so you can grep them.
          */}

          {intro && <div className="mb-8 space-y-4 text-base text-muted-foreground">{intro}</div>}

          {extraTop}


          <nav aria-label="On this page" className="mb-10 rounded-lg border border-border bg-card/50 p-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              On this page
            </p>
            <ol className="grid gap-1 sm:grid-cols-2 text-sm">
              {sections.map((s, i) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="text-muted-foreground hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:underline underline-offset-4"
                  >
                    {i + 1}. {s.heading}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="space-y-10">
            {sections.map((s, i) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-heading`} className="scroll-mt-20">
                <h2
                  id={`${s.id}-heading`}
                  className="mb-3 text-xl sm:text-2xl font-semibold tracking-tight text-foreground"
                >
                  {i + 1}. {s.heading}
                </h2>
                <div className="space-y-3 text-sm sm:text-base leading-relaxed text-muted-foreground [&_strong]:text-foreground [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:space-y-1.5">
                  {s.body}
                </div>
              </section>
            ))}
          </div>
        </article>
      </main>

      <div className="border-t border-border py-6 px-4">
        <LegalFooter />
      </div>
    </div>
  );
}
