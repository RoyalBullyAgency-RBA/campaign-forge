import { Link } from "react-router-dom";

/**
 * Shared footer with links to public legal pages.
 * Reused across auth pages and the legal page layout to avoid duplication.
 */
export function LegalFooter({ className = "" }: { className?: string }) {
  return (
    <footer
      className={`w-full text-center text-xs text-muted-foreground ${className}`}
      aria-label="Legal links"
    >
      <nav className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
        <Link to="/privacy" className="hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:underline underline-offset-4">
          Privacy
        </Link>
        <span aria-hidden="true" className="opacity-40">·</span>
        <Link to="/terms" className="hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:underline underline-offset-4">
          Terms
        </Link>
        <span aria-hidden="true" className="opacity-40">·</span>
        <Link to="/data-deletion" className="hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:underline underline-offset-4">
          Data Deletion
        </Link>
      </nav>
    </footer>
  );
}
