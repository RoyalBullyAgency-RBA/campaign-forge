import { Navigate, Route } from "react-router-dom";
import ClientsPage from "./clients/ClientsPage";
import DetailsPage from "./clients/DetailsPage";
import EditDetailsPage from "./clients/EditDetailsPage";
import NewClientPage from "./clients/NewClientPage";
import { ClientRoute } from "./layout/ClientRoute";
import NotFoundPage from "./layout/NotFoundPage";
import ClientOverviewPage from "./overview/ClientOverviewPage";
import DashboardPage from "./overview/DashboardPage";
import AccountPage from "./settings/AccountPage";
import ApiKeysPage from "./settings/ApiKeysPage";
import PeoplePage from "./settings/PeoplePage";
import { SettingsLayout } from "./settings/SettingsLayout";

/** The pages under /v2. App.tsx wraps them in ProtectedRoute and V2Layout. */
export const v2Routes = (
  <>
    <Route index element={<DashboardPage />} />
    <Route path="clients" element={<ClientsPage />} />
    <Route path="clients/new" element={<NewClientPage />} />
    <Route path="clients/:id" element={<ClientRoute />}>
      <Route index element={<ClientOverviewPage />} />
      <Route path="details" element={<DetailsPage />} />
      <Route path="details/edit" element={<EditDetailsPage />} />
    </Route>
    <Route path="settings" element={<SettingsLayout />}>
      <Route index element={<Navigate to="account" replace />} />
      <Route path="account" element={<AccountPage />} />
      <Route path="people" element={<PeoplePage />} />
      <Route path="api-keys" element={<ApiKeysPage />} />
    </Route>
    <Route path="*" element={<NotFoundPage />} />
  </>
);
