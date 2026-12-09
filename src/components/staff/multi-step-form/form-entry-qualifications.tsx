"use client";
import React, { useEffect, useMemo, useState } from "react";
import { api } from "@/trpc/react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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

interface FormEntryQualificationsProps {
  userId: string;
  termId: string;
  courses: StudentFormCourse[];
  prevData: string[];
  onChange: (selectedSectionIds: string[]) => void;
  onNext: () => void;
  onBack: () => void;
  onSubmit: () => void;
}

const FormEntryQualifications: React.FC<FormEntryQualificationsProps> = ({
  userId,
  termId,
  courses = [],
  prevData,
  onChange,
  onNext,
  onBack,
  onSubmit,
}) => {
  const utils = api.useUtils();
  const saveFormMutation = api.studentForm.saveStudentForm.useMutation({
    onError: (error) => {
      toast.error("Failed to save qualifications", {
        description: error.message,
      });
      console.error("Failed to save qualifications:", error);
    },
    onSuccess: (_data, variables) => {
      toast.success("Form saved successfully");
      void utils.studentDashboard.invalidate();
      if (
        !variables.qualifiedSectionIds ||
        variables.qualifiedSectionIds.length === 0
      ) {
        onSubmit();
      } else onNext();
    },
  });

  // Qualification is per course by default: the course checkbox covers every
  // section of the course in the term. A course can be split to pick only
  // some of its sections; saved forms open split where that was done.
  const [selectedSections, setSelectedSections] = useState<Set<string>>(
    () => new Set(prevData),
  );
  const [splitCourses, setSplitCourses] = useState<Set<string>>(() => {
    const saved = new Set(prevData);
    return new Set(
      courses
        .filter((c) => {
          const picked = c.sections.filter((s) => saved.has(s.id)).length;
          return picked > 0 && picked < c.sections.length;
        })
        .map((c) => c.code),
    );
  });
  const [expandedDescriptions, setExpandedDescriptions] = useState<Set<string>>(
    () => new Set(),
  );
  const [drawerCourse, setDrawerCourse] = useState<StudentFormCourse | null>(
    null,
  );
  const isMobile = useIsMobile();

  // derived map from course code -> section ids for quick lookup
  const courseToSectionIds = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const c of courses)
      m.set(
        c.code,
        c.sections.map((s) => s.id),
      );
    return m;
  }, [courses]);

  useEffect(() => {
    onChange(Array.from(selectedSections));
  }, [selectedSections, onChange]);

  function handleNextClick() {
    saveFormMutation.mutate({
      userId,
      termId,
      qualifiedSectionIds: Array.from(selectedSections),
    });
  }

  function isCourseSelected(course: StudentFormCourse) {
    const ids = courseToSectionIds.get(course.code) ?? [];
    if (ids.length === 0) return false;
    if (ids.every((id) => selectedSections.has(id))) return true;
    return ids.some((id) => selectedSections.has(id)) ? "indeterminate" : false;
  }

  function toggleSection(sectionId: string) {
    setSelectedSections((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  }

  function toggleSplit(course: StudentFormCourse) {
    if (splitCourses.has(course.code)) {
      // Link the sections again: qualified for one means qualified for all.
      const ids = courseToSectionIds.get(course.code) ?? [];
      if (ids.some((id) => selectedSections.has(id)))
        setSelectedSections((prev) => new Set([...prev, ...ids]));
    }
    setSplitCourses((prev) => {
      const next = new Set(prev);
      if (next.has(course.code)) next.delete(course.code);
      else next.add(course.code);
      return next;
    });
  }

  function toggleCourse(course: StudentFormCourse) {
    const ids = courseToSectionIds.get(course.code) ?? [];
    const allSelected = ids.every((id) => selectedSections.has(id));
    setSelectedSections((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        // deselect all
        for (const id of ids) next.delete(id);
      } else {
        for (const id of ids) next.add(id);
      }
      return next;
    });
  }

  function toggleDescription(courseCode: string) {
    setExpandedDescriptions((prev) => {
      const next = new Set(prev);
      if (next.has(courseCode)) next.delete(courseCode);
      else next.add(courseCode);
      return next;
    });
  }

  function clearSelections() {
    setSelectedSections(new Set());
    setSplitCourses(new Set());
  }

  return (
    <div className="space-y-4">
      <h2 className="mb-2 text-base font-semibold sm:text-lg md:text-xl">
        Select courses you are qualified to work for
      </h2>

      <Button
        onClick={clearSelections}
        disabled={selectedSections.size === 0}
        variant="destructive"
      >
        Clear
      </Button>

      <div className="grid max-h-[calc(100vh-25rem)] grid-cols-1 gap-4 overflow-y-auto pr-4">
        {courses.map((course) => {
          const courseSelected = isCourseSelected(course);
          const split = splitCourses.has(course.code);
          return (
            <div key={course.code} className="rounded-lg border shadow-sm">
              <label
                htmlFor={course.code}
                className="hover:bg-input flex w-full items-center justify-between gap-4 rounded-md p-4 text-left"
              >
                <div className="flex flex-1 items-center gap-2">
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
                  <div className="text-base font-medium sm:text-lg">
                    {course.code} - {course.title}
                  </div>
                </div>
                {course.sections.length > 1 && (
                  <Button
                    variant="link"
                    size="sm"
                    onClick={(e) => {
                      e.preventDefault();
                      toggleSplit(course);
                    }}
                  >
                    {split ? "Same for all sections" : "Choose by section"}
                  </Button>
                )}
                <Checkbox
                  id={course.code}
                  checked={courseSelected}
                  onCheckedChange={() => toggleCourse(course)}
                  aria-label={`Select ${course.code}`}
                />
              </label>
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
                    if (!split)
                      return (
                        <li key={section.id} className="p-2 font-medium">
                          {label}
                        </li>
                      );
                    return (
                      <li
                        key={section.id}
                        className="hover:bg-input flex items-center justify-between rounded-md"
                      >
                        <label
                          htmlFor={section.id}
                          className="flex w-full items-center justify-between gap-3 p-2 text-left"
                        >
                          <div className="font-medium">{label}</div>
                          <Checkbox
                            id={section.id}
                            checked={selectedSections.has(section.id)}
                            onCheckedChange={() => toggleSection(section.id)}
                            aria-label={`Select section ${section.term}${section.courseSection} for ${course.code}`}
                          />
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex justify-between">
        <Button
          onClick={onBack}
          variant="outline"
          disabled={saveFormMutation.isPending}
        >
          Back
        </Button>
        <Button onClick={handleNextClick} disabled={saveFormMutation.isPending}>
          Next
        </Button>
      </div>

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

export default FormEntryQualifications;
