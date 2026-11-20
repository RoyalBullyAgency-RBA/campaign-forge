import { useState, useRef, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth, type NotificationPreferences } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Loader2, Upload, Camera, Bell, Mail, AlertTriangle, Trash2 } from "lucide-react";
import { MetaConnectionsSection } from "@/components/settings/MetaConnectionsSection";
import { toast } from "sonner";
import { APP_NAME } from "@/lib/brand";

const DEFAULT_PREFS: NotificationPreferences = {
  campaign_complete: true,
  campaign_failed: true,
  weekly_summary: false,
  team_member_avatar: true,
  team_member_campaign: true,
  team_asset_shared: true,
  team_invitation: true,
};

export default function SettingsPage() {
  const { profile, user, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Password change
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  // Email change
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [changingEmail, setChangingEmail] = useState(false);

  // Notification preferences
  const [prefs, setPrefs] = useState<NotificationPreferences>(
    profile?.notification_preferences ?? DEFAULT_PREFS,
  );
  const [savingPref, setSavingPref] = useState<keyof NotificationPreferences | null>(null);

  useEffect(() => {
    if (profile?.notification_preferences) setPrefs(profile.notification_preferences);
  }, [profile?.notification_preferences]);

  // Account deletion
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSaveProfile = async () => {
    if (!user) return;
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: fullName })
      .eq("id", user.id);
    if (error) toast.error("Failed to update profile");
    else {
      toast.success("Profile updated");
      await refreshProfile();
    }
    setSaving(false);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploading(true);
    const ext = file.name.split(".").pop();
    const filePath = `${user.id}/avatar.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("profile-media")
      .upload(filePath, file, { upsert: true });
    if (uploadError) {
      toast.error("Upload failed: " + uploadError.message);
      setUploading(false);
      return;
    }
    const { data: urlData } = supabase.storage.from("profile-media").getPublicUrl(filePath);
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ avatar_url: urlData.publicUrl })
      .eq("id", user.id);
    if (updateError) toast.error("Failed to save avatar URL");
    else {
      toast.success("Avatar updated");
      await refreshProfile();
    }
    setUploading(false);
  };

  const handleChangePassword = async () => {
    if (!user?.email) {
      toast.error("Cannot verify identity — no email on account");
      return;
    }
    if (!currentPassword) {
      toast.error("Please enter your current password");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match");
      return;
    }
    if (newPassword.length < 6) {
      toast.error("New password must be at least 6 characters");
      return;
    }

    setChangingPassword(true);

    // 1. Verify current password by re-authenticating
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (signInError) {
      toast.error("Current password is incorrect");
      setChangingPassword(false);
      return;
    }

    // 2. Update to new password
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Password changed successfully");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    }
    setChangingPassword(false);
  };

  const handleChangeEmail = async () => {
    if (!newEmail || !newEmail.includes("@")) {
      toast.error("Please enter a valid email address");
      return;
    }
    setChangingEmail(true);
    const { error } = await supabase.auth.updateUser({ email: newEmail });
    if (error) {
      toast.error(error.message);
    } else {
      toast.success(
        `A verification email has been sent to ${newEmail}. Check your inbox and click the link to confirm the change.`,
      );
      setNewEmail("");
      setShowEmailForm(false);
    }
    setChangingEmail(false);
  };

  const updatePreference = async (key: keyof NotificationPreferences, value: boolean) => {
    if (!user) return;
    const updated = { ...prefs, [key]: value };
    setPrefs(updated);
    setSavingPref(key);
    const { error } = await supabase
      .from("profiles")
      .update({ notification_preferences: updated })
      .eq("id", user.id);
    if (error) {
      toast.error("Failed to save preference");
      setPrefs(prefs); // rollback
    } else {
      toast.success("Saved", { duration: 1500 });
      await refreshProfile();
    }
    setSavingPref(null);
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText !== "DELETE") return;
    setDeletingAccount(true);
    const { error } = await supabase.functions.invoke("delete-account");
    if (error) {
      toast.error("Failed to delete account: " + error.message);
      setDeletingAccount(false);
      return;
    }
    toast.success("Your account has been deleted.");
    await signOut();
    navigate("/login");
  };

  const avatarUrl = profile?.avatar_url;
  const currentEmail = profile?.email ?? user?.email ?? "";

  return (
    <div>
      <PageHeader title="Settings" description="Manage your account preferences" />

      <div className="max-w-lg space-y-6">
        {/* Profile Section */}
        <div className="glass-panel rounded-xl p-6 space-y-6">
          <h2 className="text-lg font-semibold text-foreground">Profile</h2>

          <div className="flex items-center gap-4">
            <div
              className="relative h-16 w-16 rounded-full bg-muted flex items-center justify-center overflow-hidden cursor-pointer group"
              onClick={() => fileInputRef.current?.click()}
            >
              {avatarUrl ? (
                <img src={avatarUrl} alt="Avatar" className="h-full w-full object-cover" />
              ) : (
                <Camera className="h-6 w-6 text-muted-foreground" />
              )}
              <div className="absolute inset-0 bg-background/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                {uploading ? (
                  <Loader2 className="h-5 w-5 animate-spin text-foreground" />
                ) : (
                  <Upload className="h-5 w-5 text-foreground" />
                )}
              </div>
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">Profile photo</p>
              <p className="text-xs text-muted-foreground">Click to upload</p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarUpload}
              className="hidden"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-sm text-foreground">Full name</Label>
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your name"
              className="bg-card border-border"
            />
          </div>

          <Button
            onClick={handleSaveProfile}
            disabled={saving}
            className="gradient-primary text-primary-foreground"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save changes"}
          </Button>
        </div>

        {/* Email Section */}
        <div className="glass-panel rounded-xl p-5 space-y-4">
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Mail className="h-5 w-5" /> Email Address
          </h2>
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground uppercase tracking-wide">Current email</Label>
            <p className="text-sm text-foreground font-medium">{currentEmail}</p>
          </div>

          {!showEmailForm ? (
            <Button variant="outline" className="border-border" onClick={() => setShowEmailForm(true)}>
              Change Email
            </Button>
          ) : (
            <div className="space-y-3 pt-2 border-t border-border">
              <div className="space-y-2">
                <Label className="text-sm text-foreground">New Email Address</Label>
                <Input
                  type="email"
                  placeholder="new@example.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="bg-card border-border"
                />
                <p className="text-xs text-muted-foreground">
                  We'll send a verification link to confirm the change.
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={handleChangeEmail}
                  disabled={changingEmail || !newEmail}
                  className="gradient-primary text-primary-foreground"
                  size="sm"
                >
                  {changingEmail ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send Verification Email"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowEmailForm(false);
                    setNewEmail("");
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Change Password */}
        <div className="glass-panel rounded-xl p-6 space-y-6">
          <h2 className="text-lg font-semibold text-foreground">Change password</h2>

          <div className="space-y-2">
            <Label className="text-sm text-foreground">Current password</Label>
            <Input
              type="password"
              placeholder="••••••••"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="bg-card border-border"
              autoComplete="current-password"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-sm text-foreground">New password</Label>
            <Input
              type="password"
              placeholder="••••••••"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="bg-card border-border"
              autoComplete="new-password"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-sm text-foreground">Confirm new password</Label>
            <Input
              type="password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="bg-card border-border"
              autoComplete="new-password"
            />
          </div>

          <Button
            onClick={handleChangePassword}
            disabled={changingPassword || !currentPassword || !newPassword}
            variant="outline"
            className="border-border"
          >
            {changingPassword ? <Loader2 className="h-4 w-4 animate-spin" /> : "Update password"}
          </Button>
        </div>

        {/* Notification Preferences */}
        <div className="glass-panel rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Bell className="h-5 w-5" /> Notification Preferences
          </h2>
          <p className="text-xs text-muted-foreground">
            Choose which email notifications you'd like to receive.
          </p>

          {[
            { key: "campaign_complete" as const, label: "Campaign Complete", desc: "Notify me when a campaign finishes generating" },
            { key: "campaign_failed" as const, label: "Campaign Failed", desc: "Notify me when a campaign generation fails" },
            { key: "weekly_summary" as const, label: "Weekly Summary", desc: "Receive a weekly summary of your campaigns" },
            { key: "team_member_avatar" as const, label: "Team member creates an avatar", desc: "Get notified when a team member adds a new avatar" },
            { key: "team_member_campaign" as const, label: "Team member completes a campaign", desc: "Get notified when a team member finishes generating a campaign" },
            { key: "team_asset_shared" as const, label: "An asset is shared with me", desc: "Get notified when a team member shares an avatar or campaign with you" },
            { key: "team_invitation" as const, label: "Team invitations", desc: "Get notified when you receive a team invitation" },
          ].map((pref) => (
            <div key={pref.key} className="flex items-start justify-between gap-4 py-2 border-t border-border first:border-t-0">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground">{pref.label}</p>
                <p className="text-xs text-muted-foreground">{pref.desc}</p>
              </div>
              <div className="flex items-center gap-2">
                {savingPref === pref.key && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                <Switch
                  checked={prefs[pref.key]}
                  onCheckedChange={(v) => updatePreference(pref.key, v)}
                  disabled={savingPref === pref.key}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Social Connections (Meta) */}
        <MetaConnectionsSection />

        {/* Legal */}
        <div className="glass-panel rounded-xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-foreground">Legal</h2>
          <p className="text-xs text-muted-foreground">
            Review the policies that govern your use of {APP_NAME}.
          </p>
          <ul className="grid gap-1 text-sm">
            <li><Link to="/privacy" className="text-primary hover:underline">Privacy Policy</Link></li>
            <li><Link to="/terms" className="text-primary hover:underline">Terms of Service</Link></li>
            <li><Link to="/data-deletion" className="text-primary hover:underline">Data Deletion</Link></li>
          </ul>
        </div>

        {/* Danger Zone */}
        <div className="rounded-xl border-2 border-destructive/40 bg-destructive/5 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-destructive flex items-center gap-2">
            <AlertTriangle className="h-5 w-5" /> Danger Zone
          </h2>
          <p className="text-sm text-muted-foreground">
            Permanently delete your account and all associated data including avatars, products,
            campaigns, and generated assets. This action cannot be undone.
          </p>
          <Button
            variant="destructive"
            onClick={() => {
              setDeleteConfirmText("");
              setShowDeleteDialog(true);
            }}
            className="gap-2"
          >
            <Trash2 className="h-4 w-4" /> Delete My Account
          </Button>
        </div>
      </div>

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent className="bg-background border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" /> Delete Your Account?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete your account and ALL your data. This cannot be undone.
              Please type <span className="font-mono font-bold text-foreground">DELETE</span> below to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="Type DELETE to confirm"
            className="bg-card border-border font-mono"
            autoFocus
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingAccount}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleDeleteAccount();
              }}
              disabled={deleteConfirmText !== "DELETE" || deletingAccount}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingAccount ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Permanently Delete Account"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
