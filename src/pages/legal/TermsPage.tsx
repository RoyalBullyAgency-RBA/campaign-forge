import { LegalLayout } from "@/components/legal/LegalLayout";
import { termsIntro, termsSections } from "@/content/legal/terms";

export default function TermsPage() {
  return (
    <LegalLayout
      title="Terms of Service"
      metaDescription="Terms and conditions for using Anchor Campaign Generator, including AI output, teams, and Meta publishing."
      intro={termsIntro}
      effectiveDate="[Effective Date]"
      sections={termsSections}
      ownerNotice="Starter copy only. Replace every [Bracketed Placeholder] and obtain legal review before public launch."
    />
  );
}
