import { useLocation, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

const NotFound = () => {
  const location = useLocation();

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-4">
      <h1 className="text-6xl font-bold text-gradient">404</h1>
      <p className="text-muted-foreground">
        Page not found: <code className="text-sm font-mono text-foreground/70">{location.pathname}</code>
      </p>
      <Button asChild className="gradient-primary text-primary-foreground mt-2">
        <Link to="/dashboard">Back to Dashboard</Link>
      </Button>
    </div>
  );
};

export default NotFound;
