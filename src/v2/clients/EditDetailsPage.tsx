import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/v2/components/Page";
import { ErrorMessage } from "@/v2/components/States";
import {
  clientIssues,
  displayName,
  prepareImage,
  tabFrom,
  TABS,
  toInput,
  useUpdateClient,
  type ClientImage,
  type ClientInput,
  type DataError,
  type Field,
  type FieldKey,
  type Issue,
} from "@/v2/data";
import { useRouteClient } from "@/v2/layout/useRouteClient";
import { useLeaveGuard } from "@/v2/leave-guard/useLeaveGuard";
import { DetailTabs } from "./DetailTabs";
import { FacadePhonesField, TextListField } from "./ListFields";
import { ImagesField } from "./ImagesField";
import { TextField } from "./TextField";

/** One of a list field, in words. */
const ONE: Partial<Record<FieldKey, string>> = {
  services: "service",
  cities: "city",
  offers: "offer",
  colors: "color",
  ownerPhotos: "reference photo",
  logos: "logo",
  referenceImages: "reference image",
};

const domId = (key: FieldKey, index?: number) =>
  index === undefined ? `field-${key}` : `field-${key}-${index}`;

/** What a draft would save, to tell whether anything changed: a blank row changes nothing. */
function fingerprint(input: ClientInput): string {
  const list = (items: string[]) => items.filter((item) => item.trim());
  return JSON.stringify({
    ...input,
    facadePhones: input.facadePhones.filter((row) => row.platform.trim() || row.phone.trim()),
    services: list(input.services),
    cities: list(input.cities),
    offers: list(input.offers),
    colors: list(input.colors),
  });
}

export default function EditDetailsPage() {
  const client = useRouteClient();
  const [search] = useSearchParams();
  const tab = tabFrom(search.get("tab"));
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const update = useUpdateClient();

  // Copied once, so a refresh of the client doesn't overwrite typing.
  const [initial] = useState(() => toInput(client));
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  // How many files are being checked, and why others were refused. Kept here to outlast the tab.
  const [checking, setChecking] = useState(0);
  const [refused, setRefused] = useState<Partial<Record<FieldKey, string[]>>>({});
  const [goTo, setGoTo] = useState<Issue | null>(null);

  const before = useMemo(() => fingerprint(initial), [initial]);
  const dirty = fingerprint(draft) !== before;
  // The form's own tabs keep the typing.
  const release = useLeaveGuard(dirty || checking > 0, { allow: (to) => to.pathname === pathname });

  const issues = clientIssues(draft);
  // A problem shows once the person has moved on from the field, or tried to save.
  const problem = (key: FieldKey, index?: number) =>
    tried || left.has(domId(key, index))
      ? issues.find((issue) => issue.field === key && issue.index === index)?.message
      : undefined;
  const leave = (key: FieldKey, index?: number) => {
    // Later, so the message doesn't move the button being pressed out from under the pointer.
    window.setTimeout(() => setLeft((ids) => new Set(ids).add(domId(key, index))), 200);
  };

  const change = <K extends FieldKey>(key: K, value: ClientInput[K]) =>
    setDraft((now) => ({ ...now, [key]: value }));

  const choose = async (key: FieldKey, files: File[], replacing?: string) => {
    setChecking((now) => now + 1);
    setRefused((now) => ({ ...now, [key]: [] }));
    const results = await Promise.allSettled(files.map(prepareImage));
    const images: ClientImage[] = [];
    const reasons: string[] = [];
    for (const result of results) {
      if (result.status === "fulfilled") images.push(result.value);
      else reasons.push((result.reason as DataError).message);
    }
    setDraft((now) => {
      const before = now[key] as ClientImage[];
      return {
        ...now,
        [key]: replacing
          ? before.map((image) => (image.id === replacing ? (images[0] ?? image) : image))
          : [...before, ...images],
      };
    });
    setRefused((now) => ({ ...now, [key]: reasons }));
    setChecking((now) => now - 1);
  };

  const detailsPath = `/v2/clients/${client.id}/details?tab=${tab.key}`;

  const show = (issue: Issue) => {
    const owner = TABS.find(({ fields }) => fields.some(({ key }) => key === issue.field));
    if (owner && owner.key !== tab.key) navigate(`?tab=${owner.key}`);
    setGoTo(issue);
  };

  // Runs again when the tab has changed, which is when the field is there to go to.
  useEffect(() => {
    const field =
      goTo &&
      (document.getElementById(domId(goTo.field, goTo.index)) ??
      document.getElementById(`${domId(goTo.field)}-add`));
    if (!field) return;
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: "center" });
    setGoTo(null);
  }, [goTo, tab.key]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (update.isPending || checking) return;
    setTried(true);
    if (issues.length) {
      update.reset();
      show(issues[0]);
      return;
    }
    try {
      await update.mutateAsync({ id: client.id, input: draft });
      release();
      navigate(detailsPath);
    } catch (error) {
      // update.error is shown below, and the draft stays.
      const [issue] = (error as DataError).issues ?? [];
      if (issue) show(issue);
    }
  };

  const editor = (field: Field) => {
    const { key, shape } = field;
    const id = domId(key);
    switch (shape) {
      case "facadePhones":
        return (
          <FacadePhonesField
            id={id}
            field={field}
            value={draft.facadePhones}
            onChange={(rows) => change("facadePhones", rows)}
          />
        );
      case "textList":
      case "colorList":
        return (
          <TextListField
            id={id}
            field={field}
            one={ONE[key] ?? "row"}
            swatches={shape === "colorList"}
            value={draft[key] as string[]}
            onChange={(rows) => change(key, rows)}
            problem={(index) => problem(key, index)}
            onLeave={(index) => leave(key, index)}
          />
        );
      case "images":
      case "namedImages":
        return (
          <ImagesField
            id={id}
            field={field}
            one={ONE[key] ?? "image"}
            value={draft[key] as ClientImage[]}
            onChange={(images) => change(key, images)}
            onChoose={(files, replacing) => void choose(key, files, replacing)}
            problems={[
              ...(refused[key] ?? []),
              ...(update.error?.issues ?? [])
                .filter((issue) => issue.field === key)
                .map((issue) => issue.message),
            ]}
          />
        );
      default:
        return (
          <TextField
            id={id}
            label={field.label}
            help={field.help}
            neverDisplayed={field.neverDisplayed}
            long={shape === "longText"}
            type={shape === "phone" ? "tel" : "text"}
            inputMode={shape === "email" ? "email" : shape === "link" ? "url" : undefined}
            value={draft[key] as string}
            onChange={(text) => change(key, text)}
            // A name is only asked for on saving: the other one may come next.
            onBlur={key === "legalName" ? undefined : () => leave(key)}
            error={problem(key)}
          />
        );
    }
  };

  return (
    <>
      <PageHeader
        title="Edit details"
        documentTitle={`${tab.label} | Edit details | ${displayName(client)}`}
      />
      <DetailTabs current={tab} />
      <form noValidate onSubmit={(event) => void save(event)}>
        <div className="grid max-w-2xl grid-cols-1 gap-5 pb-8 [&_:is(input,textarea,button)]:scroll-mb-28 [&_:is(input,textarea,button)]:scroll-mt-36">
          {tab.fields.map((field) => (
            <div key={field.key} className="min-w-0">
              {editor(field)}
            </div>
          ))}
        </div>
        <div className="sticky bottom-0 z-10 -mx-4 border-t bg-background px-4 py-3 md:mx-0 md:px-0">
          <div className="grid max-w-2xl grid-cols-1 gap-3">
            {update.isError && <ErrorMessage error={update.error} />}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={update.isPending || checking > 0}>
                Save client
              </Button>
              <Button type="button" variant="outline" onClick={() => navigate(detailsPath)}>
                Cancel
              </Button>
              {checking > 0 && (
                <span role="status" className="text-sm text-muted-foreground">
                  Adding images…
                </span>
              )}
            </div>
          </div>
        </div>
      </form>
    </>
  );
}
