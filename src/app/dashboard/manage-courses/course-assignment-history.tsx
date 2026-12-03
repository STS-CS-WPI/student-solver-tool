"use client";

import { api } from "@/trpc/react";
import { Button } from "@/components/ui/button";

export function CourseAssignmentHistory({ sectionId }: { sectionId: string }) {
  const history = api.courses.getAssignmentHistory.useQuery({ sectionId });

  if (history.isPending)
    return <p role="status">Loading assignment history...</p>;
  if (history.isError)
    return (
      <div role="alert">
        <p>Could not load assignment history.</p>
        <Button variant="outline" onClick={() => void history.refetch()}>
          Retry
        </Button>
      </div>
    );

  return (
    <div className="bg-muted/30 space-y-4 p-4">
      <h3 className="font-semibold">Past assignments</h3>
      {!history.data.length && (
        <p className="text-muted-foreground">
          No past assignments found for this course.
        </p>
      )}
      {history.data.map((term) => (
        <section key={term.id} className="space-y-2">
          <h4 className="font-medium">
            {term.year} {term.termLetter}
          </h4>
          {term.sections.map((section) => (
            <div key={section.id} className="rounded-md border p-3">
              <p className="font-medium">Section {section.courseSection}</p>
              <p className="text-muted-foreground text-sm">
                Professor:{" "}
                {section.professor?.name ??
                  section.professor?.email ??
                  "Unassigned"}
              </p>
              {section.assignments.length ? (
                <ul className="mt-2 list-inside list-disc text-sm">
                  {section.assignments.map((assignment) => (
                    <li key={assignment.id}>
                      {assignment.staff.name ??
                        assignment.staff.email ??
                        "Unnamed staff"}
                      {assignment.staff.name && assignment.staff.email
                        ? ` (${assignment.staff.email})`
                        : ""}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground mt-2 text-sm">
                  No staff assigned.
                </p>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
