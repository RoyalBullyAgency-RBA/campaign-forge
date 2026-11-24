import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/v2/components/Page";

export default function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found" description="Nothing is at this address." />
      <Button asChild variant="outline">
        <Link to="/v2">Open the dashboard</Link>
      </Button>
    </>
  );
}
