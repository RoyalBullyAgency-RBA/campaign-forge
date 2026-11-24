import { NeverDisplayedMark } from "@/v2/components/States";
import { NEVER_DISPLAYED, type Field } from "@/v2/data";

/** The names of some fields, never what's in them. */
export function FieldNames({ label, fields }: { label: string; fields: Field[] }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
      {fields.map((field) => (
        <li key={field.key} className="inline-flex items-center gap-2">
          {field.label}
          {field.neverDisplayed && <NeverDisplayedMark>{NEVER_DISPLAYED}</NeverDisplayedMark>}
        </li>
      ))}
    </ul>
  );
}
