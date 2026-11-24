import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { TABS, type Tab } from "@/v2/data";

/** The five tabs. Each is an address, so it can be linked to and back works. */
export function DetailTabs({ current }: { current: Tab }) {
  return (
    <nav aria-label="Details" className="-mt-2 mb-8 flex flex-wrap gap-x-4 border-b sm:gap-x-6">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          to={`?tab=${tab.key}`}
          aria-current={tab.key === current.key ? "page" : undefined}
          className={cn(
            "-mb-px flex h-11 items-center border-b-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
            tab.key === current.key
              ? "border-foreground font-medium"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
