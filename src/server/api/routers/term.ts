/* Term related endpoints */
import { z } from "zod";
import {
  createTRPCRouter,
  publicProcedure,
  coordinatorProcedure,
} from "../trpc";
import { TRPCError } from "@trpc/server";
import { Prisma, Role, TermLetter } from "@prisma/client";
import {
  createTermInputSchema,
  createUserInputSchema,
} from "@/types/form-inputs";
import { getDefaultHoursForRole } from "@/lib/constants";
import { getTermSectionData, SectionItemSchema } from "@/lib/courselisting-api";

const sectionImportTargetSchema = z.object({
  termId: z.string().min(1),
  year: z.number().int().nonnegative(),
  termLetter: z.nativeEnum(TermLetter),
});

const termLabelSchema = createTermInputSchema.pick({
  year: true,
  termLetter: true,
});
type TermLabel = z.output<typeof termLabelSchema>;

function checkSectionImportTerm(
  term: TermLabel | null,
  expected: TermLabel,
): asserts term is TermLabel {
  if (!term) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Term not found." });
  }
  if (term.year !== expected.year || term.termLetter !== expected.termLetter) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "The term was renamed. Reopen the section import and try again.",
    });
  }
}

function throwTermWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002":
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A term with this letter and year already exists.",
        });
      case "P2025":
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Term not found.",
        });
    }
  }
  throw error;
}

export const termRoute = createTRPCRouter({
  getTerms: publicProcedure.query(async ({ ctx }) => {
    const all = await ctx.db.term.findMany({
      orderBy: [{ year: "desc" }, { termLetter: "desc" }],
      select: {
        id: true,
        active: true,
        year: true,
        termLetter: true,
        published: true,
        termProfessorDueDate: true,
        termStaffDueDate: true,
      },
    });

    // combine year and term letter into label field for convenience
    const withLabel = all.map((t) => ({
      ...t,
      label: `${t.year} ${t.termLetter}`,
    }));

    // assuming only one active term at a time
    const active = withLabel.find((t) => t.active) ?? null;

    return { active, all: withLabel };
  }),

  getActive: publicProcedure.query(async ({ ctx }) => {
    // find first because only supposed to have one active term
    return ctx.db.term.findFirst({
      where: { active: true },
      select: {
        id: true,
        active: true,
        year: true,
        termLetter: true,
        published: true,
        termProfessorDueDate: true,
        termStaffDueDate: true,
      },
    });
  }),

  getAllTerms: coordinatorProcedure.query(async ({ ctx }) => {
    const terms = await ctx.db.term.findMany({
      include: {
        sections: true,
        allowedUsers: true,
      },
      orderBy: [{ year: "desc" }, { termLetter: "desc" }],
    });

    return {
      terms: terms.map((term) => ({
        id: term.id,
        name: `${term.termLetter} ${term.year}`,
        termLetter: term.termLetter,
        year: term.year,
        staffDueDate: term.termStaffDueDate.toISOString(),
        professorDueDate: term.termProfessorDueDate.toISOString(),
        courseCount: term.sections?.length ?? 0,
        peopleCount: term.allowedUsers?.length ?? 0,
        active: term.active,
      })),
    };
  }),
  getTermStats: coordinatorProcedure.query(async ({ ctx }) => {
    return ctx.db.term.findMany({
      select: {
        id: true,
        active: true,
        published: true,
        termLetter: true,
        year: true,
        termStaffDueDate: true,
        termProfessorDueDate: true,
        _count: { select: { sections: true, allowedUsers: true } },
      },
      orderBy: [{ active: "desc" }, { createdAt: "desc" }],
    });
  }),

  deleteTerm: coordinatorProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input: { id }, ctx }) => {
      const term = await ctx.db.term.findUnique({ where: { id } });

      if (term?.active) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Cannot delete an active term.",
        });
      }

      return ctx.db.term.delete({ where: { id } });
    }),

  createTerm: coordinatorProcedure
    .input(createTermInputSchema)
    .mutation(({ ctx, input }) =>
      ctx.db.term.create({ data: input }).catch(throwTermWriteError),
    ),

  updateTerm: coordinatorProcedure
    .input(
      createTermInputSchema
        .omit({ year: true, termLetter: true })
        .partial()
        .extend({
          id: z.string().min(1),
          rename: z
            .object({ from: termLabelSchema, to: termLabelSchema })
            .optional(),
        })
        .strict(),
    )
    .mutation(async ({ input: { id, rename, ...deadlines }, ctx }) => {
      try {
        return await ctx.db.term.update({
          where: { id, ...rename?.from },
          data: { ...deadlines, ...rename?.to },
        });
      } catch (error) {
        if (
          rename &&
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2025"
        ) {
          const term = await ctx.db.term.findUnique({
            where: { id },
            select: { id: true },
          });
          if (term) {
            throw new TRPCError({
              code: "CONFLICT",
              message: "The term was renamed. Reopen the editor and try again.",
            });
          }
        }
        throwTermWriteError(error);
      }
    }),

  activateTerm: coordinatorProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input: { id }, ctx }) => {
      // Set all terms to inactive first
      await ctx.db.term.updateMany({
        where: { active: true },
        data: { active: false },
      });

      // Set the selected term to active
      return ctx.db.term.update({
        where: { id },
        data: { active: true },
      });
    }),

  deactivateTerm: coordinatorProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input: { id }, ctx }) => {
      return ctx.db.term.update({
        where: { id },
        data: { active: false },
      });
    }),

  publishTerm: coordinatorProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input: { id }, ctx }) => {
      const term = await ctx.db.term.findUnique({ where: { id } });
      if (!term) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Term not found" });
      }

      return ctx.db.term.update({
        where: { id },
        data: { published: true },
      });
    }),

  unpublishTerm: coordinatorProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input: { id }, ctx }) => {
      const term = await ctx.db.term.findUnique({ where: { id } });
      if (!term) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Term not found" });
      }

      return ctx.db.term.update({
        where: { id },
        data: { published: false },
      });
    }),

  syncUsersToTerm: coordinatorProcedure
    .input(
      z.object({
        termId: z.string(),
        users: z.array(createUserInputSchema),
      }),
    )
    .mutation(async ({ ctx, input: { users, termId } }) => {
      const term = await ctx.db.term.update({
        where: { id: termId },
        data: {
          allowedUsers: {
            // if the user does not already exist, make a new user
            connectOrCreate: users.map(({ name, email, role }) => ({
              where: { email },
              create: {
                name,
                email,
                hours: getDefaultHoursForRole(role),
                roles: { create: { role } },
              },
            })),
          },
        },
        include: { allowedUsers: true },
      });

      await Promise.all(
        users.map(async ({ email, role }) => {
          const user = await ctx.db.user.findUnique({
            where: { email },
            include: { roles: true },
          });

          if (!user) return; // should not happen, but safeguard

          const roles = user.roles;

          const isAssistant = roles.some(
            (r) =>
              r.role === Role.TA || r.role === Role.PLA || r.role === Role.GLA,
          );

          if (isAssistant) {
            // Exception:
            // If user is TA or PLA, the *new* role takes precedence:
            //  -> wipe old roles and set only the new one
            await ctx.db.user.update({
              where: { id: user.id },
              data: {
                roles: {
                  deleteMany: {}, // drop existing roles (TA/PLA)
                  create: { role }, // set only new role
                },
                hours: getDefaultHoursForRole(role),
              },
            });
          } else {
            // Default:
            // Roles always get appended if they don't already have this role
            const alreadyHasRole = roles.some((r) => r.role === role);
            if (!alreadyHasRole) {
              await ctx.db.user.update({
                where: { id: user.id },
                data: {
                  roles: {
                    connectOrCreate: {
                      where: { userId_role: { userId: user.id, role } },
                      create: { role },
                    },
                  },
                },
              });
            }
          }
        }),
      );

      const affectedUsers = term.allowedUsers.filter((u) =>
        users.some((inputUser) => inputUser.email === u.email),
      );

      return affectedUsers.length;
    }),

  getCourseListingData: coordinatorProcedure
    .input(sectionImportTargetSchema)
    .query(async ({ ctx, input }) => {
      const term = await ctx.db.term.findUnique({
        where: { id: input.termId },
        include: { allowedUsers: true },
      });
      checkSectionImportTerm(term, input);
      const sections = await getTermSectionData(term.year, term.termLetter);

      const allowedProfessorByName = new Map(
        term.allowedUsers.map((au) => [au.name, au.id]),
      );

      const sectionsWithAllowedFlag = sections.map((section) => {
        const professorId =
          allowedProfessorByName.get(section.professorName) ?? null;

        return {
          ...section,
          professorId,
          professorIsAllowedOnTerm: professorId !== null,
        };
      });

      return { sections: sectionsWithAllowedFlag };
    }),

  addSectionsToTerm: coordinatorProcedure
    .input(
      sectionImportTargetSchema.extend({
        sections: z.array(SectionItemSchema),
        replaceExisting: z.boolean().default(false),
      }),
    )
    .mutation(
      async ({
        ctx,
        input: { termId, year, termLetter, sections, replaceExisting },
      }) => {
        if (replaceExisting && sections.length === 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "Select at least one section to replace the existing sections.",
          });
        }

        // collect professor names that need resolving (strings only)
        const namesToResolve = Array.from(
          new Set(
            sections
              .filter((s) => !s.professorId)
              .map((s) => s.professorName?.trim())
              .filter((n): n is string => !!n),
          ),
        );

        // fetch matching professor users (must have PROFESSOR role)
        const profUsers = namesToResolve.length
          ? await ctx.db.user.findMany({
              where: {
                name: { in: namesToResolve },
                roles: { some: { role: Role.PROFESSOR } },
              },
              select: { id: true, name: true },
            })
          : [];

        // build name->id map (handle null names safely)
        const byName = new Map<string, string>();
        for (const u of profUsers) {
          if (u.name) byName.set(u.name, u.id);
        }

        // resolve professorId for each section
        const data = sections.map((section) => {
          const resolvedProfessorId =
            section.professorId ??
            (section.professorName
              ? byName.get(section.professorName.trim())
              : undefined) ??
            null;

          return {
            termId,
            courseTitle: section.courseTitle,
            courseCode: section.courseCode,
            courseSection: section.courseSection,
            meetingPattern: section.meetingPattern,
            description: section.description,
            professorId: resolvedProfessorId,
            enrollment: section.enrollment,
            capacity: section.capacity,
            requiredHours: section.requiredHours,
            academicLevel: section.academicLevel,
          };
        });

        const result = await ctx.db.$transaction(async (tx) => {
          const term = await tx.term.findUnique({
            where: { id: termId },
            select: { year: true, termLetter: true },
          });
          checkSectionImportTerm(term, { year, termLetter });

          if (data.length === 0) return { count: 0 };

          await tx.section.deleteMany({
            where: {
              termId,
              OR: replaceExisting
                ? undefined
                : data.map(({ courseCode, courseSection }) => ({
                    courseCode,
                    courseSection,
                  })),
            },
          });

          return tx.section.createMany({ data });
        });

        const unresolvedProfessorNames = namesToResolve.filter(
          (n) => !byName.has(n),
        );

        return { count: result.count, unresolvedProfessorNames };
      },
    ),
});
