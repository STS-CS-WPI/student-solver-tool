"use client";

import { useState, type Ref } from "react";
import { CalendarIcon } from "lucide-react";
import { TimePicker } from "@/components/time-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { formatLocalTimeInput, withLocalTime } from "@/lib/date-time";

function getParts(value: Date | null) {
  return {
    date: value ?? undefined,
    time: value
      ? formatLocalTimeInput(value.getHours(), value.getMinutes())
      : "",
    timestamp: value?.getTime() ?? null,
  };
}

export function DateTimePicker({
  id,
  value,
  onChange,
  onBlur,
  disabled,
  timeLabel,
  ref,
  "aria-invalid": ariaInvalid,
}: {
  id: string;
  value: Date | null;
  onChange: (value: Date | null) => void;
  onBlur: () => void;
  disabled?: boolean;
  timeLabel: string;
  ref?: Ref<HTMLButtonElement>;
  "aria-invalid": boolean;
}) {
  const [open, setOpen] = useState(false);
  const [parts, setParts] = useState(() => getParts(value));

  if (parts.timestamp !== (value?.getTime() ?? null)) {
    setParts(getParts(value));
  }

  function update(date: Date | undefined, time: string) {
    if (
      value &&
      date?.toDateString() === value.toDateString() &&
      time === parts.time
    ) {
      return;
    }

    const nextValue = date
      ? withLocalTime(date, time, value?.getTimezoneOffset())
      : null;
    setParts({ date, time, timestamp: nextValue?.getTime() ?? null });
    onChange(nextValue);
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
      <Popover modal open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            ref={ref}
            type="button"
            variant="outline"
            disabled={disabled}
            aria-invalid={ariaInvalid}
            onBlur={onBlur}
            className="min-w-0 justify-start font-normal"
          >
            <CalendarIcon aria-hidden="true" />
            <span className="truncate">
              {parts.date
                ? parts.date.toLocaleDateString(undefined, {
                    dateStyle: "medium",
                  })
                : "Pick a date"}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-auto p-0"
          align="start"
          aria-label="Choose a date"
          onOpenAutoFocus={(event) => {
            if (!(event.target instanceof HTMLElement)) return;
            const day = event.target.querySelector<HTMLButtonElement>(
              'button[tabindex="0"]',
            );
            if (!day) return;
            event.preventDefault();
            day.focus();
          }}
        >
          <Calendar
            mode="single"
            required
            selected={parts.date}
            defaultMonth={parts.date}
            onSelect={(date) => {
              update(date, parts.time);
              setOpen(false);
              onBlur();
            }}
          />
        </PopoverContent>
      </Popover>
      <TimePicker
        disabled={disabled}
        label={timeLabel}
        aria-invalid={ariaInvalid}
        value={parts.time}
        onChange={(time) => update(parts.date, time)}
        onBlur={onBlur}
      />
    </div>
  );
}
