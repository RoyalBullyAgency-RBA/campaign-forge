import { Section } from "@/v2/components/Page";
import { ErrorMessage, Loading, PreviewOnly } from "@/v2/components/States";
import { useCurrentPerson, usePeople } from "@/v2/data";
import { Invites } from "./Invites";
import { PeopleList } from "./PeopleList";

export default function PeoplePage() {
  const person = useCurrentPerson().data;
  const people = usePeople();
  if (!people.data || !person) {
    return people.isError ? (
      <ErrorMessage error={people.error} onRetry={() => void people.refetch()} />
    ) : (
      <Loading />
    );
  }

  return (
    <div className="grid gap-8">
      <h2 className="sr-only">People</h2>
      <PreviewOnly>
        Everyone but you is made up, nobody gets an email, and this page starts over when it
        reloads.
      </PreviewOnly>
      <div>
        <Section title="Everyone" description="Who can open this part of the app, and their role.">
          <PeopleList people={people.data} role={person.role} />
        </Section>
        <Section
          title="Invites"
          description="The app can't send email, so an invite is a link to copy and send yourself."
        >
          <Invites role={person.role} />
        </Section>
      </div>
    </div>
  );
}
