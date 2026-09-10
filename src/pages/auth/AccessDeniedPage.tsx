import { ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";

export default function AccessDeniedPage() {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-5 text-center">
      <div className="rounded-xl bg-destructive/10 p-5">
        <ShieldX className="h-10 w-10 text-destructive" />
      </div>
      <h1 className="text-2xl font-bold text-foreground">Access Denied</h1>
      <p className="text-muted-foreground max-w-sm">
        You don't have permission to view this page. This area is restricted to administrators.
      </p>
      <Button asChild className="gradient-primary text-primary-foreground mt-2">
        <Link to="/dashboard">Back to Dashboard</Link>
      </Button>
    </div>
  );
}
