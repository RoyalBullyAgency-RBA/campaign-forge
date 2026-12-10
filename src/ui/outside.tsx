// The look of a page for someone not yet in the app, such as signing in or joining by an invite
// link: the app's name over one card, with no frame around it.
import type { ReactNode } from "react";

import { APP_NAME } from "@/lib/app-name";

export function OutsidePage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 pb-20">
      <div className="w-full max-w-sm">
        <p className="text-center text-sm font-semibold tracking-tight">{APP_NAME}</p>
        <div className="mt-8 rounded-lg border bg-card p-6">
          <h1 className="text-xl font-semibold leading-7 tracking-tight">{title}</h1>
          {children}
        </div>
      </div>
    </main>
  );
}
