// What a failed action tells the person: the failure's own words, as a toast.
import { toast } from "sonner";

export function showError(error: unknown) {
  toast.error(error instanceof Error ? error.message : String(error));
}
