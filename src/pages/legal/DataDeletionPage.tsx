import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { LegalLayout } from "@/components/legal/LegalLayout";
import { dataDeletionIntro, dataDeletionSections } from "@/content/legal/dataDeletion";
import { supabase } from "@/integrations/supabase/client";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import { APP_NAME } from "@/lib/brand";

interface DeletionStatus {
  confirmation_code: string;
  status: string;
  requested_at: string;
  completed_at: string | null;
}

function StatusLookup({ initialCode }: { initialCode: string | null }) {
  const [code, setCode] = useState(initialCode ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DeletionStatus | null>(null);

  const lookup = async (c: string) => {
    if (!c || !/^[a-f0-9]{16,128}$/i.test(c)) {
      setError("Enter the confirmation code you received from Meta or our data-deletion callback.");
      return;
    }
    setError(null);
    setLoading(true);
    setResult(null);
    try {
      // Routed through the shared client so the project ref follows configuration
      // rather than a literal. The function is GET-only and verify_jwt = false.
      const { data, error: fnError } = await supabase.functions.invoke<DeletionStatus>(
        `meta-deletion-status?code=${encodeURIComponent(c)}`,
        { method: "GET" },
      );
      if (fnError) {
        const status = fnError instanceof FunctionsHttpError ? fnError.context.status : undefined;
        if (status === 404) setError("No deletion request matches that code.");
        else if (status === 429) setError("Too many lookups. Please wait a minute and try again.");
        else setError("Could not look up that deletion request.");
      } else {
        setResult(data);
      }
    } catch {
      setError("Network error. Please retry.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode) void lookup(initialCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  return (
    <div className="rounded-xl border border-border bg-card/40 p-5 space-y-3 my-6">
      <h3 className="text-base font-semibold text-foreground">Check a deletion request</h3>
      <p className="text-xs text-muted-foreground">
        If Meta or our data-deletion callback issued you a confirmation code, paste it here to see the current status.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          lookup(code.trim());
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Confirmation code"
          className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm font-mono"
          autoComplete="off"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check status"}
        </button>
      </form>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {result && (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs pt-2 border-t border-border">
          <dt className="text-muted-foreground">Confirmation code</dt>
          <dd className="font-mono break-all">{result.confirmation_code}</dd>
          <dt className="text-muted-foreground">Status</dt>
          <dd className="font-medium">{result.status}</dd>
          <dt className="text-muted-foreground">Requested at</dt>
          <dd>{new Date(result.requested_at).toLocaleString()}</dd>
          <dt className="text-muted-foreground">Completed at</dt>
          <dd>{result.completed_at ? new Date(result.completed_at).toLocaleString() : "—"}</dd>
        </dl>
      )}
    </div>
  );
}

export default function DataDeletionPage() {
  const [params] = useSearchParams();
  return (
    <LegalLayout
      title="Data Deletion"
      metaDescription={`How to delete your ${APP_NAME} account, disconnect Meta, and request removal of your data.`}
      intro={dataDeletionIntro}
      effectiveDate="[Effective Date]"
      sections={dataDeletionSections}
      ownerNotice="Starter copy only. Replace every [Bracketed Placeholder] before Meta App Review."
      extraTop={<StatusLookup initialCode={params.get("code")} />}
    />
  );
}
