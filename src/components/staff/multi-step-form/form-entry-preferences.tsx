"use client";
import React, { useMemo, useState } from "react";
import { api } from "@/trpc/react";
import { Button } from "@/components/ui/button";
import {
  DndContext,
  DragOverlay,
  type DragEndEvent,
  type DragStartEvent,
  useSensor,
  useSensors,
  PointerSensor,
  TouchSensor,
} from "@dnd-kit/core";
import { Draggable } from "@/components/draggable";
import { Droppable } from "@/components/droppable";
import { toast } from "sonner";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
  DrawerClose,
} from "@/components/ui/drawer";
import { InfoIcon } from "lucide-react";
import type { StudentFormCourse } from "@/types/student-form";
import { allowedPreferTokens, allowedStrongTokens } from "@/lib/constants";

type TokenType = "prefer" | "strong";

interface CoursePreferencesProps {
  userId: string;
  termId: string;
  courses?: StudentFormCourse[];
  selectedSectionIds: string[];
  prevData: Record<string, TokenType | undefined>;
  onChange: (selectedPrefs: Record<string, TokenType | undefined>) => void;
  onNext: () => void;
  onBack: () => void;
}

const FormEntryPreferences: React.FC<CoursePreferencesProps> = ({
  userId,
  termId,
  courses: coursesProp,
  selectedSectionIds,
  prevData,
  onChange,
  onNext,
  onBack,
}) => {
  const utils = api.useUtils();
  const saveFormMutation = api.studentForm.saveStudentForm.useMutation({
    onError: (error) => {
      toast.error("Failed to save preferences", {
        description: error.message,
      });
      console.error("Failed to save preferences:", error);
    },
    onSuccess: () => {
      onChange(mapping);
      toast.success("Form saved successfully");
      void utils.studentDashboard.invalidate();
      onNext();
    },
  });

  // Filter courses to only show sections that were selected in qualifications
  const filteredCourses = useMemo(() => {
    if (!coursesProp) return [];
    const selectedSet = new Set(selectedSectionIds);
    return coursesProp
      .map((course) => ({
        ...course,
        sections: course.sections.filter((s) => selectedSet.has(s.id)),
      }))
      .filter((course) => course.sections.length > 0);
  }, [coursesProp, selectedSectionIds]);

  // By default a token is placed on a course: sections of the same course in
  // a term (taught by different professors) share one preference, so the
  // token is stored on every selected section of that course. A course can be
  // split to give its sections different preferences instead.
  const [mapping, setMapping] = useState<Record<string, TokenType | undefined>>(
    () => {
      const initial: Record<string, TokenType | undefined> = {};
      for (const course of filteredCourses)
        for (const section of course.sections)
          if (prevData[section.id]) initial[section.id] = prevData[section.id];
      return initial;
    },
  );

  // Courses whose sections get their own preferences. Saved forms open split
  // when the sections of a course were given different tokens.
  const [splitCourses, setSplitCourses] = useState<Set<string>>(
    () =>
      new Set(
        filteredCourses
          .filter(
            (c) => new Set(c.sections.map((s) => prevData[s.id])).size > 1,
          )
          .map((c) => c.code),
      ),
  );

  // drag/drop handlers
  const [activeToken, setActiveToken] = useState<TokenType | null>(null);
  const [expandedDescriptions, setExpandedDescriptions] = useState<Set<string>>(
    () => new Set(),
  );
  const [drawerCourse, setDrawerCourse] = useState<StudentFormCourse | null>(
    null,
  );
  const isMobile = useIsMobile();

  const touchSensor = useSensor(TouchSensor);
  const pointerSensor = useSensor(PointerSensor);
  const sensors = useSensors(isMobile ? touchSensor : pointerSensor);

  function handleDragStart(event: DragStartEvent) {
    const { active } = event;
    const tokenType = active.id as TokenType;
    setActiveToken(tokenType);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { over, active } = event;
    setActiveToken(null);

    if (!over) return;

    const tokenType = active.id as TokenType;
    const course = filteredCourses.find((c) => c.code === over.id);
    if (course) setSectionTokens(course.sections, tokenType);
    else setSectionTokens([{ id: over.id as string }], tokenType);
  }

  function getCourseToken(course: StudentFormCourse) {
    const first = course.sections[0];
    return first ? mapping[first.id] : undefined;
  }

  function setSectionTokens(
    sections: { id: string }[],
    tokenType: TokenType | undefined,
  ) {
    setMapping((prev) => {
      const next = { ...prev };
      for (const section of sections) {
        if (tokenType) next[section.id] = tokenType;
        else delete next[section.id];
      }
      return next;
    });
  }

  function toggleSplit(course: StudentFormCourse) {
    if (splitCourses.has(course.code)) {
      // Link the sections again, keeping the strongest token given to any.
      const tokens = course.sections.map((s) => mapping[s.id]);
      setSectionTokens(
        course.sections,
        tokens.includes("strong")
          ? "strong"
          : tokens.includes("prefer")
            ? "prefer"
            : undefined,
      );
    }
    setSplitCourses((prev) => {
      const next = new Set(prev);
      if (next.has(course.code)) next.delete(course.code);
      else next.add(course.code);
      return next;
    });
  }

  function renderToken(
    token: TokenType | undefined,
    label: string,
    onRemove: () => void,
  ) {
    if (!token)
      return (
        <span className="text-muted-foreground text-sm">
          Drop preference here
        </span>
      );
    return (
      <button
        type="button"
        onClick={onRemove}
        className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ${
          token === "strong"
            ? "bg-indigo-200 text-indigo-800"
            : "bg-blue-200 text-blue-800"
        }`}
        title="Remove preference"
        aria-label={`Remove preference for ${label}`}
      >
        <span>
          {token === "strong"
            ? isMobile
              ? "★ Strong"
              : "★ Strongly Prefer"
            : "Prefer"}
        </span>
        <span className="ml-1 text-xs leading-none font-bold">x</span>
      </button>
    );
  }

  function handleDragCancel() {
    setActiveToken(null);
  }

  function handleNextClick() {
    saveFormMutation.mutate({
      userId,
      termId,
      sectionPreferences: mapping,
    });
  }

  function handleBackClick() {
    onChange(mapping);
    onBack();
  }

  // A token is spent once per course and rank, however many of the course's
  // sections it is on (the server counts the same way).
  const usedCourses = (token: TokenType) =>
    filteredCourses.filter((c) =>
      c.sections.some((s) => mapping[s.id] === token),
    ).length;
  const usedStrong = usedCourses("strong");
  const usedPrefer = usedCourses("prefer");
  const numStrongTokens = Math.max(0, allowedStrongTokens - usedStrong);
  const numPreferTokens = Math.max(0, allowedPreferTokens - usedPrefer);

  function toggleDescription(courseCode: string) {
    setExpandedDescriptions((prev) => {
      const next = new Set(prev);
      if (next.has(courseCode)) next.delete(courseCode);
      else next.add(courseCode);
      return next;
    });
  }

  function clearSelections() {
    setMapping({});
    setSplitCourses(new Set());
  }

  return (
    <div className="space-y-4">
      <DndContext
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <h2 className="mb-2 text-base font-semibold sm:text-lg md:text-xl">
          Drag preference tokens to courses you prefer to work for
        </h2>

        {/* Token area */}
        <div className="bg-secondary mb-4 flex flex-wrap items-center gap-4 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <Draggable id="prefer">
              {numPreferTokens > 0 && (
                <div
                  className="cursor-grab rounded-full bg-blue-100 px-3 py-1 text-sm font-medium text-blue-800"
                  style={isMobile ? { touchAction: "none" } : undefined}
                >
                  Prefer
                </div>
              )}
            </Draggable>
            <span className="text-muted-foreground text-sm">
              {numPreferTokens}/{allowedPreferTokens}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Draggable id="strong">
              {numStrongTokens > 0 && (
                <div
                  className="cursor-grab rounded-full bg-indigo-100 px-3 py-1 text-sm font-medium text-indigo-800"
                  style={isMobile ? { touchAction: "none" } : undefined}
                >
                  Strongly Prefer
                </div>
              )}
            </Draggable>
            <span className="text-muted-foreground text-sm">
              {numStrongTokens}/{allowedStrongTokens}
            </span>
          </div>
          {!isMobile && (
            <div className="text-muted-foreground text-sm">
              Drag a preference onto a course
            </div>
          )}
        </div>

        <Button
          onClick={clearSelections}
          disabled={Object.keys(mapping).length === 0}
          variant="destructive"
        >
          Clear
        </Button>

        {/* Section List */}
        <div className="grid max-h-[calc(100vh-31rem)] grid-cols-1 gap-4 overflow-y-auto pr-4">
          {filteredCourses.map((course) => {
            const split = splitCourses.has(course.code);
            const Card = split ? "div" : Droppable;
            return (
              <Card
                key={course.code}
                id={course.code}
                className="border-secondary bg-background rounded-lg border shadow-sm"
              >
                <div className="flex items-center justify-between gap-4 rounded-md p-4">
                  <div className="flex items-center gap-2 text-lg font-medium">
                    <Button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isMobile) {
                          setDrawerCourse(course);
                        } else {
                          toggleDescription(course.code);
                        }
                      }}
                      variant="ghost"
                      size="icon"
                      aria-label={`Course description for ${course.code}`}
                    >
                      <InfoIcon className="size-5" />
                    </Button>
                    <div>
                      {course.code} - {course.title}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {course.sections.length > 1 && (
                      <Button
                        variant="link"
                        size="sm"
                        onClick={() => toggleSplit(course)}
                      >
                        {split ? "Same for all sections" : "Choose by section"}
                      </Button>
                    )}
                    {!split &&
                      renderToken(getCourseToken(course), course.code, () =>
                        setSectionTokens(course.sections, undefined),
                      )}
                  </div>
                </div>
                {!isMobile && expandedDescriptions.has(course.code) && (
                  <div
                    className="bg-secondary border-t px-4 py-3 text-sm"
                    dangerouslySetInnerHTML={{ __html: course.description }}
                  />
                )}

                <div className="border-t p-3">
                  <ul className="space-y-2">
                    {course.sections.map((section) => {
                      const label = `${section.term}${section.courseSection} - ${section.instructor ?? "TBD"}`;
                      return (
                        <li key={section.id}>
                          {split ? (
                            <Droppable
                              id={section.id}
                              className="flex items-center justify-between rounded-md p-2"
                            >
                              <div className="font-medium">{label}</div>
                              {renderToken(
                                mapping[section.id],
                                `${section.term}${section.courseSection}`,
                                () => setSectionTokens([section], undefined),
                              )}
                            </Droppable>
                          ) : (
                            <div className="p-2 font-medium">{label}</div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </Card>
            );
          })}
        </div>

        <div className="mt-4 flex justify-between">
          <Button
            onClick={handleBackClick}
            variant="outline"
            disabled={saveFormMutation.isPending}
          >
            Back
          </Button>
          <Button
            onClick={handleNextClick}
            disabled={saveFormMutation.isPending}
          >
            Next
          </Button>
        </div>
        <DragOverlay>
          {activeToken ? (
            <div
              className={`cursor-grabbing rounded-full px-3 py-1 text-sm font-medium ${
                activeToken === "strong"
                  ? "bg-indigo-200 text-indigo-900"
                  : "bg-blue-200 text-blue-900"
              }`}
            >
              {activeToken === "strong" ? "Strongly Prefer" : "Prefer"}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <Drawer
        open={!!drawerCourse}
        onOpenChange={(open) => {
          if (!open) setDrawerCourse(null);
        }}
      >
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>
              {drawerCourse?.code} - {drawerCourse?.title}
            </DrawerTitle>
            <DrawerDescription asChild>
              <div
                dangerouslySetInnerHTML={{
                  __html: drawerCourse?.description ?? "",
                }}
              />
            </DrawerDescription>
          </DrawerHeader>
          <div className="flex justify-center p-4">
            <DrawerClose asChild>
              <Button variant="outline">Close</Button>
            </DrawerClose>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
};

export default FormEntryPreferences;
