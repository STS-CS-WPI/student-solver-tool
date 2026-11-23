export const WEEKDAYS = ["M", "T", "W", "R", "F"] as const;

// Visual styles + titles for each state
export const stylesByStatus = {
  "not-needed": {
    cls: "bg-muted/40 hover:bg-muted/60",
    title: "Not needed",
  },
  "not-needed-assigned": {
    cls: "bg-amber-500/80 hover:bg-amber-500 text-amber-50",
    title: "Not needed - assigned",
  },
  "needed-assigned": {
    cls: "bg-green-600/85 hover:bg-green-600 text-green-50",
    title: "Needed - assigned",
  },
  "needed-unassigned": {
    cls: "bg-primary/85 hover:bg-primary text-red-50",
    title: "Needed - not assigned",
  },
} as const;

export function BaseScheduleSelector({
  selection = [],
  numDays = 5,
  minTime = 8,
  maxTime = 22,
  startDate = START,
  renderDateLabel = (d: Date) => (
    <div className="text-sm font-medium">{dayLetterFromDate(d)}</div>
  ),
  renderTimeLabel = (d: Date) => (
    <p className="line-clamp-1 text-sm font-medium">
      {d.toLocaleTimeString([], { hour: "numeric", hour12: true })}
    </p>
  ),
  renderDateCell = (time, _selected, setEl) => {
    const ref: React.Ref<HTMLDivElement> = (node) => {
      if (node) setEl(node);
    };

    const slot = dateToSlot(time);
    if (!slot) return <div ref={ref} className="h-4" />;
    return (
      <div
        ref={ref}
        role="gridcell"
        className={cn(
          "h-4 rounded-sm",
          "focus-visible:ring-ring/60 focus-visible:ring-2 focus-visible:outline-none",
          _selected
            ? "bg-primary/85 hover:bg-primary"
            : "bg-muted hover:bg-muted/60",
        )}
      />
    );
  },

  ...rest
}: BaseScheduleSelectorProps) {
  return (
    <ScheduleSelector
      selection={selection}
      numDays={numDays}
      minTime={minTime}
      maxTime={maxTime}
      startDate={startDate}
      renderDateLabel={renderDateLabel}
      renderTimeLabel={renderTimeLabel}
      renderDateCell={renderDateCell}
      {...rest}
    />
  );
}
