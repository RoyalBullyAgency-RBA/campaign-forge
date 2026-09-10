import { LegalLayout } from "@/components/legal/LegalLayout";
import { privacyIntro, privacySections } from "@/content/legal/privacy";

export default function PrivacyPage() {
  return (
    <LegalLayout
      title="Privacy Policy"
      metaDescription="How Anchor Campaign Generator collects, uses, and protects your information, including optional Meta Platform data."
      intro={privacyIntro}
      effectiveDate="[Effective Date]"
      sections={privacySections}
      ownerNotice="Starter copy only. Replace every [Bracketed Placeholder] and obtain legal review before Meta App Review."
    />
  );
}
