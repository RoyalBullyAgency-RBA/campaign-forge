import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { ClientLogo } from "@/v2/components/Logo";
import { Status } from "@/v2/components/States";
import { completeness, displayName, type Client, type TabCompleteness } from "@/v2/data";
import { FieldNames } from "./FieldNames";

/** One client on the Dashboard: its name, and what it's missing once asked for. */
export function ClientRow({ client }: { client: Client }) {
  const tabs = completeness(client).filter(({ missing }) => missing.length > 0);

  return (
    <li className="flex min-w-0 gap-3 py-4 first:pt-0">
      <ClientLogo client={client} />
      <div className="min-w-0 flex-1">
        <Link
          to={`/v2/clients/${client.id}`}
          className="inline-flex min-h-10 max-w-full items-center rounded-sm text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="min-w-0 break-words">{displayName(client)}</span>
        </Link>
        {tabs.length > 0 ? (
          <Missing name={displayName(client)} tabs={tabs} />
        ) : (
          <div className="flex min-h-10 items-center">
            <Status tone="good">Nothing missing</Status>
          </div>
        )}
      </div>
    </li>
  );
}

function Missing({ name, tabs }: { name: string; tabs: TabCompleteness[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const total = tabs.reduce((sum, { missing }) => sum + missing.length, 0);

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-sm text-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>
            {total} missing<span className="sr-only"> for {name}</span>
          </span>
          <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0", open && "rotate-180")} />
        </button>
        <span className="min-w-0 text-sm text-muted-foreground">
          {tabs.map(({ tab, missing }) => `${tab.label} ${missing.length}`).join(", ")}
        </span>
      </div>
      <dl id={id} hidden={!open} className="mt-2 space-y-3 pb-1">
        {tabs.map(({ tab, missing }) => (
          <div key={tab.key} className="grid gap-x-6 gap-y-1 sm:grid-cols-[9rem_minmax(0,1fr)]">
            <dt className="text-sm text-muted-foreground">{tab.label}</dt>
            <dd className="min-w-0">
              <FieldNames label={tab.label} fields={missing} />
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
