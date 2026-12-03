import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ScheduleSelector } from "@/components/schedule-selector";
import type { Slot } from "@/lib/schedule-coverage";

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  function EditableSchedule() {
    const [selection, setSelection] = useState<Slot[]>([]);
    return (
      <ScheduleSelector
        weekdays={["M", "T", "W", "R", "F"]}
        startHour={8}
        endHour={9}
        resolution={15}
        selection={selection}
        onChange={setSelection}
      />
    );
  }

  act(() => root.render(<EditableSchedule />));
  const grid = container.querySelector('[role="grid"]');
  Object.defineProperty(grid, "setPointerCapture", { value: vi.fn() });
  container.querySelectorAll('[role="gridcell"]').forEach((cell, index) => {
    const column = index % 5;
    const row = Math.floor(index / 5);
    vi.spyOn(cell, "getBoundingClientRect").mockReturnValue(
      new DOMRect(50 + column * 40, 20 + row * 10, 40, 10),
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function pointer(target: Element, type: string, clientX = 0, clientY = 0) {
  const event = new MouseEvent(type, {
    bubbles: true,
    button: 0,
    clientX,
    clientY,
  });
  Object.defineProperties(event, {
    isPrimary: { value: true },
    pointerId: { value: 1 },
  });
  act(() => {
    target.dispatchEvent(event);
  });
}

it("commits a quarter-hour selection started at the edge of a cell", () => {
  const cell = container.querySelectorAll('[role="gridcell"]')[5]!;
  const button = cell.querySelector("button")!;
  const grid = cell.closest('[role="grid"]')!;

  pointer(cell, "pointerdown");
  expect(button.getAttribute("aria-pressed")).toBe("true");
  pointer(grid, "pointerup");
  expect(button.getAttribute("aria-pressed")).toBe("true");
});

it("keeps the selection when capture transfers from the button to the grid", () => {
  const button = container.querySelectorAll("button")[2]!;
  const grid = button.closest('[role="grid"]')!;

  pointer(button, "pointerdown");
  pointer(button, "lostpointercapture");
  pointer(grid, "pointerup");
  expect(button.getAttribute("aria-pressed")).toBe("true");
});

function selectedIndices() {
  return Array.from(container.querySelectorAll("button")).flatMap(
    (button, index) =>
      button.getAttribute("aria-pressed") === "true" ? [index] : [],
  );
}

it("commits the range shown in the drag preview", () => {
  const first = container.querySelector("button")!;
  const grid = first.closest('[role="grid"]')!;

  pointer(first, "pointerdown", 70, 25);
  pointer(grid, "pointermove", 70, 45);
  expect(selectedIndices()).toEqual([0, 5, 10]);

  pointer(grid, "pointerup", 70, 25);
  expect(selectedIndices()).toEqual([0, 5, 10]);
});

it.each([
  { start: 5, x: 270 },
  { start: 9, x: 30 },
])(
  "selects all five weekdays when dragged outside the grid from slot $start",
  ({ start, x }) => {
    const button = container.querySelectorAll("button")[start]!;
    const grid = button.closest('[role="grid"]')!;

    pointer(button, "pointerdown");
    pointer(grid, "pointermove", x, 35);
    expect(selectedIndices()).toEqual([5, 6, 7, 8, 9]);

    pointer(grid, "pointerup", x, 35);
    expect(selectedIndices()).toEqual([5, 6, 7, 8, 9]);
  },
);

it("selects the entire grid when dragged beyond its bottom corner", () => {
  const first = container.querySelector("button")!;
  const grid = first.closest('[role="grid"]')!;

  pointer(first, "pointerdown", 70, 25);
  pointer(grid, "pointermove", 270, 75);
  pointer(grid, "pointerup", 270, 75);

  expect(selectedIndices()).toHaveLength(20);
});

it("commits a drag that continues outside the grid after losing capture", () => {
  const first = container.querySelector("button")!;
  const grid = first.closest('[role="grid"]')!;

  pointer(first, "pointerdown", 70, 25);
  pointer(grid, "pointermove", 110, 25);
  pointer(grid, "lostpointercapture", 110, 25);
  pointer(document.body, "pointermove", 270, 25);
  expect(selectedIndices()).toEqual([0, 1, 2, 3, 4]);

  pointer(document.body, "pointerup", 270, 25);
  expect(selectedIndices()).toEqual([0, 1, 2, 3, 4]);
});

it("uses the release position for a drag with no movement event", () => {
  const first = container.querySelector("button")!;

  pointer(first, "pointerdown", 70, 25);
  pointer(document.body, "pointerup", 230, 25);
  expect(selectedIndices()).toEqual([0, 1, 2, 3, 4]);
});

it("discards an interrupted drag and accepts the next one", () => {
  const first = container.querySelector("button")!;

  pointer(first, "pointerdown", 70, 25);
  pointer(document.body, "pointermove", 230, 25);
  pointer(document.body, "pointercancel", 230, 25);
  expect(selectedIndices()).toEqual([]);

  pointer(first, "pointerdown", 70, 25);
  pointer(document.body, "pointerup", 70, 25);
  expect(selectedIndices()).toEqual([0]);
});

it("edits a half-hour as a pair without changing other saved quarter-hours", () => {
  const onChange = vi.fn();
  const selection: Slot[] = [
    { day: "M", hour: 8.25 },
    { day: "M", hour: 8.75 },
  ];
  function renderHalfHourSchedule(slots: Slot[]) {
    act(() =>
      root.render(
        <ScheduleSelector
          weekdays={["M"]}
          startHour={8}
          endHour={9}
          resolution={30}
          selection={slots}
          onChange={onChange}
        />,
      ),
    );
  }

  renderHalfHourSchedule(selection);
  let first = container.querySelector("button")!;
  expect(container.querySelectorAll("button")).toHaveLength(2);
  expect(first.getAttribute("aria-label")).toBe("Monday, 8:00 AM to 8:30 AM");
  expect(first.getAttribute("aria-pressed")).toBe("mixed");
  act(() => first.click());
  expect(onChange).toHaveBeenLastCalledWith([
    ...selection,
    { day: "M", hour: 8 },
  ]);

  renderHalfHourSchedule([...selection, { day: "M", hour: 8 }]);
  first = container.querySelector("button")!;
  expect(first.getAttribute("aria-pressed")).toBe("true");
  act(() => first.click());
  expect(onChange).toHaveBeenLastCalledWith([{ day: "M", hour: 8.75 }]);
});
