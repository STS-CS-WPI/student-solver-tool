"use client";

import type { Day } from "@prisma/client";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { cn } from "@/lib/utils";
import { slotToKey, type Slot } from "@/lib/schedule-coverage";

const weekdayNames: Record<Day, string> = {
  M: "Monday",
  T: "Tuesday",
  W: "Wednesday",
  R: "Thursday",
  F: "Friday",
};

type ScheduleSlotMap<T> = Readonly<Partial<Record<string, T>>>;
type ScheduleResolution = 15 | 30 | 60;

export interface ScheduleCellAppearance {
  className?: string;
  style?: CSSProperties;
  label: string;
}

export interface ScheduleSelectorProps {
  weekdays: readonly Day[];
  startHour: number;
  endHour: number;
  resolution: ScheduleResolution;
  className?: string;
  ariaLabel?: string;
  selection?: readonly Slot[];
  onChange?: (selection: Slot[]) => void;
  appearance?: {
    bySlot: ScheduleSlotMap<ScheduleCellAppearance>;
    default: ScheduleCellAppearance;
    onInspectSlot?: (slot: Slot | null) => void;
  };
}

type Drag = {
  pointerId: number;
  start: number;
  end: number;
  startX: number;
  startY: number;
  hasPreviewedRange: boolean;
  select: boolean;
};

const hourFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  hour: "numeric",
  hour12: true,
});
const minuteFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function formatTime(minute: number, includeMinutes: boolean) {
  return (includeMinutes ? minuteFormatter : hourFormatter).format(
    minute * 60_000,
  );
}

function createRows({
  weekdays,
  startMinute,
  endMinute,
  resolution,
}: {
  weekdays: readonly Day[];
  startMinute: number;
  endMinute: number;
  resolution: ScheduleResolution;
}) {
  return Array.from(
    { length: (endMinute - startMinute) / resolution },
    (_, row) => {
      const minute = startMinute + row * resolution;
      return {
        hourLabel:
          minute % 60 === 0 || row === 0
            ? formatTime(minute, minute % 60 !== 0)
            : null,
        cells: weekdays.map((day) => {
          const slot = { day, hour: minute / 60 };
          return {
            slot,
            // One display block can cover several stored quarter-hour slots.
            parts: Array.from({ length: resolution / 15 }, (_, part) => {
              const slot = { day, hour: (minute + part * 15) / 60 };
              return { slot, key: slotToKey(slot) };
            }),
            label: `${weekdayNames[day]}, ${formatTime(minute, true)} to ${formatTime(minute + resolution, true)}`,
          };
        }),
      };
    },
  );
}

function inRectangle(
  index: number,
  start: number,
  end: number,
  columnCount: number,
) {
  const row = Math.floor(index / columnCount);
  const column = index % columnCount;
  const startRow = Math.floor(start / columnCount);
  const endRow = Math.floor(end / columnCount);
  const startColumn = start % columnCount;
  const endColumn = end % columnCount;

  return (
    row >= Math.min(startRow, endRow) &&
    row <= Math.max(startRow, endRow) &&
    column >= Math.min(startColumn, endColumn) &&
    column <= Math.max(startColumn, endColumn)
  );
}

export function ScheduleSelector(props: ScheduleSelectorProps) {
  const { weekdays, startHour, endHour, resolution } = props;
  const startMinute = startHour * 60;
  const endMinute = endHour * 60;
  if (resolution !== 15 && resolution !== 30 && resolution !== 60) {
    throw new RangeError("Schedule resolution must be 15, 30, or 60 minutes.");
  }
  if (
    !Number.isSafeInteger(startMinute) ||
    !Number.isSafeInteger(endMinute) ||
    startMinute < 0 ||
    endMinute > 1440 ||
    startMinute >= endMinute ||
    startMinute % resolution !== 0 ||
    endMinute % resolution !== 0
  ) {
    throw new RangeError(
      "Schedule bounds must fall on display-slot boundaries within one day.",
    );
  }
  if (new Set(weekdays).size !== weekdays.length) {
    throw new RangeError("Schedule weekdays must be unique.");
  }
  if (weekdays.length === 0) return null;

  return (
    <ScheduleGrid
      key={JSON.stringify([weekdays, startMinute, endMinute, resolution])}
      {...props}
    />
  );
}

function ScheduleGrid({
  weekdays,
  startHour,
  endHour,
  resolution,
  className,
  ariaLabel,
  selection = [],
  onChange,
  appearance,
}: ScheduleSelectorProps) {
  const startMinute = startHour * 60;
  const endMinute = endHour * 60;
  const { rows, cells, closingLabel } = useMemo(() => {
    const rows = createRows({
      weekdays,
      startMinute,
      endMinute,
      resolution,
    });
    return {
      rows,
      cells: rows.flatMap((row) => row.cells),
      closingLabel: formatTime(endMinute, endMinute % 60 !== 0),
    };
  }, [weekdays, startMinute, endMinute, resolution]);
  const columnCount = weekdays.length;
  const [focusedSlot, setFocusedSlot] = useState(0);
  const [preview, setPreview] = useState<Drag | null>(null);
  const drag = useRef<Drag | null>(null);
  const firstCell = useRef<HTMLDivElement>(null);
  const lastCell = useRef<HTMLDivElement>(null);
  const onInspectSlot = onChange ? undefined : appearance?.onInspectSlot;
  const canInspect = onInspectSlot !== undefined;
  const inspectCallback = useRef(onInspectSlot);
  const inspection = useRef<{
    pointer: number | null;
    focus: number | null;
    active: number | null;
  }>({ pointer: null, focus: null, active: null });

  useLayoutEffect(() => {
    inspectCallback.current = onInspectSlot;
  });

  useLayoutEffect(() => {
    if (!canInspect) return;

    return () => {
      const hadActiveSlot = inspection.current.active !== null;
      inspection.current = { pointer: null, focus: null, active: null };
      if (hadActiveSlot) inspectCallback.current?.(null);
    };
  }, [canInspect]);

  const selected = new Map(selection.map((slot) => [slotToKey(slot), slot]));

  function commit(start: number, end: number, select: boolean) {
    cells.forEach(({ parts }, index) => {
      if (!inRectangle(index, start, end, columnCount)) return;

      for (const { slot, key } of parts) {
        if (select) selected.set(key, { ...slot });
        else selected.delete(key);
      }
    });
    onChange?.([...selected.values()]);
  }

  function slotAt(target: EventTarget | null, grid: HTMLElement) {
    const cell =
      target instanceof Element
        ? target.closest<HTMLElement>("[data-slot]")
        : null;
    return cell && grid.contains(cell) ? Number(cell.dataset.slot) : null;
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!onChange || !event.isPrimary || event.button !== 0 || drag.current)
      return;

    const grid = event.currentTarget;
    const index = slotAt(event.target, grid);
    const cell = index === null ? undefined : cells[index];
    if (index === null || !cell) return;

    event.preventDefault();
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && grid.contains(active))
      active.blur();
    setFocusedSlot(index);

    const next = {
      pointerId: event.pointerId,
      start: index,
      end: index,
      startX: event.clientX,
      startY: event.clientY,
      hasPreviewedRange: false,
      select: !cell.parts.every(({ key }) => selected.has(key)),
    };
    drag.current = next;
    setPreview(next);
    grid.setPointerCapture(event.pointerId);
  }

  function slotAtPoint(clientX: number, clientY: number) {
    const first = firstCell.current?.getBoundingClientRect();
    const last = (
      lastCell.current ?? firstCell.current
    )?.getBoundingClientRect();
    if (!first || !last) return null;

    // The schedule has equal-width day columns and equal-height time rows.
    // Clamp each axis so dragging outside the grid still reaches its edges.
    const width = last.right - first.left;
    const height = last.bottom - first.top;
    if (width <= 0 || height <= 0) return null;
    const column = Math.min(
      columnCount - 1,
      Math.max(0, Math.floor(((clientX - first.left) / width) * columnCount)),
    );
    const row = Math.min(
      rows.length - 1,
      Math.max(0, Math.floor(((clientY - first.top) / height) * rows.length)),
    );
    return row * columnCount + column;
  }

  function handlePointerMove(event: globalThis.PointerEvent) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;

    const end = slotAtPoint(event.clientX, event.clientY);
    if (end === null || end === current.end) return;

    const next = { ...current, end, hasPreviewedRange: true };
    drag.current = next;
    setPreview(next);
  }

  useLayoutEffect(() => {
    if (!onChange) return;

    function cancelDrag() {
      drag.current = null;
      setPreview(null);
    }

    function handleRelease(event: globalThis.PointerEvent) {
      const current = drag.current;
      if (!current || current.pointerId !== event.pointerId) return;

      cancelDrag();
      if (event.type === "pointercancel") return;

      // Preserve the preview once the drag has highlighted a range.
      const end =
        !current.hasPreviewedRange &&
        (event.clientX !== current.startX || event.clientY !== current.startY)
          ? (slotAtPoint(event.clientX, event.clientY) ?? current.end)
          : current.end;
      setFocusedSlot(end);
      commit(current.start, end, current.select);
    }

    // Listen outside the grid as well, in case it loses pointer capture.
    window.addEventListener("pointermove", handlePointerMove, true);
    window.addEventListener("pointerup", handleRelease, true);
    window.addEventListener("pointercancel", handleRelease, true);
    window.addEventListener("blur", cancelDrag);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove, true);
      window.removeEventListener("pointerup", handleRelease, true);
      window.removeEventListener("pointercancel", handleRelease, true);
      window.removeEventListener("blur", cancelDrag);
    };
  });

  function moveFocus(event: KeyboardEvent<HTMLElement>, index: number) {
    const column = index % columnCount;
    let next = index;
    switch (event.key) {
      case "ArrowLeft":
        next -= Number(column > 0);
        break;
      case "ArrowRight":
        next += Number(column < columnCount - 1);
        break;
      case "ArrowUp":
        next -= columnCount;
        break;
      case "ArrowDown":
        next += columnCount;
        break;
      case "Home":
        next = event.ctrlKey ? 0 : index - column;
        break;
      case "End":
        next = event.ctrlKey
          ? cells.length - 1
          : index + columnCount - column - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    const cell = event.currentTarget
      .closest('[role="grid"]')
      ?.querySelector<HTMLElement>(`[data-slot="${next}"]`);
    (cell?.querySelector("button") ?? cell)?.focus();
  }

  function inspect(source: "pointer" | "focus", index: number | null) {
    const state = inspection.current;
    state[source] = index;
    const next = index ?? state[source === "pointer" ? "focus" : "pointer"];
    if (next === state.active) return;

    state.active = next;
    onInspectSlot?.(next === null ? null : (cells[next]?.slot ?? null));
  }

  return (
    <div className={cn("w-full", className)}>
      <div
        role="grid"
        aria-label={ariaLabel ?? "Weekly schedule"}
        aria-readonly={!onChange}
        className="grid w-full pb-2 select-none"
        style={{
          gridTemplateColumns: `auto repeat(${columnCount}, minmax(0, 1fr))`,
        }}
        onPointerDown={onChange ? handlePointerDown : undefined}
        onPointerOver={
          onInspectSlot
            ? (event) =>
                inspect("pointer", slotAt(event.target, event.currentTarget))
            : undefined
        }
        onPointerLeave={
          onInspectSlot ? () => inspect("pointer", null) : undefined
        }
        onFocus={
          onInspectSlot
            ? (event) => {
                const index = slotAt(event.target, event.currentTarget);
                if (index !== null) setFocusedSlot(index);
                inspect("focus", index);
              }
            : undefined
        }
        onBlur={
          onInspectSlot
            ? (event) =>
                inspect(
                  "focus",
                  slotAt(event.relatedTarget, event.currentTarget),
                )
            : undefined
        }
      >
        <div role="row" className="col-span-full grid grid-cols-subgrid">
          <div role="columnheader" aria-label="Time" />
          {weekdays.map((day) => (
            <div
              key={day}
              role="columnheader"
              aria-label={weekdayNames[day]}
              className="text-center text-sm font-medium"
            >
              {day}
            </div>
          ))}
        </div>
        <div role="rowgroup" className="col-span-full grid grid-cols-subgrid">
          {rows.map(({ cells: rowCells, hourLabel }, row) => (
            <div
              key={row}
              role="row"
              className="col-span-full grid grid-cols-subgrid"
              style={{
                height: `calc(var(--schedule-hour-height, 40px) * ${resolution / 60})`,
              }}
            >
              <div
                role="rowheader"
                className="grid pr-2 text-right text-xs font-medium whitespace-nowrap"
              >
                {hourLabel && (
                  <span className="col-start-1 row-start-1 h-0 self-start">
                    <span className="block -translate-y-1/2">{hourLabel}</span>
                  </span>
                )}
                {row === rows.length - 1 && (
                  <span className="col-start-1 row-start-1 h-0 self-end">
                    <span className="block -translate-y-1/2">
                      {closingLabel}
                    </span>
                  </span>
                )}
              </div>
              {rowCells.map(({ parts, label }, day) => {
                const index = row * columnCount + day;
                const cellClass = cn(
                  "border-r-border/70 h-full min-h-0 border-r border-b",
                  (startMinute + (row + 1) * resolution) % 60 === 0
                    ? "border-b-border"
                    : "border-b-border/50",
                  row === 0 && day === 0 && "rounded-tl-md",
                  row === 0 && day === columnCount - 1 && "rounded-tr-md",
                  row === rows.length - 1 && day === 0 && "rounded-bl-md",
                  row === rows.length - 1 &&
                    day === columnCount - 1 &&
                    "rounded-br-md",
                );

                const inPreview =
                  preview &&
                  inRectangle(index, preview.start, preview.end, columnCount);
                const pressed = inPreview
                  ? preview.select
                  : parts.every(({ key }) => selected.has(key));
                const partial =
                  !inPreview &&
                  !pressed &&
                  parts.some(({ key }) => selected.has(key));
                const statuses = appearance
                  ? parts.map(
                      ({ key }) => appearance.bySlot[key] ?? appearance.default,
                    )
                  : [];
                const status = statuses[0];
                const mixedStatus = statuses.some(
                  (part) => part.label !== status?.label,
                );
                const statusLabel = mixedStatus
                  ? statuses
                      .map(
                        (part, index) =>
                          `${formatTime(parts[index]!.slot.hour * 60, true)}: ${part.label}`,
                      )
                      .join("; ")
                  : (status?.label ??
                    (partial
                      ? "Partially selected"
                      : pressed
                        ? "Selected"
                        : "Unselected"));
                const selectedCellClass = cn(
                  cellClass,
                  mixedStatus
                    ? "bg-muted-foreground/35"
                    : (status?.className ??
                        (pressed
                          ? "bg-primary/85 hover:bg-primary"
                          : partial
                            ? "bg-primary/40 hover:bg-primary/60"
                            : "bg-muted hover:bg-muted/60")),
                );

                return onChange ? (
                  <div
                    key={index}
                    role="gridcell"
                    ref={
                      index === 0
                        ? firstCell
                        : index === cells.length - 1
                          ? lastCell
                          : undefined
                    }
                    data-slot={index}
                    aria-selected={pressed}
                    className="relative min-h-0 touch-none"
                  >
                    <button
                      type="button"
                      tabIndex={index === focusedSlot ? 0 : -1}
                      aria-label={label}
                      title={partial ? `${label}, ${statusLabel}` : label}
                      aria-pressed={partial ? "mixed" : pressed}
                      className={cn(
                        selectedCellClass,
                        "focus-visible:outline-ring absolute inset-0 block w-full focus-visible:outline-1 focus-visible:-outline-offset-2",
                      )}
                      style={mixedStatus ? undefined : status?.style}
                      onFocus={() => setFocusedSlot(index)}
                      onKeyDown={(event) => moveFocus(event, index)}
                      onClick={(event) => {
                        if (event.detail === 0) commit(index, index, !pressed);
                      }}
                    />
                  </div>
                ) : (
                  <div
                    key={index}
                    role="gridcell"
                    data-slot={onInspectSlot ? index : undefined}
                    tabIndex={
                      onInspectSlot
                        ? index === focusedSlot
                          ? 0
                          : -1
                        : undefined
                    }
                    aria-selected={appearance ? undefined : pressed}
                    aria-label={`${label}, ${statusLabel}`}
                    title={appearance || partial ? statusLabel : undefined}
                    className={cn(
                      selectedCellClass,
                      onInspectSlot &&
                        "focus-visible:outline-ring focus-visible:outline-1 focus-visible:-outline-offset-2",
                    )}
                    style={mixedStatus ? undefined : status?.style}
                    onKeyDown={
                      onInspectSlot
                        ? (event) => moveFocus(event, index)
                        : undefined
                    }
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
