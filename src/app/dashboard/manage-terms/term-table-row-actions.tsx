"use client";
import {
  BookPlusIcon,
  CalendarIcon,
  EditIcon,
  LockIcon,
  PowerIcon,
  PowerOffIcon,
  Trash2Icon,
  TriangleAlertIcon,
  UnlockIcon,
  UserPlusIcon,
} from "lucide-react";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { UploadAllowedUsersForm } from "@/components/dashboard/upload-allowed-users-form";
import { SyncSectionsForm } from "@/components/dashboard/sync-sections-form";
import type { TermRow } from "./columns";
import { api } from "@/trpc/react";
import { toast } from "sonner";
import { Confirm } from "@/components/confirm-action-wrapper";
import {
  RowActionsMenu,
  useRowActionsMenu,
} from "@/components/data-table/row-actions-menu";
import { TermDialogForm } from "./term-form";

export function TermTableRowActions({ term }: { term: TermRow }) {
  const rowMenu = useRowActionsMenu<
    "edit" | "users" | "sections" | "publish" | "unpublish" | "delete"
  >();
  const utils = api.useUtils();

  const deleteTerm = api.term.deleteTerm.useMutation({
    onSuccess: () => toast.success("Term deleted."),
    onError: (error) => toast.error(error.message),
    onSettled: () => utils.term.invalidate(),
  });

  async function refreshPublication() {
    await Promise.all([utils.term.invalidate(), utils.dashboard.invalidate()]);
  }

  const publishTerm = api.term.publishTerm.useMutation({
    onSuccess: async () => {
      toast.success("Term published.");
      await refreshPublication();
    },
    onError: (error) => toast.error(error.message),
  });

  const unpublishTerm = api.term.unpublishTerm.useMutation({
    onSuccess: async () => {
      toast.success("Term unpublished.");
      await refreshPublication();
    },
    onError: (error) => toast.error(error.message),
  });

  function preferenceLockCallbacks(status: "locked" | "unlocked") {
    return {
      onSuccess: async ({ count }: { count: number }) => {
        toast.success(
          `Preferences ${status} for ${count} ${count === 1 ? "user" : "users"}.`,
        );
        await Promise.all([
          utils.staff.getAllUsers.invalidate(),
          utils.dashboard.solverAlertInfo.invalidate(),
        ]);
      },
      onError: (error: { message: string }) => toast.error(error.message),
    };
  }

  const lockAll = api.staff.lockAllStaffPreferences.useMutation(
    preferenceLockCallbacks("locked"),
  );
  const unlockAll = api.staff.unlockAllStaffPreferences.useMutation(
    preferenceLockCallbacks("unlocked"),
  );

  const activateTerm = api.term.activateTerm.useMutation({
    onSuccess: () => toast.success("Term activated."),
    onError: (error) => toast.error(error.message),
    onSettled: () => utils.term.invalidate(),
  });

  const deactivateTerm = api.term.deactivateTerm.useMutation({
    onSuccess: () => toast.success("Term deactivated."),
    onError: (error) => toast.error(error.message),
    onSettled: () => utils.term.invalidate(),
  });

  return (
    <>
      <RowActionsMenu label={`Actions for ${term.name}`} {...rowMenu.menuProps}>
        <DropdownMenuItem onSelect={() => rowMenu.openDialog("edit")}>
          <EditIcon aria-hidden="true" />
          Edit term
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => rowMenu.openDialog("users")}>
          <UserPlusIcon aria-hidden="true" />
          Add users
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => rowMenu.openDialog("sections")}>
          <BookPlusIcon aria-hidden="true" />
          Add sections
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() =>
            term.active
              ? deactivateTerm.mutate({ id: term.id })
              : activateTerm.mutate({ id: term.id })
          }
          disabled={activateTerm.isPending || deactivateTerm.isPending}
        >
          {term.active ? (
            <PowerOffIcon aria-hidden="true" />
          ) : (
            <PowerIcon aria-hidden="true" />
          )}
          {term.active ? "Deactivate term" : "Activate term"}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() =>
            rowMenu.openDialog(term.published ? "unpublish" : "publish")
          }
          disabled={publishTerm.isPending || unpublishTerm.isPending}
          variant={term.published ? "destructive" : "default"}
        >
          {term.published ? (
            <TriangleAlertIcon aria-hidden="true" />
          ) : (
            <CalendarIcon aria-hidden="true" />
          )}
          {term.published ? "Unpublish term" : "Publish term"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => lockAll.mutate({ termId: term.id })}
          disabled={lockAll.isPending}
        >
          <LockIcon aria-hidden="true" />
          Lock all user preferences
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => unlockAll.mutate({ termId: term.id })}
          disabled={unlockAll.isPending}
        >
          <UnlockIcon aria-hidden="true" />
          Unlock all user preferences
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => rowMenu.openDialog("delete")}
          disabled={term.active || deleteTerm.isPending}
          variant="destructive"
        >
          <Trash2Icon aria-hidden="true" />
          Delete term
        </DropdownMenuItem>
      </RowActionsMenu>
      <TermDialogForm
        term={term}
        {...rowMenu.getDialogProps("edit")}
        {...rowMenu.dialogContentProps}
      />
      <UploadAllowedUsersForm
        termId={term.id}
        {...rowMenu.getDialogProps("users")}
        {...rowMenu.dialogContentProps}
      >
        {null}
      </UploadAllowedUsersForm>
      <SyncSectionsForm
        termId={term.id}
        year={term.year}
        termLetter={term.termLetter}
        {...rowMenu.getDialogProps("sections")}
        {...rowMenu.dialogContentProps}
      >
        {null}
      </SyncSectionsForm>
      <Confirm
        {...rowMenu.getDialogProps("publish")}
        {...rowMenu.dialogContentProps}
        title="Publish term?"
        description="Staff and professors will be able to view this term's assignments."
        confirmLabel="Publish term"
        action={() => publishTerm.mutate({ id: term.id })}
      />
      <Confirm
        {...rowMenu.getDialogProps("unpublish")}
        {...rowMenu.dialogContentProps}
        title="Unpublish term?"
        description="Staff and professors will no longer be able to view this term's assignments."
        confirmLabel="Unpublish term"
        confirmVariant="destructive"
        action={() => unpublishTerm.mutate({ id: term.id })}
      />
      <Confirm
        {...rowMenu.getDialogProps("delete")}
        {...rowMenu.dialogContentProps}
        title="Delete term?"
        description={`This permanently deletes ${term.name}, including its course sections, assignments, and saved preferences.`}
        confirmLabel="Delete term"
        confirmVariant="destructive"
        action={() => deleteTerm.mutate({ id: term.id })}
      />
    </>
  );
}
