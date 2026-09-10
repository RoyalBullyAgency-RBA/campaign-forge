## Root cause

"Apply All" in `AiFormGuide` loops `msg.suggestions.forEach(s => handleApply(s, msgIdx))`. Each `handleApply` calls the parent's `onApplySuggestion(field, value)`, which does `setPendingSuggestion({ field, value })` (Avatars/Products) or `set({ [field]: value })` reading stale `form` (Campaign wizard). React batches these N synchronous state updates into one — only the **last** suggestion survives. That's why Apply All appears to only apply one field (or none, if the form `useEffect` dedupes same object).

Single-chip clicks work because they trigger only one update.

## Fix — apply suggestions as a batch

Change the contract from "one field at a time" to "a list of fields", so a single state update carries the whole batch.

### 1. `src/components/shared/AiFormGuide.tsx`
- Replace prop `onApplySuggestion: (field, value) => void` with `onApplySuggestions: (items: Array<{ field: string; value: unknown }>) => void`.
- Individual chip click → call with a 1-item array.
- "Apply All" button → call once with all currently-unapplied suggestions, then mark them all applied in a single `setAppliedKeys` update.

### 2. `src/components/avatars/AvatarForm.tsx` and `src/components/products/ProductForm.tsx`
- Change prop from `pendingSuggestion` (single) to `pendingSuggestions: { id: number; items: Array<{field, value}> } | null`.
- `useEffect` keyed on `pendingSuggestions` loops `items.forEach(({field, value}) => setValue(field, value, { shouldValidate: true }))`. Using a fresh `id` per batch guarantees the effect re-runs even when the same field is re-applied.

### 3. `src/pages/user/AvatarsPage.tsx` and `src/pages/user/ProductsPage.tsx`
- State becomes `pendingSuggestions` with `{ id, items }` shape.
- `onApplySuggestions={(items) => setPendingSuggestions({ id: Date.now(), items })}`.

### 4. `src/components/campaigns/CreateCampaignWizard.tsx`
- Replace `handleAiSuggestion(field, value)` with `handleAiSuggestions(items)` that builds a single patch object and calls `set(patch)` once, mapping known fields (`name`, `objective`, `notes`).

## What does NOT change

- Edge function `ai-form-guide` (response shape stays the same).
- Form validation, submit logic, sample-data fill, individual chip UI / "✓ Applied" behaviour.
- AuthContext, schemas, or any other page.

## Verification

- Open Create Avatar, send a description, click "Apply All N Fields" → every field (name, industry, pain_points, demographics, etc.) populates at once.
- Same for Create Product and the Campaign wizard.
- Individual chip clicks still apply one field and still show "✓ Applied".
