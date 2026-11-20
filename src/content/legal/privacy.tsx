import type { LegalSection } from "@/components/legal/LegalLayout";
import { APP_NAME, COMPANY_NAME, SUPPORT_EMAIL } from "@/lib/brand";

export const privacyIntro = (
  <>
    <p>
      This Privacy Policy describes how <strong>{COMPANY_NAME}</strong> ("we", "us", or "our") collects,
      uses, and shares information when you use {APP_NAME} (the "Service"), including our web
      application, its AI generation features, and any optional third-party integrations you choose to connect.
    </p>
    <p>
      By using the Service you agree to the practices described here. If you do not agree, do not use the Service.
    </p>
  </>
);

export const privacySections: LegalSection[] = [
  {
    id: "information-we-collect",
    heading: "Information we collect",
    body: (
      <>
        <p>We collect the following categories of information:</p>
        <ul>
          <li>
            <strong>Account information</strong> — email address, full name, profile preferences, and authentication
            records used to sign you in and secure your account.
          </li>
          <li>
            <strong>Content and campaign information</strong> — avatars / ideal customer profiles, products, campaign
            briefs, prompts, uploaded reference files, generated text and images, edits you make, and content of
            custom AI chats.
          </li>
          <li>
            <strong>Team information</strong> — team membership, invitations, roles, shared files, and activity within
            a team workspace.
          </li>
          <li>
            <strong>Technical information</strong> — browser and device data, IP address as present in platform logs,
            timestamps, security events, job logs, and error diagnostics used to operate and troubleshoot the Service.
          </li>
          <li>
            <strong>Optional Meta integration data (when enabled)</strong> — your Meta app-scoped user ID, selected
            Facebook Page identifiers and names, linked Instagram Professional account identifiers and usernames,
            granted permissions, connection status, encrypted access credentials, scheduled post content, publication
            status, Meta post/container IDs, and public post links.
          </li>
        </ul>
        <p>
          Connecting a Meta account is <strong>optional</strong>. We never receive or store your Facebook or Instagram
          password. Meta connections use Meta's official authorization flow.
        </p>
      </>
    ),
  },
  {
    id: "how-we-use-information",
    heading: "How we use information",
    body: (
      <ul>
        <li>Provide, maintain, and secure your account and workspace.</li>
        <li>Generate and edit campaign assets using configured AI providers based on your inputs.</li>
        <li>Operate team collaboration, sharing, and invitations.</li>
        <li>
          When you have connected a Meta account, schedule and publish content only to the destinations you expressly
          select.
        </li>
        <li>Troubleshoot issues, prevent abuse, maintain audit logs, and improve reliability.</li>
        <li>Communicate service, account, and security notices.</li>
      </ul>
    ),
  },
  {
    id: "ai-processing",
    heading: "AI processing",
    body: (
      <>
        <p>
          To generate the output you request, your inputs and reference materials may be transmitted to configured
          AI and image-generation providers (such as the Lovable AI Gateway and other providers we may use).
        </p>
        <p>
          AI output can be inaccurate, incomplete, or unsuitable. You are responsible for reviewing every generated
          asset before using or publishing it. We do not make claims about whether providers train on data unless
          that is contractually verified with the specific provider.
        </p>
      </>
    ),
  },
  {
    id: "meta-platform-data",
    heading: "Meta Platform data",
    body: (
      <>
        <p>When you connect a Meta account, we use Meta Platform data only to:</p>
        <ul>
          <li>Establish and maintain the connection you authorized.</li>
          <li>Display the Facebook Pages and Instagram Professional accounts eligible as destinations.</li>
          <li>Perform publishing that you have expressly selected and authorized.</li>
        </ul>
        <p>
          The Service does not publish content unless you have selected the content, chosen the destination, and
          confirmed immediate publication or a scheduled time. Access credentials are stored encrypted, used only
          server-side, and are never displayed back to users.
        </p>
        <p>
          You can disconnect Meta at any time from Settings, revoke the app from Meta's Apps and Websites settings,
          or request deletion (see the <a href="/data-deletion">Data Deletion</a> page).
        </p>
      </>
    ),
  },
  {
    id: "sharing-and-service-providers",
    heading: "Sharing and service providers",
    body: (
      <>
        <p>We share information with service providers who help us run the Service, including:</p>
        <ul>
          <li>Supabase / Lovable Cloud for database, authentication, storage, and Edge Functions.</li>
          <li>Lovable AI Gateway, Leonardo AI, and other configured AI providers for text and image generation.</li>
          <li>Meta Platforms, Inc. when you connect an account or publish content.</li>
          <li>Operational providers required to host, secure, monitor, and support the Service.</li>
        </ul>
        <p>
          We may disclose information if required by law, valid legal process, or to protect rights, safety, and
          property. In a merger, acquisition, or sale of assets, information may be transferred as part of that
          transaction, subject to this Policy.
        </p>
        <p>
          <strong>We do not sell personal information.</strong> We do not make broader advertising or profiling claims
          that we have not verified.
        </p>
      </>
    ),
  },
  {
    id: "data-security",
    heading: "Data security",
    body: (
      <>
        <p>
          We use reasonable administrative, technical, and organizational safeguards designed to protect information,
          including encryption in transit and restricted internal access. When the Meta integration is enabled, Meta
          access tokens are stored encrypted at rest and used only server-side.
        </p>
        <p>No system can guarantee absolute security. You are responsible for keeping your credentials confidential.</p>
      </>
    ),
  },
  {
    id: "retention",
    heading: "Retention",
    body: (
      <ul>
        <li>Account and campaign data is retained while your account is active or as needed to provide the Service.</li>
        <li>
          Following a valid deletion request, we delete or anonymize personal data subject to legal, fraud-prevention,
          security, dispute-resolution, and backup obligations.
        </li>
        <li>
          Scheduled but unpublished Meta content and Meta credentials are removed when the applicable connection is
          deleted.
        </li>
      </ul>
    ),
  },
  {
    id: "user-choices-and-rights",
    heading: "Your choices and rights",
    body: (
      <>
        <p>You may:</p>
        <ul>
          <li>Update your profile in Settings.</li>
          <li>Delete your account from Settings → Danger Zone.</li>
          <li>Disconnect Meta from Settings (when the integration is enabled), or revoke it in Meta.</li>
          <li>
            Submit privacy requests to <strong><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></strong>.
          </li>
        </ul>
        <p>
          Depending on where you live, you may have rights to access, correct, delete, restrict, or port your personal
          data, and to lodge a complaint with your local supervisory authority. Revoking Meta permission prevents future
          publishing but does not automatically delete posts already published on Facebook or Instagram.
        </p>
      </>
    ),
  },
  {
    id: "international-processing",
    heading: "International processing",
    body: (
      <p>
        Your information may be processed in countries where we or our service providers operate. We rely on applicable
        legal safeguards for international transfers where required by law.
      </p>
    ),
  },
  {
    id: "children",
    heading: "Children",
    body: (
      <p>
        The Service is not directed to children under 13, or the minimum applicable digital-consent age in your
        jurisdiction. If you believe a child has provided us personal information, contact <strong><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></strong>.
      </p>
    ),
  },
  {
    id: "third-party-links",
    heading: "Third-party links and services",
    body: (
      <p>
        The Service may link to or integrate with third-party services, including Meta. Those services are governed by
        their own terms and privacy practices, which we do not control.
      </p>
    ),
  },
  {
    id: "changes",
    heading: "Changes to this policy",
    body: (
      <p>
        We may update this Privacy Policy from time to time. Material changes will be indicated by updating the
        Effective Date above and, where appropriate, by additional notice within the Service.
      </p>
    ),
  },
  {
    id: "contact",
    heading: "Contact",
    body: (
      <>
        <p>Questions or requests? Contact us at:</p>
        <ul>
          <li><strong>{COMPANY_NAME}</strong></li>
          <li>[Business Address]</li>
          <li>Privacy: <strong><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></strong></li>
          <li>Support: <strong><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></strong></li>
        </ul>
      </>
    ),
  },
];
