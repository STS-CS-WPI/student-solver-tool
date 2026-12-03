"use client";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { api, type RouterOutputs } from "@/trpc/react";
import type { TermLetter } from "@prisma/client";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { GlobalSuspense } from "@/components/global-suspense";
import { LoadingSpinner } from "@/components/loading-spinner";
import { RefetchButton } from "@/components/refetch-button";
import { Input } from "@/components/ui/input";
import { PlusIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { SectionItemSchema, type SectionItem } from "@/lib/courselisting-api";
import { SingleSectionForm } from "@/components/dashboard/single-section-form";
import { CSVDropzone } from "@/components/csv-dropzone";
import {
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

type SectionImportTarget = {
  termId: string;
  year: number;
  termLetter: TermLetter;
};

type SyncSectionsDialogProps = SectionImportTarget & {
  children?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCloseAutoFocus?: ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
};

type SectionImportFormProps = {
  target: SectionImportTarget;
  onTermRenamed: (message: string) => void;
};

function useAddSectionsMutation(onTermRenamed: (message: string) => void) {
  const utils = api.useUtils();
  const addSectionsApi = api.term.addSectionsToTerm.useMutation({
    onSuccess({ count, unresolvedProfessorNames }) {
      if (unresolvedProfessorNames.length > 0) {
        toast.warning(
          `Warning. There were ${unresolvedProfessorNames.length} unresolved professor names.`,
          {
            description: `Still added ${count} sections. Unresolved professor names: ${unresolvedProfessorNames.join(", ")}`,
          },
        );
        return;
      }
      toast.success("Added courses!");
    },
    onError(error) {
      if (error.data?.code === "CONFLICT") {
        onTermRenamed(error.message);
        return;
      }
      toast.error(error.message);
    },
    async onSettled() {
      await utils.term.invalidate();
    },
  });

  return addSectionsApi;
}

export function SyncSectionsForm({
  children = (
    <Button>
      <PlusIcon /> Add courses
    </Button>
  ),
  open,
  onOpenChange,
  onCloseAutoFocus,
  ...term
}: SyncSectionsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {children && <DialogTrigger asChild>{children}</DialogTrigger>}
      <DialogContent
        className="w-[95vw] sm:max-w-6xl"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <SyncSectionsFields {...term} />
      </DialogContent>
    </Dialog>
  );
}

function SyncSectionsFields(term: SectionImportTarget) {
  const [target] = useState(term);
  const [renameMessage, setRenameMessage] = useState<string>();
  const formProps = { target, onTermRenamed: setRenameMessage };

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          Sync sections for term {target.year} {target.termLetter}
        </DialogTitle>
        <DialogDescription>
          Add sections from the course listing API, a CSV file, or the form.
        </DialogDescription>
      </DialogHeader>
      {renameMessage ? (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertTitle>Section import is out of date</AlertTitle>
          <AlertDescription>{renameMessage}</AlertDescription>
        </Alert>
      ) : (
        <Tabs defaultValue="api">
          <TabsList>
            <TabsTrigger value="api">From API</TabsTrigger>
            <TabsTrigger value="csv">From CSV</TabsTrigger>
            <TabsTrigger value="form">Add one course</TabsTrigger>
          </TabsList>
          <TabsContent value="api">
            <CourseListingApiForm {...formProps} />
          </TabsContent>
          <TabsContent value="csv">
            <CSVCourseForm {...formProps} />
          </TabsContent>
          <TabsContent value="form">
            <GlobalSuspense>
              <OneCourseForm {...formProps} />
            </GlobalSuspense>
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}

function CSVCourseForm({ target, onTermRenamed }: SectionImportFormProps) {
  const addSectionsApi = useAddSectionsMutation(onTermRenamed);
  function handleSubmit(sections: SectionItem[]) {
    addSectionsApi.mutate({ ...target, sections });
  }

  return (
    <CSVDropzone
      onSubmit={handleSubmit}
      dedupeBy={(row) => row.courseCode + row.courseSection}
      schema={SectionItemSchema}
      disabled={addSectionsApi.isPending}
      exampleRow={{
        courseTitle: "Object-Oriented Design Concepts",
        courseCode: "CS 2102",
        description:
          "<p>Cat. IThis course introduces students to an object-oriented model of programming.Building from the design methodology covered in CS 1101/CS 1102, thiscourse shows how programs can be decomposed into classes and objects. Byemphasizing design, this course shows how to implement small defect-freeprograms and evaluate design decisions to select an optimal design under specificassumptions. Topics include inheritance, exceptions, interface, design bycontract, basic design patterns, and reuse. Students will be expected to design,implement, and debug object-oriented programs composed of multiple classesand over a variety of data structures.Recommended background: CS 1101 or CS 1102.</p>",
        courseSection: "DL02",
        enrollment: 40,
        capacity: 45,
        requiredHours: 20,
        academicLevel: "UNDERGRADUATE",
        meetingPattern: "M-T-R-F | 12:00 PM - 12:50 PM",
        professorName: "Matthew Ahrens",
      }}
    />
  );
}

function OneCourseForm({ target, onTermRenamed }: SectionImportFormProps) {
  const [professors] = api.user.getAllProfessors.useSuspenseQuery();
  const addSectionsApi = useAddSectionsMutation(onTermRenamed);

  function handleSubmit(data: SectionItem) {
    addSectionsApi.mutate({ ...target, sections: [data] });
  }

  return (
    <div className="no-scrollbar -mx-4 max-h-[50vh] overflow-y-auto px-4">
      <Card>
        <CardContent>
          <SingleSectionForm onSubmit={handleSubmit} professors={professors} />
        </CardContent>
      </Card>
    </div>
  );
}

function CourseListingApiForm({
  target,
  onTermRenamed,
}: SectionImportFormProps) {
  const utils = api.useUtils();
  const courselistingApi = api.term.getCourseListingData.useQuery(target);
  const addSectionsApi = useAddSectionsMutation(onTermRenamed);
  const error = courselistingApi.error;
  const renameMessage = error?.data?.code === "CONFLICT" ? error.message : null;

  useEffect(() => {
    if (!renameMessage) return;
    onTermRenamed(renameMessage);
    void Promise.all([
      utils.term.getTerms.invalidate(),
      utils.term.getTermStats.invalidate(),
    ]);
  }, [onTermRenamed, renameMessage, utils]);

  if (renameMessage) return null;
  if (error) {
    return (
      <Alert variant="destructive">
        <TriangleAlertIcon aria-hidden="true" />
        <AlertTitle>Could not load course sections</AlertTitle>
        <AlertDescription>{error.message}</AlertDescription>
        <AlertAction>
          <RefetchButton
            query={courselistingApi}
            iconOnly
            variant="outline"
            className="text-foreground"
          />
        </AlertAction>
      </Alert>
    );
  }
  if (!courselistingApi.data) return <LoadingSpinner />;

  const { sections } = courselistingApi.data;
  const isSubmitDisabled = sections.length === 0 || addSectionsApi.isPending;
  const anyProfessorsNotCreatedYet = sections.some(
    (c) => !c.professorIsAllowedOnTerm,
  );

  function handleSubmit() {
    addSectionsApi.mutate({
      ...target,
      sections,
      replaceExisting: true,
    });
  }

  function handleDelete(key: string) {
    utils.term.getCourseListingData.setData(target, (old) => {
      if (!old) return old;

      return {
        sections: old.sections.filter(
          (section) =>
            key !==
            section.courseSection + section.courseCode + section.courseTitle,
        ),
      };
    });
  }

  function handleRequiredHoursChange(key: string, hours: number) {
    utils.term.getCourseListingData.setData(target, (old) => {
      if (!old) return old;

      return {
        sections: old.sections.map((section) =>
          key ===
          section.courseSection + section.courseCode + section.courseTitle
            ? { ...section, requiredHours: hours }
            : section,
        ),
      };
    });
  }

  return (
    <div className="flex flex-col space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Course listing API data</CardTitle>
          <CardDescription className="flex flex-row">
            <p>
              This data is pulled from{" "}
              <a
                href="https://courselistings.wpi.edu/"
                target="_blank"
                className="hover:underline"
              >
                https://courselistings.wpi.edu
              </a>
              . Required hours specify the staff hours allocated to each
              section.
              <br />
              Submitting replaces all current sections for this term.
            </p>
          </CardDescription>
          <CardAction>
            <RefetchButton query={courselistingApi} iconOnly />
          </CardAction>
        </CardHeader>
        <CardContent>
          <div className="no-scrollbar -mx-4 max-h-[50vh] overflow-y-auto px-4">
            <SectionTable
              courses={sections}
              onRequiredHoursChange={handleRequiredHoursChange}
              onDelete={handleDelete}
            />
          </div>
        </CardContent>
      </Card>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button disabled={isSubmitDisabled}>Submit</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will replace all sections
              currently linked to this term with the sections shown here.
              {anyProfessorsNotCreatedYet &&
                " There are professors who have not yet been added to this term. This means that some sections you are about to submit will have no professor."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleSubmit}
              disabled={isSubmitDisabled}
            >
              Continue
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SectionTable({
  courses,
  onRequiredHoursChange,
  onDelete,
}: {
  courses: RouterOutputs["term"]["getCourseListingData"]["sections"];
  onRequiredHoursChange: (key: string, hours: number) => void;
  onDelete: (key: string) => void;
}) {
  return (
    <Table className="w-full">
      <TableHeader>
        <TableRow>
          <TableHead></TableHead>
          <TableHead className="w-[200px]">Title</TableHead>
          <TableHead>Professor Name</TableHead>
          <TableHead className="text-right">Enrollment</TableHead>
          <TableHead className="text-right">Required Hours</TableHead>
          <TableHead className="text-right">Action</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {courses.map(
          ({
            courseTitle,
            courseCode,
            courseSection,
            enrollment,
            requiredHours,
            capacity,
            professorName,
            professorIsAllowedOnTerm,
          }) => (
            <TableRow key={courseSection + courseCode + courseTitle}>
              <TableCell
                title={
                  !professorIsAllowedOnTerm
                    ? "Professor has not yet been added to this term."
                    : ""
                }
              >
                {!professorIsAllowedOnTerm && (
                  <TriangleAlertIcon className="text-destructive size-5" />
                )}
              </TableCell>
              <TableCell
                className="max-w-[450px] truncate whitespace-nowrap"
                title={`${courseCode}-${courseSection} ${courseTitle}`}
              >
                {courseCode}-{courseSection} {courseTitle}
              </TableCell>
              <TableCell
                title={
                  !professorIsAllowedOnTerm
                    ? "Professor has not yet been added to this term."
                    : ""
                }
                className={
                  !professorIsAllowedOnTerm
                    ? "text-muted-foreground line-through"
                    : ""
                }
              >
                {professorName}
              </TableCell>
              <TableCell className="text-right">
                {enrollment}/{capacity}
              </TableCell>
              <TableCell className="text-right">
                <Input
                  type="number"
                  min={0}
                  step={10}
                  className="inline-block w-28"
                  value={requiredHours}
                  aria-label={`Required hours for ${courseCode}-${courseSection}`}
                  onChange={(e) =>
                    onRequiredHoursChange(
                      courseSection + courseCode + courseTitle,
                      Number(e.target.value),
                    )
                  }
                />
              </TableCell>

              {/* TODO: Add edit button to perhaps select a different prof for that course */}
              <TableCell className="flex flex-row items-end justify-end space-x-2">
                <button
                  type="button"
                  className="inline-block cursor-pointer"
                  aria-label={`Remove ${courseCode}-${courseSection} from import`}
                  onClick={() =>
                    onDelete(courseSection + courseCode + courseTitle)
                  }
                >
                  <Trash2Icon className="text-destructive inline-block size-5" />
                </button>
              </TableCell>
            </TableRow>
          ),
        )}
        {courses.length === 0 && (
          <TableRow>
            <TableCell
              colSpan={6}
              className="text-muted-foreground h-10 text-center"
            >
              No sections to import.
            </TableCell>
          </TableRow>
        )}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell colSpan={5}>Number of courses</TableCell>
          <TableCell className="text-right">{courses.length}</TableCell>
        </TableRow>
        <TableRow>
          <TableCell colSpan={5}>Number of help hours needed</TableCell>
          <TableCell className="text-right">
            {courses.reduce((acc, val) => acc + val.requiredHours, 0)}
          </TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  );
}
