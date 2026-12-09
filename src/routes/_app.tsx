import { Navigate, Outlet, createFileRoute } from "@tanstack/react-router";

import { NotStaff } from "@/components/app/AuthPages";
import { MeContext } from "@/components/app/me";
import { Shell } from "@/components/app/Shell";
import { Loading, QueryError } from "@/components/app/status";
import { useMe } from "@/data/queries";

// Everything behind sign-in. The session lives in the browser, so these pages render there only.
export const Route = createFileRoute("/_app")({
  ssr: false,
  component: AppFrame,
});

function AppFrame() {
  const me = useMe();
  if (me.isPending) return <Loading />;
  if (me.isError) return <QueryError error={me.error} />;
  if (!me.data) return <Navigate to="/sign-in" replace />;
  if (me.data.kind === "not_staff") return <NotStaff email={me.data.email} />;
  return (
    <MeContext.Provider value={me.data}>
      <Shell me={me.data}>
        <Outlet />
      </Shell>
    </MeContext.Provider>
  );
}
