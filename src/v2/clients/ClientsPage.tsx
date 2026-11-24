import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/v2/components/Page";

export default function ClientsPage() {
  return (
    <PageHeader
      title="Clients"
      actions={
        <Button asChild>
          <Link to="/v2/clients/new">Add client</Link>
        </Button>
      }
    />
  );
}
