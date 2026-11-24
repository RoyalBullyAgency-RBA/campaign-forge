import { useId } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ROLE_SUMMARY, ROLES, type Role } from "@/v2/data";

type Props = {
  role: Role;
  onRole: (role: Role) => void;
  /** Why a role can't be given, or null when it can. */
  whyNot: (role: Role) => string | null;
};

/** Chooses a role. One that can't be given is there, disabled, with the reason below. */
export function RoleField({ role, onRole, whyNot }: Props) {
  const id = useId();
  const reasons = [...new Set(ROLES.map(whyNot).filter((reason) => reason !== null))];
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>Role</Label>
      <Select value={role} onValueChange={(next) => onRole(next as Role)}>
        <SelectTrigger id={id} aria-describedby={`${id}-means`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="motion-reduce:!animate-none">
          {ROLES.map((each) => (
            <SelectItem key={each} value={each} disabled={!!whyNot(each)} className="min-h-10">
              {each}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div id={`${id}-means`} className="grid gap-1 text-sm text-muted-foreground">
        <p>{ROLE_SUMMARY[role]}</p>
        {reasons.map((reason) => (
          <p key={reason}>{reason}</p>
        ))}
      </div>
    </div>
  );
}
