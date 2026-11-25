// The only files the strict checks skip. `supabase gen types` writes types.ts,
// and the other two say on line 1 that they are generated.
export const generated = [
  "src/integrations/supabase/types.ts",
  "src/integrations/supabase/client.ts",
  "src/integrations/supabase/previewAuthStorage.ts",
];
