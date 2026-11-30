"use client";

import {
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type Ref,
  type RefObject,
} from "react";
import { ChevronDownIcon, ChevronUpIcon, ClockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatLocalTimeInput, parseLocalTimeInput } from "@/lib/date-time";

const timeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});
const { hourCycle } = timeFormatter.resolvedOptions();
const twelveHour = hourCycle === "h11" || hourCycle === "h12";
const hoursPerCycle = twelveHour ? 12 : 24;
const minHour = hourCycle === "h12" || hourCycle === "h24" ? 1 : 0;
const maxHour = minHour + hoursPerCycle - 1;
const minutesPerDay = 24 * 60;
const timeSegmentPattern = /^\d{1,2}$/;

function parseTimeSegment(value: string, min: number, max: number) {
  const number = Number(value);
  return timeSegmentPattern.test(value) && number >= min && number <= max
    ? number
    : undefined;
}

function timeDate(hours: number, minutes: number) {
  return new Date(Date.UTC(2000, 0, 1, hours, minutes));
}

function dayPeriod(hour: number) {
  return timeFormatter
    .formatToParts(timeDate(hour, 0))
    .find((part) => part.type === "dayPeriod")?.value;
}

const periods = [
  { value: "am", label: dayPeriod(0) ?? "AM" },
  { value: "pm", label: dayPeriod(12) ?? "PM" },
] as const;

function editTime(time: ReturnType<typeof parseLocalTimeInput>) {
  const hour = time?.hours ?? 0;
  return {
    hour: time
      ? String(((hour - minHour + hoursPerCycle) % hoursPerCycle) + minHour)
      : "",
    minute: time ? String(time.minutes).padStart(2, "0") : "",
    period: hour < 12 ? ("am" as const) : ("pm" as const),
  };
}

function TimeSegment({
  id,
  label,
  placeholder,
  value,
  min,
  max,
  errorId,
  inputRef,
  previousInput,
  nextInput,
  onChange,
  onStep,
}: {
  id: string;
  label: "Hour" | "Minute";
  placeholder: string;
  value: string;
  min: number;
  max: number;
  errorId?: string;
  inputRef: Ref<HTMLInputElement>;
  previousInput?: RefObject<HTMLInputElement | null>;
  nextInput?: RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
  onStep: (direction: 1 | -1) => void;
}) {
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const { currentTarget: input, key } = event;

    if (key === "ArrowUp" || key === "ArrowDown") {
      event.preventDefault();
      onStep(key === "ArrowUp" ? 1 : -1);
      return;
    }

    const previous = previousInput?.current;
    if (key === "Backspace" && input.value === "" && previous) {
      event.preventDefault();
      previous.focus();
      previous.select();
      return;
    }

    if (
      (key !== "ArrowLeft" && key !== "ArrowRight") ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      input.selectionStart !== input.selectionEnd
    ) {
      return;
    }

    const movingRight = key === "ArrowRight";
    const adjacent = movingRight ? nextInput?.current : previous;
    const edge = movingRight ? input.value.length : 0;
    if (!adjacent || input.selectionStart !== edge) return;

    event.preventDefault();
    adjacent.focus();
    const caret = movingRight ? 0 : adjacent.value.length;
    adjacent.setSelectionRange(caret, caret);
  }

  return (
    <>
      <Label className="sr-only" htmlFor={id}>
        {label}
      </Label>
      <ButtonGroup orientation="vertical" className="min-w-0 flex-1">
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-label={`Increase ${label.toLowerCase()}`}
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onStep(1)}
        >
          <ChevronUpIcon aria-hidden="true" />
        </Button>
        <Input
          ref={inputRef}
          id={id}
          role="spinbutton"
          className="h-10 px-0 text-center text-2xl font-medium tabular-nums md:text-2xl"
          inputMode="numeric"
          maxLength={2}
          placeholder={placeholder}
          required
          value={value}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={parseTimeSegment(value, min, max)}
          aria-invalid={!!errorId}
          aria-describedby={errorId}
          onChange={(event) => {
            const nextValue = event.currentTarget.value;
            if (nextValue === "" || timeSegmentPattern.test(nextValue)) {
              onChange(nextValue);
            }
          }}
          onKeyDown={handleKeyDown}
        />
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-label={`Decrease ${label.toLowerCase()}`}
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onStep(-1)}
        >
          <ChevronDownIcon aria-hidden="true" />
        </Button>
      </ButtonGroup>
    </>
  );
}

export function TimePicker({
  value,
  onChange,
  onBlur,
  label,
  disabled,
  "aria-invalid": ariaInvalid,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  label: string;
  disabled?: boolean;
  "aria-invalid"?: boolean;
}) {
  const id = useId();
  const hourInput = useRef<HTMLInputElement>(null);
  const minuteInput = useRef<HTMLInputElement>(null);
  const time = parseLocalTimeInput(value);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => editTime(time));
  const [submitted, setSubmitted] = useState(false);

  const selectedTime = time
    ? timeFormatter.format(timeDate(time.hours, time.minutes))
    : "Pick time";
  const hour = parseTimeSegment(draft.hour, minHour, maxHour);
  const minute = parseTimeSegment(draft.minute, 0, 59);
  const periodOffset = twelveHour && draft.period === "pm" ? 12 : 0;
  const localHour = ((hour ?? 0) % hoursPerCycle) + periodOffset;
  const errorId = `${id}-error`;
  let error: string | undefined;
  if (submitted) {
    if (hour === undefined)
      error = `Enter an hour from ${minHour} to ${maxHour}.`;
    else if (minute === undefined) error = "Enter a minute from 0 to 59.";
  }

  function changeHour(value: string) {
    setDraft((current) => ({ ...current, hour: value }));

    const nextHour = parseTimeSegment(value, minHour, maxHour);
    if (
      nextHour === undefined ||
      (value.length === 1 && nextHour * 10 <= maxHour)
    ) {
      return;
    }

    minuteInput.current?.focus();
    minuteInput.current?.select();
  }

  function step(offset: number) {
    const currentMinutes = localHour * 60 + (minute ?? 0);
    const nextMinutes =
      (currentMinutes + offset + minutesPerDay) % minutesPerDay;
    setDraft(
      editTime({
        hours: Math.floor(nextMinutes / 60),
        minutes: nextMinutes % 60,
      }),
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();

    if (hour === undefined || minute === undefined) {
      setSubmitted(true);
      (hour === undefined ? hourInput : minuteInput).current?.focus();
      return;
    }

    onChange(formatLocalTimeInput(localHour, minute));
    onBlur();
    setOpen(false);
  }

  return (
    <Popover
      modal
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setDraft(editTime(time));
          setSubmitted(false);
        }
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="min-w-0 justify-start font-normal"
          disabled={disabled}
          aria-label={`${label}, ${selectedTime}`}
          aria-invalid={ariaInvalid}
          onBlur={onBlur}
        >
          <ClockIcon aria-hidden="true" />
          <span className="truncate">{selectedTime}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-52 max-w-(--radix-popover-content-available-width) p-3"
        aria-label={label}
        onOpenAutoFocus={(event) => {
          const field = hourInput.current;
          if (!field) return;
          event.preventDefault();
          field.focus();
          field.select();
        }}
      >
        <form className="space-y-3" onSubmit={submit} noValidate>
          <div className="flex items-center gap-2">
            <TimeSegment
              id={`${id}-hour`}
              label="Hour"
              placeholder="HH"
              value={draft.hour}
              min={minHour}
              max={maxHour}
              errorId={submitted && hour === undefined ? errorId : undefined}
              inputRef={hourInput}
              nextInput={minuteInput}
              onChange={changeHour}
              onStep={(direction) => step(direction * 60)}
            />
            <span
              aria-hidden="true"
              className="text-muted-foreground text-xl select-none"
            >
              :
            </span>
            <TimeSegment
              id={`${id}-minute`}
              label="Minute"
              placeholder="MM"
              value={draft.minute}
              min={0}
              max={59}
              errorId={
                submitted && hour !== undefined && minute === undefined
                  ? errorId
                  : undefined
              }
              inputRef={minuteInput}
              previousInput={hourInput}
              onChange={(value) =>
                setDraft((current) => ({ ...current, minute: value }))
              }
              onStep={step}
            />
            {twelveHour && (
              <ToggleGroup
                type="single"
                orientation="vertical"
                variant="outline"
                size="sm"
                spacing={0}
                aria-label="Time period"
                className="shrink-0"
                value={draft.period}
                onValueChange={(period) => {
                  if (period === "am" || period === "pm") {
                    setDraft((current) => ({ ...current, period }));
                  }
                }}
              >
                {periods.map(({ value: period, label: periodLabel }) => (
                  <ToggleGroupItem key={period} value={period}>
                    {periodLabel}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
          </div>
          {error && <FieldError id={errorId}>{error}</FieldError>}
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            className="w-full"
          >
            Set time
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
