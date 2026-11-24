import type { ReactNode } from "react";
import { LogoOnBoth } from "@/v2/components/Logo";
import { NotAdded } from "@/v2/components/States";
import type { Client, ClientImage, FacadePhone, Field } from "@/v2/data";

const LINK =
  "inline-flex min-h-10 max-w-full items-center underline decoration-muted-foreground underline-offset-4 hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0";

function TextLink({ href, children }: { href: string; children: string }) {
  const web = /^https?:/i.test(href);
  return (
    <a href={href} className={LINK} {...(web && { target: "_blank", rel: "noopener noreferrer" })}>
      <span className="min-w-0 break-words">{children}</span>
    </a>
  );
}

const Phone = ({ children }: { children: string }) => (
  <TextLink href={`tel:${children.replace(/\s/g, "")}`}>{children}</TextLink>
);

/** What a client has in a field, to read. */
export function FieldValue({ client, field }: { client: Client; field: Field }) {
  const value = client[field.key];
  if (value.length === 0) return <NotAdded />;

  switch (field.shape) {
    case "email":
      return <TextLink href={`mailto:${value as string}`}>{value as string}</TextLink>;
    case "link":
      return <TextLink href={value as string}>{value as string}</TextLink>;
    case "phone":
      return <Phone>{value as string}</Phone>;
    case "longText":
      return <p className="max-w-prose whitespace-pre-wrap break-words">{value as string}</p>;
    case "facadePhones":
      return (
        <ul className="grid grid-cols-1 gap-3 sm:gap-2">
          {(value as FacadePhone[]).map((row) => (
            <li key={row.id} className="grid min-w-0 grid-cols-1 gap-x-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <span className="min-w-0 break-words text-muted-foreground">
                {row.platform || <NotAdded />}
              </span>
              <span className="min-w-0">
                {row.phone ? <Phone>{row.phone}</Phone> : <NotAdded />}
              </span>
            </li>
          ))}
        </ul>
      );
    case "textList":
      return (
        <ul className="grid grid-cols-1 gap-1.5">
          {(value as string[]).map((item, index) => (
            <li key={index} className="min-w-0 break-words">
              {item}
            </li>
          ))}
        </ul>
      );
    case "colorList":
      return (
        <ul className="flex flex-wrap gap-x-6 gap-y-3">
          {(value as string[]).map((color, index) => (
            <li key={index} className="flex items-center gap-2.5 tabular-nums">
              <span
                aria-hidden
                className="h-8 w-8 rounded-md border border-muted-foreground/60"
                style={{ backgroundColor: color }}
              />
              {color}
            </li>
          ))}
        </ul>
      );
    case "images":
    case "namedImages":
      return (
        <Pictures>
          {(value as ClientImage[]).map((image) => (
            <li key={image.id} className="min-w-0">
              {field.key === "logos" ? <LogoOnBoth image={image} /> : <Picture image={image} />}
              <p className="mt-2 break-words text-muted-foreground">{image.name || <NotAdded />}</p>
            </li>
          ))}
        </Pictures>
      );
    default:
      return <p className="break-words">{value as string}</p>;
  }
}

export function Pictures({ children }: { children: ReactNode }) {
  return <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2">{children}</ul>;
}

/** The whole picture, never cropped. */
export function Picture({ image }: { image: ClientImage }) {
  return (
    <span className="flex h-44 items-center justify-center overflow-hidden rounded-md border bg-secondary">
      <img src={image.url} alt={image.name} className="max-h-full max-w-full object-contain" />
    </span>
  );
}
