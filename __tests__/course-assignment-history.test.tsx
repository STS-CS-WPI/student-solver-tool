import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CourseAssignmentHistory } from "@/app/dashboard/manage-courses/course-assignment-history";

const { useQuery } = vi.hoisted(() => ({ useQuery: vi.fn() }));
vi.mock("@/trpc/react", () => ({
  api: { courses: { getAssignmentHistory: { useQuery } } },
}));
afterEach(() => vi.clearAllMocks());

describe("course assignment history", () => {
  it("renders term-specific sections and assignments, including unassigned sections", () => {
    useQuery.mockReturnValue({
      data: [
        {
          id: "past",
          year: 2025,
          termLetter: "B",
          sections: [
            {
              id: "one",
              courseSection: "01",
              professor: { name: "Professor One" },
              assignments: [
                {
                  id: "assignment",
                  staff: {
                    name: "Assistant One",
                    email: "assistant@example.com",
                  },
                },
              ],
            },
            {
              id: "two",
              courseSection: "02",
              professor: null,
              assignments: [],
            },
          ],
        },
      ],
    });
    const html = renderToStaticMarkup(
      <CourseAssignmentHistory sectionId="current" />,
    );
    expect(useQuery).toHaveBeenCalledWith({ sectionId: "current" });
    for (const text of [
      "2025",
      "B",
      "Section",
      "01",
      "02",
      "Professor One",
      "Assistant One",
      "assistant@example.com",
      "No staff assigned.",
    ]) {
      expect(html).toContain(text);
    }
  });

  it("handles loading, failure and empty history", () => {
    for (const [result, message] of [
      [{ isPending: true }, "Loading assignment history"],
      [{ isError: true }, "Could not load assignment history"],
      [{ data: [] }, "No past assignments found"],
    ] as const) {
      useQuery.mockReturnValue(result);
      expect(
        renderToStaticMarkup(<CourseAssignmentHistory sectionId="current" />),
      ).toContain(message);
    }
  });
});
