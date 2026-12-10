import { createFileRoute, notFound, useHydrated, useRouter } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clientProfile, FACT_LENGTH, saveBusiness, type ClientProfile } from "@/functions/clients";
import { APP_NAME } from "@/lib/app-name";
import { editedAgo } from "@/lib/clients";
import { showError } from "@/lib/show-error";
import { formatDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { ActionForm } from "@/ui/action";
import { ClientMark, ReadyBadge } from "@/ui/client-parts";
import { useTimeZone } from "@/ui/me-context";
import { HELP, Panel, SettingRow } from "@/ui/page";

/** The Profile's cards a person opens to change. One is open at a time. */
const CARDS = ["business"] as const;
type Card = (typeof CARDS)[number];

// One client's Profile: whether it's ready for content, and its business facts. `?edit=business`
// opens the Business card, as the Dashboard's "Add details" does.
export const Route = createFileRoute("/_team/clients/$client/profile")({
  validateSearch: z.object({ edit: z.enum(CARDS).optional().catch(undefined) }),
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

/** Which card is open, and opening or closing one. The address holds it, so a link opens one. */
function useOpenCard() {
  const open = Route.useSearch().edit ?? null;
  const navigate = Route.useNavigate();
  const show = (card: Card | null) =>
    navigate({ search: card ? { edit: card } : {}, replace: true, resetScroll: false });
  return { open, show };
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
  if (value) return <p className={cn(box, "bg-background font-medium")}>{value}</p>;
  if (needed) {
    return (
      <p className={cn(box, "border-dashed border-amber-400/60 text-amber-300")}>
        Needed. Not added yet.
      </p>
    );
  }
  return <p className={cn(box, "border-dashed text-muted-foreground")}>Not added</p>;
}

type FactKey = keyof typeof FACT_LENGTH;

/** The Business card's facts, in the order it shows them. */
const FACTS: {
  key: FactKey;
  label: string;
  description?: string;
  /** Content needs it before the client is ready. */
  needed?: boolean;
  type?: "email" | "tel";
  placeholder: (client: ClientProfile) => string;
}[] = [
  {
    key: "businessName",
    label: "Business name",
    description: "Spelled exactly as content should write it.",
    needed: true,
    placeholder: (client) => client.name,
  },
  {
    key: "phone",
    label: "Phone",
    needed: true,
    type: "tel",
    placeholder: () => "(217) 555-0100",
  },
  {
    key: "email",
    label: "Email",
    type: "email",
    placeholder: () => "office@yourbusiness.com",
  },
  {
    key: "website",
    label: "Website",
    placeholder: () => "yourbusiness.com",
  },
  {
    key: "address",
    label: "Address",
    placeholder: () => "1200 River Rd, Springfield, IL 62701",
  },
];

type Facts = Record<FactKey, string>;

const held = (client: ClientProfile): Facts => ({
  businessName: client.businessName ?? "",
  phone: client.phone ?? "",
  email: client.email ?? "",
  website: client.website ?? "",
  address: client.address ?? "",
});

const BUSINESS = {
  title: "Business",
  description:
    "How customers reach the business. Services, offers and cities served are left to each reel's copy.",
};

function Business({ client }: { client: ClientProfile }) {
  const { open, show } = useOpenCard();
  if (open === "business") return <BusinessForm client={client} close={() => show(null)} />;
  return (
    <Panel
      {...BUSINESS}
      actions={
        // While another card is open, it's the only one being changed.
        open === null && (
          <Button variant="outline" size="sm" onClick={() => show("business")}>
            <Pencil aria-hidden />
            Edit
          </Button>
        )
      }
    >
      {FACTS.map((fact) => (
        <SettingRow
          key={fact.key}
          label={<FactLabel optional={!fact.needed}>{fact.label}</FactLabel>}
          description={fact.description}
        >
          <div className="w-full md:max-w-[32rem]">
            <Fact value={held(client)[fact.key] || null} needed={fact.needed === true} />
          </div>
        </SettingRow>
      ))}
    </Panel>
  );
}

/** The Business card, open: the facts as they're held, to change and save, or to leave as they were. */
function BusinessForm({ client, close }: { client: ClientProfile; close: () => unknown }) {
  const router = useRouter();
  const ready = useHydrated();
  // What was held when the card opened: a save is made over it, and Cancel goes back to it.
  const [opened] = useState(() => ({ facts: held(client), version: client.version }));
  const [facts, setFacts] = useState(opened.facts);
  const changed = FACTS.some((fact) => facts[fact.key].trim() !== opened.facts[fact.key]);

  const save = async () => {
    const saved = await saveBusiness({
      data: { id: client.id, version: opened.version, ...facts },
    });
    if (!saved.ok) {
      showError(saved.error);
      return;
    }
    // The frame and this page read the client again, so whether it's ready shows everywhere.
    await router.invalidate();
    await close();
    toast.success("Business saved");
  };

  return (
    <ActionForm onSubmit={save}>
      <Panel
        {...BUSINESS}
        actions={
          <>
            <Button type="button" variant="ghost" size="sm" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!changed}>
              Save business
            </Button>
          </>
        }
      >
        {FACTS.map((fact) => {
          const id = `business-${fact.key}`;
          return (
            <SettingRow
              key={fact.key}
              htmlFor={id}
              label={<FactLabel optional={!fact.needed}>{fact.label}</FactLabel>}
              description={fact.description}
            >
              <Input
                id={id}
                type={fact.type ?? "text"}
                className="h-9 w-full md:max-w-[32rem]"
                // The client's details, not the person's own: no browser fills them in.
                autoComplete="off"
                maxLength={FACT_LENGTH[fact.key]}
                placeholder={fact.placeholder(client)}
                disabled={!ready}
                value={facts[fact.key]}
                onChange={(event) => setFacts({ ...facts, [fact.key]: event.target.value })}
              />
            </SettingRow>
          );
        })}
      </Panel>
    </ActionForm>
  );
}
