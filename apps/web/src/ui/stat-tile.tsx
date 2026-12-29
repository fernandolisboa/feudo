export type StatTileView = { label: string; value: string; meta: string | null };

export function StatTile({ label, value, meta }: StatTileView) {
  return (
    <div className="bg-card @container min-w-0">
      <div className="flex flex-col gap-1 p-2.5 @[12rem]:p-4">
        <p className="text-muted-foreground text-[12px]">{label}</p>
        <p className="font-heading text-[length:clamp(14px,11cqi,26px)] wrap-anywhere tabular-nums">
          {value.replaceAll("\u00a0", " ")}
        </p>
        {meta ? <p className="text-muted-foreground text-[13px] tabular-nums">{meta}</p> : null}
      </div>
    </div>
  );
}
