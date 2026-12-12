// A reel's cover as each app it's posted to shows it: on the account's page, where the grid of
// reels may cut the cover to its middle, and playing, under the app's own buttons and caption.
// The grid shapes were measured on real pages on 4 Dec: Facebook's Reels tab shows all of the
// 9:16 cover, Instagram's and TikTok's grids the middle 3:4, YouTube's Shorts tab the middle 2:3.
import {
  Bookmark,
  Camera,
  CircleUser,
  Clapperboard,
  Eye,
  Facebook,
  Forward,
  Heart,
  House,
  Instagram,
  MessageCircle,
  MoreHorizontal,
  MoreVertical,
  Move,
  Music2,
  Play,
  Repeat2,
  Search,
  Send,
  SquarePlus,
  ThumbsDown,
  ThumbsUp,
  Youtube,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** An app a reel is posted to. */
export type App = "facebook" | "instagram" | "tiktok" | "youtube";

/** Where in the app the cover is seen: on the account's page, or playing. */
export type Seen = "page" | "playing";

type AppShape = {
  name: string;
  icon: LucideIcon;
  /** What the account page's reels are called. */
  page: string;
  /** How wide a reel's tile on that page is for its height. */
  tile: number;
  /** What that page shows of the cover. */
  note: string;
  /** The page's tabs, and which one holds the reels. */
  tabs: string[];
  reels: number;
  /** How many tiles to a row. */
  across: number;
};

const APPS: Record<App, AppShape> = {
  facebook: {
    name: "Facebook",
    icon: Facebook,
    page: "Reels tab",
    tile: 9 / 16,
    note: "Facebook's Reels tab shows the whole cover.",
    tabs: ["Posts", "About", "Reels", "Photos"],
    reels: 2,
    across: 3,
  },
  instagram: {
    name: "Instagram",
    icon: Instagram,
    page: "Profile grid",
    tile: 3 / 4,
    note: "Instagram's grid shows only the middle 3:4.",
    tabs: ["Posts", "Reels", "Tagged"],
    reels: 1,
    across: 3,
  },
  tiktok: {
    name: "TikTok",
    icon: Music2,
    page: "Profile grid",
    tile: 3 / 4,
    note: "TikTok's grid shows only the middle 3:4.",
    tabs: ["Videos", "Reposts", "Liked"],
    reels: 0,
    across: 3,
  },
  youtube: {
    name: "YouTube",
    icon: Youtube,
    page: "Shorts tab",
    tile: 2 / 3,
    note: "YouTube's Shorts tab shows only the middle 2:3.",
    tabs: ["Home", "Videos", "Shorts"],
    reels: 2,
    across: 2,
  },
};

const ORDER: App[] = ["facebook", "instagram", "tiktok", "youtube"];

/** One choice of a row of them, pressed in when it's the one picked. */
function Choice({
  on,
  label,
  onPick,
  disabled,
  children,
}: {
  on: boolean;
  label?: string;
  onPick: () => void;
  disabled: boolean;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={label}
      title={label}
      variant={on ? "secondary" : "ghost"}
      size="sm"
      className={cn("h-8 min-w-0 px-0", !on && "text-muted-foreground")}
      disabled={disabled}
      onClick={onPick}
    >
      {children}
    </Button>
  );
}

/**
 * How the cover is shown: Edit, where it's moved and zoomed, or as one of the apps shows it, and
 * then where in the app: on the account's page or playing.
 */
export function AppPicker({
  app,
  seen,
  onApp,
  onSeen,
  disabled,
}: {
  app: App | null;
  seen: Seen;
  onApp: (app: App | null) => void;
  onSeen: (seen: Seen) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-2">
      <div
        role="radiogroup"
        aria-label="How it's shown"
        className="grid grid-cols-5 gap-0.5 rounded-md border p-0.5"
      >
        <Choice on={app === null} label="Edit" onPick={() => onApp(null)} disabled={disabled}>
          <Move aria-hidden />
        </Choice>
        {ORDER.map((one) => {
          const Icon = APPS[one].icon;
          return (
            <Choice
              key={one}
              on={app === one}
              label={APPS[one].name}
              onPick={() => onApp(one)}
              disabled={disabled}
            >
              <Icon aria-hidden />
            </Choice>
          );
        })}
      </div>
      <p className="text-center text-xs font-medium">
        {app === null ? "Editing" : `As seen in ${APPS[app].name}`}
      </p>
      {app !== null && (
        <div
          role="radiogroup"
          aria-label="Where in the app"
          className="grid grid-cols-2 gap-0.5 rounded-md border p-0.5"
        >
          <Choice on={seen === "page"} onPick={() => onSeen("page")} disabled={disabled}>
            {APPS[app].page}
          </Choice>
          <Choice on={seen === "playing"} onPick={() => onSeen("playing")} disabled={disabled}>
            Playing
          </Choice>
        </div>
      )}
    </div>
  );
}

/** Sizes inside a phone's screen follow its width, so everything on it scales with the preview. */
const ICON = "h-[6.5cqw] w-[6.5cqw] drop-shadow";
const SMALL = "text-[3.1cqw] leading-tight";
const NAV = "h-[5.5cqw] w-[5.5cqw]";

/** The app's buttons down the right of a playing reel, with their counts. */
function SideButtons({ buttons }: { buttons: { icon: ReactNode; count?: string }[] }) {
  return (
    <span className="absolute bottom-[17%] right-[2.5cqw] flex flex-col items-center gap-[3.5cqw] text-white">
      {buttons.map((button, at) => (
        <span key={at} className="flex flex-col items-center gap-[0.8cqw]">
          {button.icon}
          {button.count && (
            <span className={cn(SMALL, "font-semibold drop-shadow")}>{button.count}</span>
          )}
        </span>
      ))}
    </span>
  );
}

/** Who posted it, the app's follow button, and the post caption, two lines of it. */
function PostedBy({
  name,
  caption,
  follow,
}: {
  name: string;
  caption: string;
  follow?: ReactNode;
}) {
  return (
    <span className="absolute bottom-[8.5%] left-[3cqw] right-[18cqw] space-y-[1.2cqw] text-white drop-shadow">
      <span className="flex items-center gap-[2cqw]">
        <span className="h-[7cqw] w-[7cqw] shrink-0 rounded-full border border-white/80 bg-white/30" />
        <span className={cn(SMALL, "truncate font-semibold")}>{name}</span>
        {follow}
      </span>
      <span className={cn(SMALL, "line-clamp-2 block")}>{caption}</span>
    </span>
  );
}

/** The app's own bar of tabs along the bottom of the phone. */
function TabBar({ icons }: { icons: LucideIcon[] }) {
  return (
    <span className="absolute inset-x-0 bottom-0 flex h-[7%] items-center justify-around bg-black/90 text-white">
      {icons.map((Icon, at) => (
        <Icon key={at} className={NAV} aria-hidden />
      ))}
    </span>
  );
}

const outlined = (text: string) => (
  <span
    className={cn(SMALL, "rounded border border-white/80 px-[1.5cqw] py-[0.3cqw] font-semibold")}
  >
    {text}
  </span>
);

/** The account's name as the app writes it: as it is on Facebook, a handle on the others. */
const handleOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The app's buttons, names and caption over a playing reel. */
function AppButtons({ app, name, caption }: { app: App; name: string; caption: string }) {
  const handle = handleOf(name);
  return (
    <span
      role="group"
      aria-label={`${APPS[app].name}'s buttons and caption`}
      className="pointer-events-none absolute inset-0 select-none overflow-hidden"
    >
      <span className="absolute inset-x-0 top-0 h-[14%] bg-gradient-to-b from-black/45 to-transparent" />
      <span className="absolute inset-x-0 bottom-0 h-[35%] bg-gradient-to-t from-black/60 to-transparent" />
      {app === "facebook" && (
        <>
          <span className="absolute left-[3cqw] top-[2.5%] text-[4.6cqw] font-bold text-white drop-shadow">
            Reels
          </span>
          <span className="absolute right-[3cqw] top-[2.5%] flex gap-[3cqw] text-white">
            <Search className={ICON} aria-hidden />
            <CircleUser className={ICON} aria-hidden />
          </span>
          <SideButtons
            buttons={[
              { icon: <ThumbsUp className={ICON} aria-hidden />, count: "84" },
              { icon: <MessageCircle className={ICON} aria-hidden />, count: "6" },
              { icon: <Forward className={ICON} aria-hidden />, count: "3" },
              { icon: <MoreHorizontal className={ICON} aria-hidden /> },
            ]}
          />
          <PostedBy name={name} caption={caption} follow={outlined("Follow")} />
          <TabBar icons={[House, Clapperboard, SquarePlus, CircleUser]} />
        </>
      )}
      {app === "instagram" && (
        <>
          <span className="absolute left-[3cqw] top-[2.5%] text-[4.6cqw] font-bold text-white drop-shadow">
            Reels
          </span>
          <span className="absolute right-[3cqw] top-[2.5%] text-white">
            <Camera className={ICON} aria-hidden />
          </span>
          <SideButtons
            buttons={[
              { icon: <Heart className={ICON} aria-hidden />, count: "84" },
              { icon: <MessageCircle className={ICON} aria-hidden />, count: "6" },
              { icon: <Repeat2 className={ICON} aria-hidden /> },
              { icon: <Send className={ICON} aria-hidden /> },
              { icon: <MoreHorizontal className={ICON} aria-hidden /> },
            ]}
          />
          <PostedBy name={handle} caption={caption} follow={outlined("Follow")} />
          <TabBar icons={[House, Search, SquarePlus, Clapperboard, CircleUser]} />
        </>
      )}
      {app === "tiktok" && (
        <>
          <span className="absolute inset-x-0 top-[2.5%] flex justify-center gap-[4cqw] text-[3.8cqw] font-semibold text-white drop-shadow">
            <span className="opacity-70">Following</span>
            <span className="border-b-2 border-white">For You</span>
          </span>
          <span className="absolute right-[3cqw] top-[2.5%] text-white">
            <Search className={ICON} aria-hidden />
          </span>
          <SideButtons
            buttons={[
              {
                icon: (
                  <span className="block h-[9cqw] w-[9cqw] rounded-full border-2 border-white bg-white/30" />
                ),
              },
              { icon: <Heart className={cn(ICON, "fill-white")} aria-hidden />, count: "84" },
              {
                icon: <MessageCircle className={cn(ICON, "fill-white")} aria-hidden />,
                count: "6",
              },
              { icon: <Bookmark className={cn(ICON, "fill-white")} aria-hidden />, count: "2" },
              { icon: <Forward className={cn(ICON, "fill-white")} aria-hidden />, count: "3" },
            ]}
          />
          <PostedBy name={`@${handle}`} caption={caption} />
          <TabBar icons={[House, CircleUser, SquarePlus, MessageCircle, CircleUser]} />
        </>
      )}
      {app === "youtube" && (
        <>
          <span className="absolute right-[3cqw] top-[2.5%] flex gap-[3cqw] text-white">
            <Search className={ICON} aria-hidden />
            <MoreVertical className={ICON} aria-hidden />
          </span>
          <SideButtons
            buttons={[
              { icon: <ThumbsUp className={ICON} aria-hidden />, count: "Like" },
              { icon: <ThumbsDown className={ICON} aria-hidden />, count: "Dislike" },
              { icon: <MessageCircle className={ICON} aria-hidden />, count: "6" },
              { icon: <Forward className={ICON} aria-hidden />, count: "Share" },
              { icon: <Repeat2 className={ICON} aria-hidden />, count: "Remix" },
            ]}
          />
          <PostedBy
            name={`@${handle}`}
            caption={caption}
            follow={
              <span
                className={cn(
                  SMALL,
                  "rounded-full bg-white px-[2cqw] py-[0.6cqw] font-semibold text-black",
                )}
              >
                Subscribe
              </span>
            }
          />
          <TabBar icons={[House, Play, SquarePlus, Clapperboard, CircleUser]} />
        </>
      )}
    </span>
  );
}

/** The cover, playing in the app: the whole 9:16 of it under the app's buttons and caption. */
export function Playing({
  app,
  name,
  caption,
  cover,
}: {
  app: App;
  /** The account's name. */
  name: string;
  caption: string;
  /** The cover, filling a 9:16 box. */
  cover: ReactNode;
}) {
  return (
    <figure
      aria-label="The cover, playing"
      className="relative mx-auto aspect-[9/16] w-full select-none overflow-hidden rounded-xl border bg-muted shadow-sm [container-type:inline-size]"
    >
      {cover}
      <AppButtons app={app} name={name} caption={caption} />
    </figure>
  );
}

/** What each app writes on the newest reel's tile: how many have watched it. */
const WATCHED: Record<App, ReactNode> = {
  facebook: (
    <>
      <Eye className="h-[3.6cqw] w-[3.6cqw]" aria-hidden />
      84
    </>
  ),
  instagram: (
    <>
      <Play className="h-[3.6cqw] w-[3.6cqw]" aria-hidden />
      84
    </>
  ),
  tiktok: (
    <>
      <Play className="h-[3.6cqw] w-[3.6cqw]" aria-hidden />
      84
    </>
  ),
  youtube: <>84 views</>,
};

/**
 * The account's page in the app, its reels tab open, with this cover as the newest tile, cut to
 * the tile's shape around its middle as the app cuts it.
 */
export function OnThePage({ app, name, cover }: { app: App; name: string; cover: ReactNode }) {
  const shape = APPS[app];
  const dark = app === "tiktok";
  return (
    <figure
      aria-label={`${shape.name} ${shape.page.toLowerCase()} with this cover`}
      className={cn(
        "relative mx-auto aspect-[9/16] w-full select-none overflow-hidden rounded-xl border shadow-sm [container-type:inline-size]",
        dark ? "bg-neutral-950 text-white" : "bg-white text-neutral-900",
      )}
    >
      <div className="flex items-center gap-[2.5cqw] px-[4cqw] pb-[3cqw] pt-[5cqw]">
        <span className="h-[12cqw] w-[12cqw] shrink-0 rounded-full bg-neutral-400/40" />
        <span className="min-w-0">
          <span className="block truncate text-[4.4cqw] font-bold">{name}</span>
          <span className="block text-[3cqw] opacity-70">
            {app === "youtube" ? "12 subscribers" : "76 followers"}
          </span>
        </span>
      </div>
      <div
        className={cn(
          "flex justify-around border-b px-[2cqw] text-[3.4cqw]",
          dark ? "border-neutral-700" : "border-neutral-200",
        )}
      >
        {shape.tabs.map((tab, at) => (
          <span
            key={tab}
            className={cn(
              "py-[2cqw]",
              at === shape.reels
                ? cn("border-b-2 font-semibold", dark ? "border-white" : "border-neutral-900")
                : "opacity-70",
            )}
          >
            {tab}
          </span>
        ))}
      </div>
      <div
        className="grid gap-[0.6cqw]"
        style={{ gridTemplateColumns: `repeat(${shape.across}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: shape.across * 2 }, (_, at) => (
          <span
            key={at}
            className="relative block overflow-hidden bg-neutral-400/30"
            style={{ aspectRatio: String(shape.tile) }}
          >
            {at === 0 && (
              <>
                <span className="absolute inset-x-0 top-1/2 block aspect-[9/16] -translate-y-1/2 [container-type:inline-size]">
                  {cover}
                </span>
                <span className="absolute bottom-[3%] left-[5%] flex items-center gap-[1cqw] text-[3.4cqw] font-semibold text-white drop-shadow">
                  {WATCHED[app]}
                </span>
              </>
            )}
          </span>
        ))}
      </div>
      <figcaption className="absolute inset-x-0 bottom-0 bg-black/75 px-[3cqw] py-[1.5cqw] text-[3.2cqw] text-white">
        {shape.note}
      </figcaption>
    </figure>
  );
}
