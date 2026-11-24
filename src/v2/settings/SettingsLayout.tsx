import { useContext, useState } from "react";
import { matchPath, NavLink, Outlet, useLocation } from "react-router-dom";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/v2/components/Page";
import { ErrorMessage, Loading } from "@/v2/components/States";
import { canManageSettings, ROLE_SUMMARY, ROLES, useCurrentPerson, useViewAs, type Role } from "@/v2/data";
import { LeaveGuardContext } from "@/v2/leave-guard/useLeaveGuard";

const TABS = [
  { path: "account", label: "Account", managersOnly: false },
  { path: "people", label: "People", managersOnly: true },
  { path: "api-keys", label: "API keys", managersOnly: true },
];

/** Settings' heading and tabs, and the refusal of pages a role can't open. */
export function SettingsLayout() {
  const { pathname } = useLocation();
  const person = useCurrentPerson();
  // Choosing another View as starts the page over, so no typing is carried into it.
  const [views, setViews] = useState(0);
  if (person.isPending) return <Loading />;
  if (person.isError) {
    return <ErrorMessage error={person.error} onRetry={() => void person.refetch()} />;
  }

  const { role } = person.data;
  const mayOpen = (tab: (typeof TABS)[number]) => !tab.managersOnly || canManageSettings(role);
  // As the router reads an address: capitals and a last slash make no difference.
  const tab = TABS.find(({ path }) => matchPath(`/v2/settings/${path}`, pathname)) ?? TABS[0];

  return (
    <>
      <PageHeader
        title="Settings"
        documentTitle={`${tab.label} | Settings`}
        actions={<ViewAs role={role} onChosen={() => setViews(views + 1)} />}
      />
      <nav aria-label="Settings" className="-mt-2 mb-8 flex gap-6 border-b">
        {TABS.filter(mayOpen).map(({ path, label }) => (
          <NavLink
            key={path}
            to={`/v2/settings/${path}`}
            className={({ isActive }) =>
              cn(
                "-mb-px flex h-11 items-center border-b-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                isActive
                  ? "border-foreground font-medium"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      {mayOpen(tab) ? (
        <Outlet key={views} />
      ) : (
        <p className="text-sm">Only Owners and Admins can open this page.</p>
      )}
    </>
  );
}

/** Part 1 only: roles aren't enforced yet, so this shows what each would see. */
function ViewAs({ role, onChosen }: { role: Role; onChosen: () => void }) {
  const viewAs = useViewAs();
  const { mayLeave } = useContext(LeaveGuardContext);
  const choose = async (next: Role) => {
    if (!(await mayLeave())) return;
    await viewAs.mutateAsync(next);
    onChosen();
  };
  return (
    <div className="flex w-52 max-w-full flex-wrap items-center gap-x-3 gap-y-1">
      <Label htmlFor="view-as" className="text-sm font-normal text-muted-foreground">
        View as
      </Label>
      <Select value={role} onValueChange={(next) => void choose(next as Role)}>
        <SelectTrigger id="view-as" aria-describedby="view-as-means" className="w-32">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="motion-reduce:!animate-none">
          {ROLES.map((each) => (
            <SelectItem key={each} value={each} className="min-h-10">
              {each}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p id="view-as-means" className="w-full text-sm text-muted-foreground">
        {ROLE_SUMMARY[role]}
      </p>
    </div>
  );
}
