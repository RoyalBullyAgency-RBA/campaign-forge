import { cn } from "@/lib/utils";
import { displayName, type Client, type ClientImage } from "@/v2/data";

const SIZES = { sm: "h-7 w-7 text-xs", md: "h-10 w-10 text-sm", lg: "h-16 w-16 text-xl" };

/**
 * A client's first logo on a mid-gray plate, where light and dark logos both show, or its initial.
 * Decorative: the client's name is always beside it.
 */
export function ClientLogo({ client, size = "md" }: { client: Client; size?: keyof typeof SIZES }) {
  const logo = client.logos[0];
  return (
    <span
      aria-hidden
      // The initial is drawn, not text, so it never joins the name beside it.
      data-initial={[...displayName(client)][0]?.toUpperCase()}
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md font-semibold",
        logo ? "bg-zinc-500 p-1" : "bg-secondary text-secondary-foreground before:content-[attr(data-initial)]",
        SIZES[size],
      )}
    >
      {logo && <img src={logo.url} alt="" className="max-h-full max-w-full object-contain" />}
    </span>
  );
}

/** One logo on white and on black side by side, so either version can be checked. */
export function LogoOnBoth({ image }: { image: ClientImage }) {
  return (
    <div className="grid h-32 grid-cols-2 overflow-hidden rounded-md border">
      <span className="flex min-h-0 min-w-0 items-center justify-center bg-white p-4">
        <img src={image.url} alt={image.name} className="max-h-full max-w-full object-contain" />
      </span>
      <span className="flex min-h-0 min-w-0 items-center justify-center bg-black p-4">
        <img src={image.url} alt="" className="max-h-full max-w-full object-contain" />
      </span>
    </div>
  );
}
