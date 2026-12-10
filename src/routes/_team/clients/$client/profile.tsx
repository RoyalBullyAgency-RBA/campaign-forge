import { createFileRoute, notFound } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { clientProfile, type ClientProfile } from "@/functions/clients";
import { APP_NAME } from "@/lib/app-name";
import { formatDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { editedAgo } from "@/lib/clients";
import { ClientMark, ReadyBadge } from "@/ui/client-parts";
import { useTimeZone } from "@/ui/me-context";
import { HELP, Panel, SettingRow } from "@/ui/page";

// One client's Profile: whether it's ready for content, and its business facts.
export const Route = createFileRoute("/_team/clients/$client/profile")({
  loader: async ({ params }) => {
    const page = await clientProfile({ data: { id: params.client } });
    if (!page) noSuchClient();
    return page;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData ? `${loaderData.client.name} · ` : ""}${APP_NAME}` }],
  }),
  component: Profile,
});

/** Shows the page for an address with nothing at it, in place of this one. */
function noSuchClient(): never {
  notFound({ throw: true });
  throw new Error("notFound() throws when it's asked to.");
}

function Profile() {
  const { client, readAt } = Route.useLoaderData();
  const timeZone = useTimeZone();
  return (
    <>
      <div className="flex items-start gap-3 pb-6">
        <ClientMark client={client} size="lg" />
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-semibold leading-7 tracking-tight">
            <span className="min-w-0 truncate">{client.name}</span>
            <ReadyBadge client={client} />
          </h1>
          <p className={cn(HELP, "mt-0.5")}>
            Added {formatDay(new Date(client.addedAt), timeZone)} · Last edited{" "}
            {editedAgo(client, readAt, timeZone)}
          </p>
        </div>
      </div>
      <div className="max-w-[56rem]">
        <Business client={client} />
      </div>
    </>
  );
}

/** A fact's label, with "optional" after it when content can go without it. */
function FactLabel({ children, optional }: { children: string; optional?: boolean }) {
  return (
    <>
      {children}
      {optional && (
        <span className="ml-1.5 text-xs font-normal text-muted-foreground">optional</span>
      )}
    </>
  );
}

/** A fact as it's held, or that it's not added yet: marked when content needs it. */
function Fact({ value, needed }: { value: string | null; needed?: boolean }) {
  const box = "w-full rounded-md border px-3 py-1.5 text-sm";
  if (value) return <p className={cn(box, "bg-background")}>{value}</p>;
  if (needed) {
    return (
      <p className={cn(box, "border-dashed border-amber-400/60 text-amber-300")}>
        Needed. Not added yet.
      </p>
    );
  }
  return <p className={cn(box, "border-dashed text-muted-foreground")}>Not added</p>;
}

function Business({ client }: { client: ClientProfile }) {
  const facts: { key: string; label: ReactNode; description?: string; value: ReactNode }[] = [
    {
      key: "name",
      label: <FactLabel>Business name</FactLabel>,
      description: "Spelled exactly as content should write it.",
      value: <Fact value={client.businessName} needed />,
    },
    {
      key: "phone",
      label: <FactLabel>Phone</FactLabel>,
      value: <Fact value={client.phone} needed />,
    },
    {
      key: "email",
      label: <FactLabel optional>Email</FactLabel>,
      value: <Fact value={client.email} />,
    },
    {
      key: "website",
      label: <FactLabel optional>Website</FactLabel>,
      value: <Fact value={client.website} />,
    },
    {
      key: "address",
      label: <FactLabel optional>Address</FactLabel>,
      value: <Fact value={client.address} />,
    },
  ];
  return (
    <Panel
      title="Business"
      description="How customers reach the business. Services, offers and cities served are left to each reel's copy."
    >
      {facts.map((fact) => (
        <SettingRow key={fact.key} label={fact.label} description={fact.description}>
          <div className="w-full md:max-w-[32rem]">{fact.value}</div>
        </SettingRow>
      ))}
    </Panel>
  );
}
