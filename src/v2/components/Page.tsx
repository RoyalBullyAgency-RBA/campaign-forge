import { useEffect, type ReactNode } from "react";
import { APP_NAME } from "@/lib/brand";

type HeaderProps = {
  title: string;
  description?: ReactNode;
  /** Buttons, at the right on a wide screen. */
  actions?: ReactNode;
  /** The browser tab's words, when they should say more than the heading. */
  documentTitle?: string;
};

/** Every page starts with one: its heading, and the browser tab's title. */
export function PageHeader({ title, description, actions, documentTitle = title }: HeaderProps) {
  useEffect(() => {
    document.title = `${documentTitle} | ${APP_NAME}`;
    return () => {
      document.title = APP_NAME;
    };
  }, [documentTitle]);

  return (
    <header className="mb-8 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 max-w-full">
        <h1 className="break-words text-2xl font-semibold tracking-tight">{title}</h1>
        {description && (
          <div className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</div>
        )}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

type SectionProps = {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
};

/** A part of a page: its name on the left and its content on the right, stacked on a phone. */
export function Section({ title, description, action, children }: SectionProps) {
  return (
    <section
      aria-label={title}
      className="grid gap-x-10 gap-y-4 border-t py-7 first-of-type:border-t-0 first-of-type:pt-0 lg:grid-cols-[13rem_minmax(0,1fr)]"
    >
      <div className="min-w-0">
        <h2 className="text-base font-semibold">{title}</h2>
        {description && <div className="mt-1 text-sm text-muted-foreground">{description}</div>}
        {action && <div className="mt-3">{action}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** A boxed area, for a thing a person acts on as one, such as a row with its own buttons. */
export function Panel({ children }: { children: ReactNode }) {
  return <div className="min-w-0 rounded-md border bg-card p-4">{children}</div>;
}
