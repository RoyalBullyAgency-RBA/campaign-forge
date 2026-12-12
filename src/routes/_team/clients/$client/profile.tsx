import { createFileRoute, useHydrated, useRouter } from "@tanstack/react-router";
import { AlertCircle, Pencil } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { saveBusiness, type ClientProfile } from "@/functions/clients";
import { clientPeople } from "@/functions/people";
import { clientObjects } from "@/functions/reference-objects";
import {
  DOUBT_LENGTH,
  FACT_KEYS,
  FACT_LENGTH,
  type BusinessChanges,
  type Doubt,
  type Doubts,
  type FactKey,
} from "@/lib/business-facts";
import { APP_NAME } from "@/lib/app-name";
import { now } from "@/lib/clock";
import { doubtText, FACT_LABEL } from "@/lib/clients";
import { showError } from "@/lib/show-error";
import { cn } from "@/lib/utils";
import { ActionForm } from "@/ui/action";
import { BrandCard } from "@/ui/brand";
import { ClientHeading } from "@/ui/client-parts";
import { Panel, SettingRow } from "@/ui/page";
import { NEW_PERSON, PeopleSection } from "@/ui/people";
import { NEW_OBJECT, ObjectsSection } from "@/ui/reference-objects";

/** The Profile's cards that aren't a person's or an object's. */
const NAMED_CARD = z.enum(["business", "brand", NEW_PERSON, NEW_OBJECT]);
/**
 * The Profile's cards a person opens to change: Business, Brand, a new person's or object's, or a
 * person's or an object's, by its id. One is open at a time.
 */
const CARD = z.union([NAMED_CARD, z.uuid()]);
type Card = z.infer<typeof CARD>;

// One client's Profile: whether it's ready for content, its business facts, any of which can be
// marked Not sure with a note and a source, its Brand: its logos and colours, its People, each
// with photos and a voice, and its Reference objects, each with photos and no voice.
// `?edit=business` opens the Business card, as the Dashboard's "Add details" does.
export const Route = createFileRoute("/_team/clients/$client/profile")({
  validateSearch: z.object({ edit: CARD.optional().catch(undefined) }),
  // The photos this tab already holds a link to are read without a new one, so a save that leaves
  // them as they were doesn't download them again (src/lib/photo-links.ts).
  loader: async ({ context, params }) => {
    if (!context.page || !context.who.signedIn) return { people: [], objects: [] };
    const scope = { user: context.who.id, client: params.client };
    const at = now();
    const read = { client: params.client, held: context.photoLinks.held(scope, at) };
    const [people, objects] = await Promise.all([
      clientPeople({ data: read }),
      clientObjects({ data: read }),
    ]);
    return {
      people: context.photoLinks.linked(scope, people, at),
      objects: context.photoLinks.linked(scope, objects, at),
    };
  },
  head: ({ match }) => ({
    meta: [
      { title: `${match.context.page ? `${match.context.page.client.name} · ` : ""}${APP_NAME}` },
    ],
  }),
  component: Profile,
});

/**
 * Which card is open, and opening or closing one. The address holds it, so a link opens one.
 * Only a card the Profile shows can be open: an address naming a person or an object the client
 * doesn't have, such as one a teammate removed, opens nothing, and the address is put back to
 * nothing open.
 */
function useOpenCard() {
  const asked = Route.useSearch().edit ?? null;
  const { people, objects } = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const show = (card: Card | null) =>
    navigate({ search: card ? { edit: card } : {}, replace: true, resetScroll: false });
  const shown =
    asked === null ||
    NAMED_CARD.safeParse(asked).success ||
    people.some((person) => person.id === asked) ||
    objects.some((object) => object.id === asked);
  const open = shown ? asked : null;
  useEffect(() => {
    if (!shown) void show(null);
  });
  return { open, show };
}

/**
 * Keeps the links to the photos the page shows, for the next read to reuse: those of a page the
 * server rendered too, which this tab's loader didn't read.
 */
function useKeptLinks() {
  const { who, photoLinks } = Route.useRouteContext();
  const { client } = Route.useParams();
  const { people, objects } = Route.useLoaderData();
  const user = who.signedIn ? who.id : null;
  useEffect(() => {
    if (user === null) return;
    const shown = [...people, ...objects].flatMap((thing) => thing.photos);
    photoLinks.keep({ user, client }, shown, now());
  }, [photoLinks, user, client, people, objects]);
}

/**
 * Reads the Profile again, for new links, once a link to a photo the page shows runs into the hour
 * kept spare, so a tab left open for a day doesn't open an editor on a photo whose link ran out:
 * then, or as soon as the person comes back to the tab, as a computer that slept fires no timer.
 */
function useRenewedLinks() {
  const router = useRouter();
  const { who, photoLinks } = Route.useRouteContext();
  const { client } = Route.useParams();
  const { people, objects } = Route.useLoaderData();
  const user = who.signedIn ? who.id : null;
  useEffect(() => {
    if (user === null) return;
    const at = photoLinks.renewAt({ user, client });
    if (at === null) return;
    let asked = false;
    const renew = () => {
      if (asked || now() < at) return;
      asked = true;
      void router.invalidate();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") renew();
    };
    const timer = setTimeout(renew, Math.max(0, at.getTime() - now().getTime()));
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", renew);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", renew);
    };
  }, [router, photoLinks, user, client, people, objects]);
}

function Profile() {
  const { page } = Route.useRouteContext();
  const { people, objects } = Route.useLoaderData();
  const { open, show } = useOpenCard();
  useKeptLinks();
  useRenewedLinks();
  // Only a teammate sees a client's page, and the client's route found it for them.
  if (!page) return null;
  const { client, readAt } = page;
  return (
    <>
      <ClientHeading client={client} readAt={readAt} />
      <div className="max-w-[56rem] space-y-8">
        <Business client={client} />
        <BrandCard client={client} open={open} show={show} />
        <PeopleSection
          client={client}
          people={people}
          open={open}
          show={(card) => show(card === null ? null : CARD.parse(card))}
        />
        <ObjectsSection
          client={client}
          objects={objects}
          open={open}
          show={(card) => show(card === null ? null : CARD.parse(card))}
        />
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

/** A fact as it's held, or that it's not added yet: marked when content needs it, or Not sure. */
function Fact({
  value,
  needed,
  doubt,
}: {
  value: string | null;
  needed?: boolean;
  doubt?: Doubt | undefined;
}) {
  const box = "w-full rounded-md border px-3 py-1.5 text-sm";
  if (value && doubt) return <DoubtedFact value={value} doubt={doubt} className={box} />;
  if (value) {
    return (
      <div className={cn(box, "flex items-center gap-2 bg-background font-medium")}>
        <p className="min-w-0 flex-1 break-words">{value}</p>
      </div>
    );
  }
  if (needed) {
    return (
      <p className={cn(box, "border-dashed border-amber-400/60 text-amber-300")}>
        Needed. Not added yet.
      </p>
    );
  }
  return <p className={cn(box, "border-dashed text-muted-foreground")}>Not added</p>;
}

/**
 * A fact marked Not sure: hovering or focusing anywhere on its box shows its note and its source,
 * and says when either wasn't given.
 */
function DoubtedFact({
  value,
  doubt,
  className,
}: {
  value: string;
  doubt: Doubt;
  className: string;
}) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={`${value}. ${doubtText(doubt)}`}
            className={cn(
              className,
              "flex cursor-default items-center gap-2 border-amber-400/70 bg-background text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
            )}
          >
            <span className="min-w-0 flex-1 break-words">{value}</span>
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-300" aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent
          side="top"
          align="end"
          className="max-w-xs space-y-0.5 border bg-popover px-3 py-2 text-sm text-popover-foreground"
        >
          <p className="text-xs font-medium text-amber-300">Not sure</p>
          <p className="font-medium">{doubt.note.trim() || "No note added."}</p>
          <p>
            <span className="text-muted-foreground">Source:</span>{" "}
            {doubt.source.trim() || "not given"}
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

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
    label: FACT_LABEL.businessName,
    description: "Spelled exactly as content should write it.",
    needed: true,
    placeholder: (client) => client.name,
  },
  {
    key: "phone",
    label: FACT_LABEL.phone,
    needed: true,
    type: "tel",
    placeholder: () => "(217) 555-0100",
  },
  {
    key: "email",
    label: FACT_LABEL.email,
    type: "email",
    placeholder: () => "office@yourbusiness.com",
  },
  {
    key: "website",
    label: FACT_LABEL.website,
    placeholder: () => "yourbusiness.com",
  },
  {
    key: "address",
    label: FACT_LABEL.address,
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

const heldDoubts = (client: ClientProfile): Doubts =>
  Object.fromEntries(client.doubts.map(({ fact, note, source }) => [fact, { note, source }]));

/** Whether two sets of marks differ, as they'd be saved: without the spaces around a note. */
const sameDoubts = (a: Doubts, b: Doubts): boolean =>
  FACT_KEYS.every((fact) => {
    const one = a[fact];
    const other = b[fact];
    if (!one || !other) return one === other;
    return one.note.trim() === other.note.trim() && one.source.trim() === other.source.trim();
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
            <Fact
              value={held(client)[fact.key] || null}
              needed={fact.needed === true}
              doubt={heldDoubts(client)[fact.key]}
            />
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
  const [opened] = useState(() => ({
    facts: held(client),
    doubts: heldDoubts(client),
    version: client.version,
  }));
  const [facts, setFacts] = useState(opened.facts);
  const [doubts, setDoubts] = useState(opened.doubts);
  // Only what was changed is saved, so a fact left alone stays exactly as it was saved.
  const changes: BusinessChanges = Object.fromEntries(
    FACTS.filter((fact) => facts[fact.key].trim() !== opened.facts[fact.key]).map((fact) => [
      fact.key,
      facts[fact.key],
    ]),
  );
  // Only a fact the client has can be in doubt: a mark on one left blank goes with it.
  const kept: Doubts = Object.fromEntries(
    FACT_KEYS.flatMap((fact) => {
      const marked = doubts[fact];
      return marked && facts[fact].trim() !== "" ? [[fact, marked]] : [];
    }),
  );
  const doubtsChanged = !sameDoubts(kept, opened.doubts);
  const changed = Object.keys(changes).length > 0 || doubtsChanged;

  const doubt = (key: FactKey, to: Doubt | undefined) => {
    const { [key]: _was, ...rest } = doubts;
    setDoubts(to ? { ...rest, [key]: to } : rest);
  };

  const save = async () => {
    const saved = await saveBusiness({
      data: {
        id: client.id,
        version: opened.version,
        changes,
        ...(doubtsChanged && { doubts: kept }),
      },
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
          const marked = doubts[fact.key];
          // A blank fact can't be in doubt: a mark is only kept on a fact with a value.
          const blank = facts[fact.key].trim() === "";
          return (
            <SettingRow
              key={fact.key}
              htmlFor={id}
              label={<FactLabel optional={!fact.needed}>{fact.label}</FactLabel>}
              description={fact.description}
            >
              <div className="w-full space-y-2 md:max-w-[32rem]">
                <div className="flex items-center gap-2">
                  <Input
                    id={id}
                    type={fact.type ?? "text"}
                    className={cn("h-9 min-w-0 flex-1", marked && "border-amber-400/70")}
                    // The client's details, not the person's own: no browser fills them in.
                    autoComplete="off"
                    maxLength={FACT_LENGTH[fact.key]}
                    placeholder={fact.placeholder(client)}
                    disabled={!ready}
                    value={facts[fact.key]}
                    onChange={(event) => setFacts({ ...facts, [fact.key]: event.target.value })}
                  />
                  {marked ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Not sure: take the mark off"
                      className="h-9 shrink-0 border-amber-400/60 bg-amber-400/10 text-amber-300 hover:bg-amber-400/20 hover:text-amber-200"
                      disabled={!ready}
                      onClick={() => doubt(fact.key, undefined)}
                    >
                      <AlertCircle aria-hidden />
                      Not sure
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Mark not sure"
                      title={blank ? "Add it first to mark it not sure" : "Mark not sure"}
                      className="h-9 w-9 shrink-0 text-muted-foreground"
                      disabled={!ready || blank}
                      onClick={() => doubt(fact.key, { note: "", source: "" })}
                    >
                      <AlertCircle aria-hidden />
                    </Button>
                  )}
                </div>
                {marked && (
                  <div
                    role="group"
                    aria-label={`${fact.label}: not sure`}
                    className="grid gap-2 border-l-2 border-amber-400/70 pl-3 sm:grid-cols-2"
                  >
                    <Input
                      aria-label="Not sure: note"
                      className="h-9"
                      autoComplete="off"
                      maxLength={DOUBT_LENGTH}
                      placeholder="What's in doubt"
                      disabled={!ready}
                      value={marked.note}
                      onChange={(event) => doubt(fact.key, { ...marked, note: event.target.value })}
                    />
                    <Input
                      aria-label="Not sure: source"
                      className="h-9"
                      autoComplete="off"
                      maxLength={DOUBT_LENGTH}
                      placeholder="Where it came from"
                      disabled={!ready}
                      value={marked.source}
                      onChange={(event) =>
                        doubt(fact.key, { ...marked, source: event.target.value })
                      }
                    />
                    {blank && (
                      <p className="text-[0.8125rem] leading-5 text-amber-300 sm:col-span-2">
                        A fact needs a value to be marked not sure. Without one, this mark goes when
                        you save.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </SettingRow>
          );
        })}
      </Panel>
    </ActionForm>
  );
}
