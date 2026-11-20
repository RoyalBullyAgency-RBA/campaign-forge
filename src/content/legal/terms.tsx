import type { LegalSection } from "@/components/legal/LegalLayout";
import { APP_NAME, COMPANY_NAME, SUPPORT_EMAIL } from "@/lib/brand";

export const termsIntro = (
  <>
    <p>
      These Terms of Service ("Terms") govern your access to and use of {APP_NAME} (the "Service"),
      operated by <strong>{COMPANY_NAME}</strong>. By using the Service you agree to these Terms.
    </p>
  </>
);

export const termsSections: LegalSection[] = [
  {
    id: "acceptance-and-eligibility",
    heading: "Acceptance and eligibility",
    body: (
      <p>
        You must be legally able to enter into a contract to use the Service. If you use the Service on behalf of an
        organization, you represent that you have authority to bind that organization to these Terms.
      </p>
    ),
  },
  {
    id: "accounts",
    heading: "Accounts and credentials",
    body: (
      <p>
        You are responsible for the accuracy of your account information, for keeping credentials confidential, and
        for all activity under your account. Notify us at <strong><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></strong> if you suspect unauthorized use.
      </p>
    ),
  },
  {
    id: "service-description",
    heading: "The Service",
    body: (
      <p>
        The Service enables you to define brand and customer profiles, generate marketing assets with AI, collaborate
        with teammates, and — when connected — schedule and publish content to authorized destinations. Features may
        change, be added, or be removed over time.
      </p>
    ),
  },
  {
    id: "user-content",
    heading: "User content and permissions",
    body: (
      <>
        <p>
          You retain the rights you have in the content you submit. You grant us the limited, worldwide, non-exclusive,
          royalty-free rights we need to host, process, transmit, transform, generate outputs from, and — where you
          expressly direct — publish that content.
        </p>
        <p>
          You represent and warrant that you have all rights, licenses, consents, and permissions necessary for the
          files you upload, the trademarks, brands, likenesses, and products you reference, and the destinations you
          choose to publish to.
        </p>
      </>
    ),
  },
  {
    id: "ai-output",
    heading: "AI-generated output",
    body: (
      <>
        <p>
          The Service uses AI to generate text and images based on your inputs. AI output may be inaccurate, incomplete,
          similar to other users' output, or unsuitable for your purpose.
        </p>
        <p>
          You are responsible for reviewing all output for factual accuracy, claims, pricing, legal statements,
          endorsements, regulated content, intellectual-property issues, and platform suitability before use or
          publication. We do not guarantee uniqueness, copyright eligibility, or acceptance by any platform.
        </p>
      </>
    ),
  },
  {
    id: "meta-publishing",
    heading: "Meta publishing",
    body: (
      <>
        <p>When Meta publishing is enabled and you connect an account:</p>
        <ul>
          <li>You may connect only accounts, Pages, and Instagram accounts you are authorized to manage.</li>
          <li>You control the destination, content, and timing of each publication.</li>
          <li>
            You remain responsible for compliance with Meta's terms, Community Standards, advertising and branded-content
            rules, disclosure obligations, and applicable law.
          </li>
          <li>
            Scheduling does not guarantee publication. Tokens, permissions, rate limits, service availability, moderation,
            and platform rules can change and can prevent a scheduled post from succeeding.
          </li>
          <li>Where supported by Meta, the Service may apply an AI-content disclosure to published content.</li>
          <li>Disconnecting Meta prevents future publishing but does not remove posts already published.</li>
        </ul>
      </>
    ),
  },
  {
    id: "teams",
    heading: "Teams",
    body: (
      <p>
        Team owners control their workspace and connections. Authorized team admins may schedule or publish when
        enabled by the owner. All team members must use the Service consistent with these Terms and any workspace
        rules the owner sets.
      </p>
    ),
  },
  {
    id: "acceptable-use",
    heading: "Acceptable use",
    body: (
      <>
        <p>You will not use the Service to:</p>
        <ul>
          <li>Violate laws or the rights of others, or engage in deceptive, infringing, or abusive conduct.</li>
          <li>Post discriminatory, harassing, malicious, or spam content.</li>
          <li>Attempt credential theft, platform manipulation, or distribute malware.</li>
          <li>Process personal data you are not authorized to process.</li>
          <li>Bypass or attempt to bypass security, safeguards, quotas, or rate limits.</li>
        </ul>
      </>
    ),
  },
  {
    id: "third-party-services",
    heading: "Third-party services",
    body: (
      <p>
        The Service integrates with third-party services (including Meta and AI providers). Your use of those services
        is subject to their terms and privacy policies, which we do not control.
      </p>
    ),
  },
  {
    id: "suspension-and-termination",
    heading: "Suspension and termination",
    body: (
      <p>
        We may suspend or terminate access if you breach these Terms, misuse the Service, or where required by law.
        You may stop using the Service and delete your account at any time from Settings.
      </p>
    ),
  },
  {
    id: "fees",
    heading: "Fees",
    body: (
      <p>
        Any future paid plan terms, prices, and billing details will be presented at the time of purchase. This page
        does not create pricing commitments.
      </p>
    ),
  },
  {
    id: "disclaimers",
    heading: "Disclaimers",
    body: (
      <p>
        The Service is provided <strong>"as is" and "as available"</strong> without warranties of any kind, express or
        implied, to the maximum extent permitted by law, including warranties of merchantability, fitness for a
        particular purpose, non-infringement, and any warranty regarding AI-generated output.
      </p>
    ),
  },
  {
    id: "limitation-of-liability",
    heading: "Limitation of liability",
    body: (
      <p>
        To the maximum extent permitted by law, <strong>{COMPANY_NAME}</strong> and its affiliates will not be
        liable for indirect, incidental, special, consequential, exemplary, or punitive damages, or for lost profits,
        revenue, data, goodwill, or use. Aggregate liability is subject to owner and counsel review to reflect local
        legal requirements.
      </p>
    ),
  },
  {
    id: "indemnification",
    heading: "Indemnification",
    body: (
      <p>
        To the extent permitted by law, you will indemnify and hold harmless <strong>{COMPANY_NAME}</strong>,
        its affiliates, and their personnel from claims arising out of your content, your use of the Service, or your
        violation of these Terms.
      </p>
    ),
  },
  {
    id: "governing-law",
    heading: "Governing law and disputes",
    body: (
      <p>
        These Terms are governed by the laws of <strong>[Governing Law / Jurisdiction]</strong>, without regard to its
        conflict-of-laws rules. Disputes will be resolved in the courts of that jurisdiction, unless applicable law
        provides otherwise.
      </p>
    ),
  },
  {
    id: "changes",
    heading: "Changes to these Terms",
    body: (
      <p>
        We may update these Terms from time to time. Material changes will be indicated by updating the Effective Date
        above and, where appropriate, by additional notice within the Service.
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
        <li>Support: <strong><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></strong></li>
      </ul>
    ),
  },
];
