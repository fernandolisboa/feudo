export type StatTileView = { label: string; value: string; meta: string | null };

export function StatTile({ label, value, meta }: StatTileView) {
  return (
    <div className="bg-card flex min-w-0 flex-col gap-1 p-2.5 sm:p-4">
      <p className="text-muted-foreground text-[12px]">{label}</p>
      <p className="font-heading text-[18px] tabular-nums sm:text-[26px]">{value}</p>
      {meta ? <p className="text-muted-foreground text-[13px] tabular-nums">{meta}</p> : null}
    </div>
  );
}
