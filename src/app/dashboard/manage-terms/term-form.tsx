"use client";

import { useState, type ComponentProps } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { TermLetter } from "@prisma/client";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { FormDateTimePicker, FormInput, FormSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { SelectItem } from "@/components/ui/select";
import { api } from "@/trpc/react";
import { createTermInputSchema } from "@/types/form-inputs";

type TermValues = z.output<typeof createTermInputSchema>;
type EditableTerm = TermValues & { id: string };
type DirtyFields = Partial<Record<keyof TermValues, boolean>>;

function TermFields({
  term,
  isPending,
  onSubmit,
}: {
  term?: EditableTerm;
  isPending: boolean;
  onSubmit: (
    values: TermValues,
    dirtyFields: DirtyFields,
    initialTerm: EditableTerm | undefined,
  ) => void;
}) {
  const [initialTerm] = useState(term);
  const now = new Date();
  const form = useForm({
    resolver: zodResolver(createTermInputSchema),
    defaultValues: {
      year: initialTerm?.year ?? now.getFullYear(),
      termLetter: initialTerm?.termLetter ?? TermLetter.A,
      termStaffDueDate: initialTerm?.termStaffDueDate ?? now,
      termProfessorDueDate: initialTerm?.termProfessorDueDate ?? now,
    },
  });
  const { dirtyFields } = form.formState;
  const submitLabel = term ? "Save changes" : "Create term";
  const pendingLabel = term ? "Saving..." : "Creating...";

  return (
    <form
      className="space-y-6"
      onSubmit={form.handleSubmit((values) =>
        onSubmit(values, dirtyFields, initialTerm),
      )}
      aria-busy={isPending}
      noValidate
    >
      <fieldset disabled={isPending}>
        <FieldGroup>
          <FormInput
            control={form.control}
            name="year"
            label="Term year"
            type="number"
          />
          <FormSelect
            control={form.control}
            name="termLetter"
            label="Term letter"
            description="A includes the fall semester and C includes the spring semester."
          >
            {Object.values(TermLetter).map((letter) => (
              <SelectItem key={letter} value={letter}>
                {letter}
              </SelectItem>
            ))}
          </FormSelect>
          <FormDateTimePicker
            control={form.control}
            name="termStaffDueDate"
            label="Staff preference deadline"
          />
          <FormDateTimePicker
            control={form.control}
            name="termProfessorDueDate"
            label="Professor preference deadline"
          />
        </FieldGroup>
      </fieldset>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={isPending}>
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" disabled={isPending}>
          {isPending && (
            <Loader2Icon className="animate-spin" aria-hidden="true" />
          )}
          {isPending ? pendingLabel : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function TermDialogForm({
  term,
  open: controlledOpen,
  onOpenChange,
  onCloseAutoFocus,
}: {
  term?: EditableTerm;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCloseAutoFocus?: ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const utils = api.useUtils();

  function setOpen(nextOpen: boolean) {
    if (controlledOpen === undefined) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  }

  const createTerm = api.term.createTerm.useMutation({
    onError: (error) => toast.error(error.message),
    onSuccess: async () => {
      toast.success("Term created.");
      await utils.term.invalidate();
      setOpen(false);
    },
  });

  const updateTerm = api.term.updateTerm.useMutation({
    onError: (error) => {
      toast.error(error.message);
      if (error.data?.code === "CONFLICT") {
        return utils.term.getTermStats.invalidate();
      }
    },
    onSuccess: async (_, { id }) => {
      toast.success("Term updated.");
      await Promise.all([
        utils.term.invalidate(),
        utils.dashboard.getDashboardData.invalidate({ termId: id }),
        utils.dashboard.solverAlertInfo.invalidate({ termId: id }),
      ]);
      setOpen(false);
    },
  });

  const isPending = createTerm.isPending || updateTerm.isPending;

  function submit(
    values: TermValues,
    dirtyFields: DirtyFields,
    initialTerm: EditableTerm | undefined,
  ) {
    if (isPending) return;
    if (!initialTerm) {
      createTerm.mutate(values);
      return;
    }

    const labelChanged =
      dirtyFields.year === true || dirtyFields.termLetter === true;
    const changes = {
      ...(labelChanged && {
        rename: {
          from: { year: initialTerm.year, termLetter: initialTerm.termLetter },
          to: { year: values.year, termLetter: values.termLetter },
        },
      }),
      ...(dirtyFields.termStaffDueDate && {
        termStaffDueDate: values.termStaffDueDate,
      }),
      ...(dirtyFields.termProfessorDueDate && {
        termProfessorDueDate: values.termProfessorDueDate,
      }),
    };
    if (Object.keys(changes).length === 0) {
      setOpen(false);
      return;
    }
    updateTerm.mutate({ ...changes, id: initialTerm.id });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isPending) setOpen(nextOpen);
      }}
    >
      {!term && (
        <DialogTrigger asChild>
          <Button type="button">
            <PlusIcon aria-hidden="true" /> Create term
          </Button>
        </DialogTrigger>
      )}
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onCloseAutoFocus={onCloseAutoFocus}
        showCloseButton={!isPending}
      >
        <DialogHeader>
          <DialogTitle>{term ? "Edit term" : "Create term"}</DialogTitle>
          <DialogDescription>
            {term
              ? "Update the term and its preference deadlines. Deadlines use your local time."
              : "After creating the term, add users and sections, then activate it when you are ready. Deadlines use your local time."}
          </DialogDescription>
        </DialogHeader>
        <TermFields term={term} isPending={isPending} onSubmit={submit} />
      </DialogContent>
    </Dialog>
  );
}
