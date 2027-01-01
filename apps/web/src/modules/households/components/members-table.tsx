import { Badge } from "@/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/ui/table";
import { formatIsoDate, formatShortDate } from "@/lib/format-date";

import type { HouseholdMember, HouseholdRole } from "../membership";
import type { LeavingHousehold } from "./leave-household-dialog";
import { MemberRowActions } from "./member-row-actions";
import { t } from "../strings";

function roleLabel(role: HouseholdRole): string {
  return t.casa.roles[role];
}

function startLabel(ownStart: string | undefined): string {
  return ownStart === undefined ? t.casa.analysisStart.followsHousehold : formatIsoDate(ownStart);
}

export function MembersTable({
  members,
  currentUserId,
  viewerRole,
  timeZone,
  household,
  ownStarts,
  todayIso,
}: {
  members: HouseholdMember[];
  currentUserId: string;
  viewerRole: HouseholdRole;
  timeZone: string;
  household: LeavingHousehold;
  ownStarts: Readonly<Record<string, string>>;
  todayIso: string;
}) {
  const isLastMember = members.length === 1;

  return (
    <Table stackOnNarrow data-tour="household.members">
      <TableHeader>
        <TableRow>
          <TableHead className="text-muted-foreground text-[11px] tracking-wide uppercase">
            {t.casa.table.name}
          </TableHead>
          <TableHead className="text-muted-foreground text-[11px] tracking-wide uppercase">
            {t.casa.table.email}
          </TableHead>
          <TableHead className="text-muted-foreground text-[11px] tracking-wide uppercase">
            {t.casa.table.role}
          </TableHead>
          <TableHead className="text-muted-foreground text-[11px] tracking-wide uppercase">
            {t.casa.table.joined}
          </TableHead>
          <TableHead className="text-muted-foreground text-[11px] tracking-wide uppercase">
            {t.casa.table.calculationsFrom}
          </TableHead>
          <TableHead className="text-muted-foreground text-right text-[11px] tracking-wide uppercase">
            {t.casa.table.actions}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {members.map((member) => (
          <TableRow key={member.id} className="h-[var(--density-row)]">
            <TableCell card="title" className="font-medium">
              {member.name}
            </TableCell>
            <TableCell label={t.casa.table.email} className="text-muted-foreground">
              {member.email}
            </TableCell>
            <TableCell label={t.casa.table.role}>
              <Badge variant={member.role === "owner" ? "default" : "outline"}>
                {roleLabel(member.role)}
              </Badge>
            </TableCell>
            <TableCell
              label={t.casa.table.joined}
              className="text-muted-foreground whitespace-nowrap tabular-nums"
            >
              {formatShortDate(member.joinedAt, timeZone)}
            </TableCell>
            <TableCell
              label={t.casa.table.calculationsFrom}
              className="text-muted-foreground whitespace-nowrap tabular-nums"
            >
              {startLabel(ownStarts[member.id])}
            </TableCell>
            <TableCell card="menu" className="text-right">
              <MemberRowActions
                member={member}
                currentUserId={currentUserId}
                viewerRole={viewerRole}
                isLastMember={isLastMember}
                household={household}
                ownStart={ownStarts[member.id] ?? null}
                todayIso={todayIso}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
