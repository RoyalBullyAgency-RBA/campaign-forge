import type { LegalSection } from "@/components/legal/LegalLayout";
import { APP_NAME, COMPANY_NAME, SUPPORT_EMAIL } from "@/lib/brand";

export const dataDeletionIntro = (
  <>
    <p>
      This page explains how to delete your data from {APP_NAME}, how to disconnect the Service from
      Meta, and what to expect after a deletion request.
    </p>
  </>
);

export const dataDeletionSections: LegalSection[] = [
  {
    id: "delete-account",
    heading: `Delete the entire ${APP_NAME} account`,
    body: (
      <>
        <ol>
          <li>Sign in to your account.</li>
          <li>Open <strong>Settings</strong>.</li>
          <li>Scroll to <strong>Danger Zone</strong> and choose <strong>Delete My Account</strong>.</li>
          <li>Confirm by typing <strong>DELETE</strong> when prompted.</li>
        </ol>
        <p>
          Account deletion is permanent. It removes your account and associated data, subject to limited lawful retention
          described below.
        </p>
      </>
    ),
  },
  {
    id: "disconnect-meta",
    heading: "Disconnect Meta without deleting the application account",
    body: (
      <>
        <p>
          <strong>When Meta connections are enabled</strong>, you will be able to disconnect from within the Service:
        </p>
        <ol>
          <li>Sign in.</li>
          <li>Open <strong>Settings → Integrations / Social Connections</strong>.</li>
          <li>Choose <strong>Disconnect</strong> for the Meta account you want to remove.</li>
        </ol>
        <p>
          Disconnecting removes the stored Meta credentials for that connection, disables future scheduled publishing for
          it, and removes connected-account metadata according to the retention policy.
        </p>
      </>
    ),
  },
  {
    id: "revoke-through-meta",
    heading: "Revoke through Meta",
    body: (
      <>
        <p>You can also remove the app directly from Meta:</p>
        <ul>
          <li>
            On Facebook: <em>Settings &amp; privacy → Settings → Apps and Websites</em>, then remove {APP_NAME}.
          </li>
          <li>
            On Instagram: <em>Settings → Apps and Websites</em>, then remove {APP_NAME}.
          </li>
        </ul>
        <p>
          Meta may notify us via a deauthorization or deletion callback so we can remove associated Meta Platform data
          on our side.
        </p>
      </>
    ),
  },
  {
    id: "manual-request",
    heading: "Manual deletion request",
    body: (
      <>
        <p>
          If you cannot sign in, email <strong><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></strong> with the subject line
          <strong> "{APP_NAME} Data Deletion Request"</strong>.
        </p>
        <p>
          Include only the minimum information needed to locate and verify your account (for example, the email
          address on file). <strong>Do not send your Meta password or any access tokens</strong> — we do not need
          them and will never ask for them.
        </p>
      </>
    ),
  },
  {
    id: "what-is-deleted",
    heading: "What is deleted",
    body: (
      <>
        <p>Removal of a Meta connection deletes:</p>
        <ul>
          <li>Encrypted Meta access credentials for that connection.</li>
          <li>Selected destination metadata (Page / Instagram identifiers and names).</li>
          <li>Pending scheduled targets tied to that connection.</li>
          <li>Other Meta Platform data associated with that connection.</li>
        </ul>
        <p>Full-account deletion additionally removes:</p>
        <ul>
          <li>Your profile and authentication records.</li>
          <li>User-owned campaigns, avatars, products, generated assets, and uploaded files.</li>
          <li>
            Team-owned content is subject to team ownership and transfer rules — content owned by a team you do not own
            may remain with that team.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "what-may-remain",
    heading: "What may remain",
    body: (
      <>
        <p>Some information may be retained for limited periods where required, including:</p>
        <ul>
          <li>Minimal security, fraud-prevention, legal, dispute, and audit records.</li>
          <li>Backups, which are cycled out on a defined schedule.</li>
        </ul>
        <p>
          Posts you have already published to Meta remain on Meta until you delete them there, or until a future
          supported post-management feature removes them at your direction.
        </p>
      </>
    ),
  },
  {
    id: "request-status",
    heading: "Deletion request status",
    body: (
      <p>
        A future update will display a confirmation code and status link here after a Meta deletion callback is
        processed. Until then, we will confirm completion of manual deletion requests by email reply.
      </p>
    ),
  },
  {
    id: "contact",
    heading: "Contact",
    body: (
      <ul>
        <li><strong>{COMPANY_NAME}</strong></li>
        <li>[Business Address]</li>
        <li>Privacy: <strong><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></strong></li>
        <li>Support: <strong><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></strong></li>
      </ul>
    ),
  },
];
