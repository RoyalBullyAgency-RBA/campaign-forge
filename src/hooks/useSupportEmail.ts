import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const FALLBACK_SUPPORT_EMAIL = "Francis@anchor-software.com";

export function useSupportEmail(): string {
  const { data } = useQuery({
    queryKey: ["public-setting", "support_email"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_public_app_setting", { p_key: "support_email" });
      if (error) return FALLBACK_SUPPORT_EMAIL;
      if (typeof data === "string" && data.trim()) return data;
      return FALLBACK_SUPPORT_EMAIL;
    },
    staleTime: 5 * 60 * 1000,
  });
  return data ?? FALLBACK_SUPPORT_EMAIL;
}
