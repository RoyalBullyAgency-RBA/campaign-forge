import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AdminRoute } from "@/components/auth/AdminRoute";

import LoginPage from "@/pages/auth/LoginPage";
import RegisterPage from "@/pages/auth/RegisterPage";
import ForgotPasswordPage from "@/pages/auth/ForgotPasswordPage";
import ResetPasswordPage from "@/pages/auth/ResetPasswordPage";
import DashboardPage from "@/pages/user/DashboardPage";
import AvatarsPage from "@/pages/user/AvatarsPage";
import AvatarDetailPage from "@/pages/user/AvatarDetailPage";
import PeopleProfilesPage from "@/pages/user/PeopleProfilesPage";
import PeopleProfileDetailPage from "@/pages/user/PeopleProfileDetailPage";
import ProductsPage from "@/pages/user/ProductsPage";
import ProductDetailPage from "@/pages/user/ProductDetailPage";
import BrandKitPage from "@/pages/user/BrandKitPage";

import CampaignsPage from "@/pages/user/CampaignsPage";
import CampaignDetailPage from "@/pages/user/CampaignDetailPage";
import CampaignAssetDetailPage from "@/pages/user/CampaignAssetDetailPage";
import CustomAssetDetailPage from "@/pages/user/CustomAssetDetailPage";
import JobsPage from "@/pages/user/JobsPage";
import AssetsPage from "@/pages/user/AssetsPage";
import StandaloneAssetDetailPage from "@/pages/user/StandaloneAssetDetailPage";
import PublishingPage from "@/pages/user/PublishingPage";
import TeamPage from "@/pages/user/TeamPage";
import SettingsPage from "@/pages/user/SettingsPage";
import AdminDashboardPage from "@/pages/admin/AdminDashboardPage";
import AdminUsersPage from "@/pages/admin/AdminUsersPage";
import AdminCampaignsPage from "@/pages/admin/AdminCampaignsPage";
import AdminJobsPage from "@/pages/admin/AdminJobsPage";
import AdminActivityPage from "@/pages/admin/AdminActivityPage";
import AdminStoragePage from "@/pages/admin/AdminStoragePage";
import AdminUserDetailPage from "@/pages/admin/AdminUserDetailPage";
import AdminSettingsPage from "@/pages/admin/AdminSettingsPage";
import AdminPromptsPage from "@/pages/admin/AdminPromptsPage";
import AdminTeamsPage from "@/pages/admin/AdminTeamsPage";
import AdminTeamDetailPage from "@/pages/admin/AdminTeamDetailPage";
import AcceptInvitePage from "@/pages/AcceptInvitePage";
import PrivacyPage from "@/pages/legal/PrivacyPage";
import TermsPage from "@/pages/legal/TermsPage";
import DataDeletionPage from "@/pages/legal/DataDeletionPage";
import NotFound from "@/pages/NotFound";
import { V2Layout } from "@/v2/layout/V2Layout";
import { v2Routes } from "@/v2/routes";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const App = () => (
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <Routes>
            {/* Public */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/accept-invite" element={<AcceptInvitePage />} />

            {/* Public legal pages — no auth, no maintenance blocking */}
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/data-deletion" element={<DataDeletionPage />} />


            {/* Authenticated shell */}
            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              {/* User routes */}
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/avatars" element={<AvatarsPage />} />
              <Route path="/avatars/:id" element={<AvatarDetailPage />} />
              <Route path="/people-profiles" element={<PeopleProfilesPage />} />
              <Route path="/people-profiles/:id" element={<PeopleProfileDetailPage />} />
              <Route path="/products" element={<ProductsPage />} />
              <Route path="/products/:id" element={<ProductDetailPage />} />
              <Route path="/brand-kit" element={<BrandKitPage />} />

              <Route path="/campaigns" element={<CampaignsPage />} />
              <Route path="/campaigns/:id" element={<CampaignDetailPage />} />
              <Route path="/campaigns/:id/assets/:assetId" element={<CampaignAssetDetailPage />} />
              <Route path="/campaigns/:id/custom-assets/:customAssetId" element={<CustomAssetDetailPage />} />
              <Route path="/jobs" element={<JobsPage />} />
              <Route path="/assets" element={<AssetsPage />} />
              <Route path="/assets/:assetId" element={<StandaloneAssetDetailPage />} />

              <Route path="/publishing" element={<PublishingPage />} />

              <Route path="/team" element={<TeamPage />} />
              <Route path="/settings" element={<SettingsPage />} />

              {/* Admin routes */}
              <Route path="/admin" element={<AdminRoute><AdminDashboardPage /></AdminRoute>} />
              <Route path="/admin/users" element={<AdminRoute><AdminUsersPage /></AdminRoute>} />
              <Route path="/admin/users/:userId" element={<AdminRoute><AdminUserDetailPage /></AdminRoute>} />
              <Route path="/admin/campaigns" element={<AdminRoute><AdminCampaignsPage /></AdminRoute>} />
              <Route path="/admin/jobs" element={<AdminRoute><AdminJobsPage /></AdminRoute>} />
              <Route path="/admin/activity" element={<AdminRoute><AdminActivityPage /></AdminRoute>} />
              <Route path="/admin/storage" element={<AdminRoute><AdminStoragePage /></AdminRoute>} />
              <Route path="/admin/prompts" element={<AdminRoute><AdminPromptsPage /></AdminRoute>} />
              <Route path="/admin/teams" element={<AdminRoute><AdminTeamsPage /></AdminRoute>} />
              <Route path="/admin/teams/:teamId" element={<AdminRoute><AdminTeamDetailPage /></AdminRoute>} />
              <Route path="/admin/settings" element={<AdminRoute><AdminSettingsPage /></AdminRoute>} />
            </Route>

            <Route path="/v2" element={<ProtectedRoute><V2Layout /></ProtectedRoute>}>
              {v2Routes}
            </Route>

            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </TooltipProvider>
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>
);

export default App;
