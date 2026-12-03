import { describe, expect, it, vi } from "vitest";
import type { CtxType } from "@/server/api/trpc";

vi.mock("@/server/api/trpc", async () => {
  const { initTRPC } = await import("@trpc/server");
  const t = initTRPC.context<CtxType>().create();
  return { createTRPCRouter: t.router, coordinatorProcedure: t.procedure };
});

import { courseRoute } from "@/server/api/routers/courses";

describe("assignment history term order", () => {
  it.each([
    ["D", "2026-01-01", []],
    ["A", "2026-02-01", ["D"]],
    ["B", "2026-03-01", ["A", "D"]],
  ] as const)(
    "uses creation time for term %s",
    async (termLetter, date, expected) => {
      const terms = [
        { termLetter: "D", createdAt: new Date("2026-01-01") },
        { termLetter: "A", createdAt: new Date("2026-02-01") },
        { termLetter: "B", createdAt: new Date("2026-03-01") },
      ];
      const createdAt = new Date(date);
      const findMany = vi
        .fn()
        .mockResolvedValue(
          terms.filter((term) => term.createdAt < createdAt).reverse(),
        );
      const ctx = {
        db: {
          section: {
            findUnique: vi.fn().mockResolvedValue({
              courseCode: "CS 2022",
              term: { year: 2026, termLetter, createdAt },
            }),
          },
          term: { findMany },
        },
      } as unknown as CtxType;

      const result = await courseRoute
        .createCaller(ctx)
        .getAssignmentHistory({ sectionId: "section" });
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            createdAt: { lt: createdAt },
            sections: { some: { courseCode: "CS 2022" } },
          },
          orderBy: { createdAt: "desc" },
        }),
      );
      expect(result.map((term) => term.termLetter)).toEqual(expected);
    },
  );
});
