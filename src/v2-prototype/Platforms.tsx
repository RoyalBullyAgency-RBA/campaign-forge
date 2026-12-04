// Throwaway prototype: how a reel looks inside each app it's posted to.
// Grid shapes measured 4 Dec 2026 on Flying Cow's own pages: Facebook Reels tab 158×280 (9:16), Instagram grid 311×414 (3:4),
// TikTok grid 168×223 (3:4), YouTube Shorts tab on a phone 195×292 (2:3). The apps' buttons are drawn from a phone
// screenshot of YouTube Shorts and from the apps' usual layout; Facebook, Instagram and TikTok wall off their phone web pages.
import { useState, type ReactNode } from "react";
import { Bookmark, Camera, Clapperboard, Eye, Facebook, Forward, Heart, Home, Instagram, MessageCircle, MoreHorizontal, MoreVertical, Move, Music2, Play, PlusSquare, Repeat2, Search, Send, Smartphone, ThumbsDown, ThumbsUp, UserCircle2, Youtube } from "lucide-react";
import { cn } from "@/lib/utils";

export type Platform = "facebook" | "instagram" | "tiktok" | "youtube";
export type Where = "profile" | "playing";

export const PLATFORMS: { key: Platform; name: string; grid: number; gridName: string; gridNote: string }[] = [
  { key: "facebook", name: "Facebook", grid: 9 / 16, gridName: "Reels tab", gridNote: "Facebook's Reels tab shows the whole starting frame." },
  { key: "instagram", name: "Instagram", grid: 3 / 4, gridName: "Profile grid", gridNote: "Instagram's grid shows only the middle 3:4." },
  { key: "tiktok", name: "TikTok", grid: 3 / 4, gridName: "Profile grid", gridNote: "TikTok's grid shows only the middle 3:4." },
  { key: "youtube", name: "YouTube", grid: 2 / 3, gridName: "Shorts tab", gridNote: "YouTube's Shorts tab shows only the middle 2:3." },
];
export const platformOf = (k: Platform) => PLATFORMS.find((p) => p.key === k)!;

// The app last picked, shared by Cover, Overlay and Finish, so switching steps keeps the same app.
let lastApp: Platform = "facebook";
export function useApp(start: Platform | null) {
  const [app, setApp] = useState<Platform | null>(start === null ? null : lastApp);
  return [app, (a: Platform | null) => {
    if (a) lastApp = a;
    setApp(a);
  }] as const;
}

const TikTokIcon = ({ className }: { className?: string }) => <Music2 className={className} aria-hidden />;
const ICON: Record<Platform, (p: { className?: string }) => ReactNode> = {
  facebook: ({ className }) => <Facebook className={className} aria-hidden />,
  instagram: ({ className }) => <Instagram className={className} aria-hidden />,
  tiktok: TikTokIcon,
  youtube: ({ className }) => <Youtube className={className} aria-hidden />,
};

// One row of states under a preview: the first one is the plain view (edit, or no app), then one per app.
export function AppPicker({ value, onChange, plain }: { value: Platform | null; onChange: (v: Platform | null) => void; plain: { text: string; icon: "edit" | "none" } }) {
  const opts: { key: Platform | null; text: string; icon: ReactNode }[] = [
    { key: null, text: plain.text, icon: plain.icon === "edit" ? <Move className="h-4 w-4" aria-hidden /> : <Smartphone className="h-4 w-4" aria-hidden /> },
    ...PLATFORMS.map((p) => ({ key: p.key, text: p.name, icon: ICON[p.key]({ className: "h-4 w-4" }) })),
  ];
  const picked = opts.find((o) => o.key === value);
  return (
    <div className="space-y-1">
    <div className="grid grid-cols-5 rounded-md border p-0.5" role="radiogroup" aria-label="How it's shown">
      {opts.map((o) => (
        <button
          key={o.key ?? "plain"}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          title={o.text}
          onClick={() => onChange(o.key)}
          className={cn(
            "flex h-8 min-w-0 items-center justify-center rounded outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === o.key ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.icon}
          <span className="sr-only">{o.text}</span>
        </button>
      ))}
    </div>
    <p className="text-center text-xs font-medium">{picked?.key === null ? (plain.icon === "edit" ? "Editing" : "No app") : `As seen in ${picked?.text}`}</p>
    </div>
  );
}

// "On the profile" or "Playing", for the cover.
export function WherePicker({ app, value, onChange }: { app: Platform; value: Where; onChange: (w: Where) => void }) {
  const opts: { key: Where; text: string }[] = [
    { key: "profile", text: platformOf(app).gridName },
    { key: "playing", text: "Playing" },
  ];
  return (
    <div className="grid grid-cols-2 rounded-md border p-0.5" role="radiogroup" aria-label="Where in the app">
      {opts.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          onClick={() => onChange(o.key)}
          className={cn("h-7 rounded text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", value === o.key ? "bg-accent font-medium" : "text-muted-foreground hover:text-foreground")}
        >
          {o.text}
        </button>
      ))}
    </div>
  );
}

// Sizes inside a 9:16 screen follow its width (cqw), so the chrome scales with the preview.
const ic = "h-[6.5cqw] w-[6.5cqw] drop-shadow";
const small = "text-[3.1cqw] leading-tight";

function Side({ items }: { items: { icon: ReactNode; text?: string }[] }) {
  return (
    <span className="absolute bottom-[17%] right-[2.5cqw] flex flex-col items-center gap-[3.5cqw] text-white">
      {items.map((x, i) => (
        <span key={i} className="flex flex-col items-center gap-[0.8cqw]">
          {x.icon}
          {x.text && <span className={cn(small, "font-semibold drop-shadow")}>{x.text}</span>}
        </span>
      ))}
    </span>
  );
}

function Caption({ name, caption, extra }: { name: string; caption: string; extra?: ReactNode }) {
  return (
    <span className="absolute bottom-[8.5%] left-[3cqw] right-[18cqw] space-y-[1.2cqw] text-white drop-shadow">
      <span className="flex items-center gap-[2cqw]">
        <span className="h-[7cqw] w-[7cqw] shrink-0 rounded-full border border-white/80 bg-white/30" />
        <span className={cn(small, "truncate font-semibold")}>{name}</span>
        {extra}
      </span>
      <span className={cn(small, "line-clamp-2 block")}>{caption}</span>
    </span>
  );
}

function NavBar({ dark, icons }: { dark?: boolean; icons: ReactNode[] }) {
  return (
    <span className={cn("absolute inset-x-0 bottom-0 flex h-[7%] items-center justify-around", dark ? "bg-black text-white" : "bg-black/85 text-white")}>
      {icons.map((x, i) => (
        <span key={i}>{x}</span>
      ))}
    </span>
  );
}

// The app's own buttons, names and caption over a playing reel.
export function AppChrome({ app, name, caption }: { app: Platform; name: string; caption: string }) {
  const handle = name.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const nav = "h-[5.5cqw] w-[5.5cqw]";
  return (
    <span className="pointer-events-none absolute inset-0 select-none overflow-hidden" aria-label={`${platformOf(app).name}'s buttons and caption`}>
      <span className="absolute inset-x-0 top-0 h-[14%] bg-gradient-to-b from-black/45 to-transparent" />
      <span className="absolute inset-x-0 bottom-0 h-[35%] bg-gradient-to-t from-black/60 to-transparent" />
      {app === "facebook" && (
        <>
          <span className="absolute left-[3cqw] top-[2.5%] text-[4.6cqw] font-bold text-white drop-shadow">Reels</span>
          <span className="absolute right-[3cqw] top-[2.5%] flex gap-[3cqw] text-white"><Search className={ic} /><UserCircle2 className={ic} /></span>
          <Side items={[{ icon: <ThumbsUp className={ic} />, text: "84" }, { icon: <MessageCircle className={ic} />, text: "6" }, { icon: <Forward className={ic} />, text: "3" }, { icon: <MoreHorizontal className={ic} /> }]} />
          <Caption name={name} caption={caption} extra={<span className={cn(small, "rounded border border-white/80 px-[1.5cqw] py-[0.3cqw] font-semibold")}>Follow</span>} />
          <NavBar icons={[<Home key="h" className={nav} />, <Clapperboard key="r" className={nav} />, <PlusSquare key="p" className={nav} />, <UserCircle2 key="u" className={nav} />]} />
        </>
      )}
      {app === "instagram" && (
        <>
          <span className="absolute left-[3cqw] top-[2.5%] text-[4.6cqw] font-bold text-white drop-shadow">Reels</span>
          <span className="absolute right-[3cqw] top-[2.5%] text-white"><Camera className={ic} /></span>
          <Side items={[{ icon: <Heart className={ic} />, text: "84" }, { icon: <MessageCircle className={ic} />, text: "6" }, { icon: <Repeat2 className={ic} /> }, { icon: <Send className={ic} /> }, { icon: <MoreHorizontal className={ic} /> }, { icon: <span className="block h-[6cqw] w-[6cqw] rounded border-2 border-white bg-white/30" /> }]} />
          <Caption name={handle} caption={caption} extra={<span className={cn(small, "rounded border border-white/80 px-[1.5cqw] py-[0.3cqw] font-semibold")}>Follow</span>} />
          <NavBar icons={[<Home key="h" className={nav} />, <Search key="s" className={nav} />, <PlusSquare key="p" className={nav} />, <Clapperboard key="r" className={nav} />, <UserCircle2 key="u" className={nav} />]} />
        </>
      )}
      {app === "tiktok" && (
        <>
          <span className="absolute inset-x-0 top-[2.5%] flex justify-center gap-[4cqw] text-[3.8cqw] font-semibold text-white drop-shadow">
            <span className="opacity-70">Following</span>
            <span className="border-b-2 border-white">For You</span>
          </span>
          <span className="absolute right-[3cqw] top-[2.5%] text-white"><Search className={ic} /></span>
          <Side items={[{ icon: <span className="block h-[9cqw] w-[9cqw] rounded-full border-2 border-white bg-white/30" /> }, { icon: <Heart className={cn(ic, "fill-white")} />, text: "84" }, { icon: <MessageCircle className={cn(ic, "fill-white")} />, text: "6" }, { icon: <Bookmark className={cn(ic, "fill-white")} />, text: "2" }, { icon: <Forward className={cn(ic, "fill-white")} />, text: "3" }, { icon: <span className="block h-[8cqw] w-[8cqw] rounded-full border-[1.5cqw] border-neutral-800 bg-white/40" /> }]} />
          <Caption name={`@${handle}`} caption={caption} />
          <NavBar dark icons={[<Home key="h" className={nav} />, <UserCircle2 key="f" className={nav} />, <PlusSquare key="p" className={nav} />, <MessageCircle key="i" className={nav} />, <UserCircle2 key="u" className={nav} />]} />
        </>
      )}
      {app === "youtube" && (
        <>
          <span className="absolute right-[3cqw] top-[2.5%] flex gap-[3cqw] text-white"><Search className={ic} /><MoreVertical className={ic} /></span>
          <Side items={[{ icon: <ThumbsUp className={ic} />, text: "Like" }, { icon: <ThumbsDown className={ic} />, text: "Dislike" }, { icon: <MessageCircle className={ic} />, text: "6" }, { icon: <Forward className={ic} />, text: "Share" }, { icon: <Repeat2 className={ic} />, text: "Remix" }]} />
          <Caption name={`@${handle}`} caption={caption} extra={<span className={cn(small, "rounded-full bg-white px-[2cqw] py-[0.6cqw] font-semibold text-black")}>Subscribe</span>} />
          <NavBar icons={[<Home key="h" className={nav} />, <Play key="s" className={nav} />, <PlusSquare key="p" className={nav} />, <Clapperboard key="c" className={nav} />, <UserCircle2 key="u" className={nav} />]} />
        </>
      )}
    </span>
  );
}

// The account's page in the app, with this reel's cover as the newest tile. `cover` fills a 9:16 box.
export function ProfileMock({ app, name, cover }: { app: Platform; name: string; cover: ReactNode }) {
  const p = platformOf(app);
  const dark = app === "tiktok";
  const tabs: Record<Platform, string[]> = { facebook: ["Posts", "About", "Reels", "Photos"], instagram: ["▦", "▶", "◎"], tiktok: ["Videos", "Reposts", "Liked"], youtube: ["Home", "Videos", "Shorts"] };
  const active: Record<Platform, number> = { facebook: 2, instagram: 1, tiktok: 0, youtube: 2 };
  const badge: Record<Platform, ReactNode> = {
    facebook: <><Eye className="h-[3.6cqw] w-[3.6cqw]" />84</>,
    instagram: <><Play className="h-[3.6cqw] w-[3.6cqw]" />84</>,
    tiktok: <><Play className="h-[3.6cqw] w-[3.6cqw]" />84</>,
    youtube: <>84 views</>,
  };
  const tile = (i: number) => (
    <span key={i} className="relative block overflow-hidden bg-muted-foreground/25" style={{ aspectRatio: String(p.grid) }}>
      {i === 0 && (
        <>
          <span className="absolute inset-x-0 top-1/2 block aspect-[9/16] -translate-y-1/2 [container-type:inline-size]">{cover}</span>
          <span className="absolute bottom-[3%] left-[5%] flex items-center gap-[1cqw] text-[3.4cqw] font-semibold text-white drop-shadow">{badge[app]}</span>
        </>
      )}
    </span>
  );
  return (
    <figure
      aria-label={`${p.name} ${p.gridName.toLowerCase()} with this starting frame`}
      className={cn("relative mx-auto aspect-[9/16] w-full select-none overflow-hidden rounded-xl border shadow-sm [container-type:inline-size]", dark ? "bg-neutral-950 text-white" : "bg-white text-neutral-900")}
    >
      <div className="flex items-center gap-[2.5cqw] px-[4cqw] pb-[3cqw] pt-[5cqw]">
        <span className="h-[12cqw] w-[12cqw] shrink-0 rounded-full bg-muted-foreground/30" />
        <span className="min-w-0">
          <span className="block truncate text-[4.4cqw] font-bold">{name}</span>
          <span className="block text-[3cqw] opacity-60">{app === "youtube" ? "12 subscribers" : "76 followers"}</span>
        </span>
      </div>
      <div className="flex justify-around border-b px-[2cqw] text-[3.4cqw]" style={{ borderColor: dark ? "#333" : "#e5e5e5" }}>
        {tabs[app].map((t, i) => (
          <span key={t} className={cn("py-[2cqw]", i === active[app] ? "border-b-2 font-semibold" : "opacity-50")} style={{ borderColor: dark ? "#fff" : "#111" }}>
            {t}
          </span>
        ))}
      </div>
      <div className={cn("grid gap-[0.6cqw]", app === "youtube" ? "grid-cols-2" : "grid-cols-3")}>{[0, 1, 2, 3, 4, 5].map(tile)}</div>
      <figcaption className="absolute inset-x-0 bottom-0 bg-black/60 px-[3cqw] py-[1.5cqw] text-[3.2cqw] text-white">{p.gridNote}</figcaption>
    </figure>
  );
}
