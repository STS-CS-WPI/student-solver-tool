-- Preserve each whole-hour selection as four quarter-hour slots.
BEGIN TRANSACTION;

CREATE TABLE "new_StaffAvailableHour" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hour" REAL NOT NULL,
    "day" TEXT NOT NULL,
    "staffPreferenceId" TEXT,
    CONSTRAINT "StaffAvailableHour_staffPreferenceId_fkey" FOREIGN KEY ("staffPreferenceId") REFERENCES "StaffPreference" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

WITH offsets("hours") AS (VALUES (0), (0.25), (0.5), (0.75))
INSERT INTO "new_StaffAvailableHour" ("id", "hour", "day", "staffPreferenceId")
SELECT CASE WHEN offsets."hours" = 0 THEN slots."id" ELSE lower(hex(randomblob(16))) END,
       slots."hour" + offsets."hours", slots."day", slots."staffPreferenceId"
FROM "StaffAvailableHour" AS slots CROSS JOIN offsets;

DROP TABLE "StaffAvailableHour";
ALTER TABLE "new_StaffAvailableHour" RENAME TO "StaffAvailableHour";

CREATE TABLE "new_SectionNeededHour" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hour" REAL NOT NULL,
    "day" TEXT NOT NULL,
    "professorPreferenceId" TEXT,
    CONSTRAINT "SectionNeededHour_professorPreferenceId_fkey" FOREIGN KEY ("professorPreferenceId") REFERENCES "ProfessorPreference" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

WITH offsets("hours") AS (VALUES (0), (0.25), (0.5), (0.75))
INSERT INTO "new_SectionNeededHour" ("id", "hour", "day", "professorPreferenceId")
SELECT CASE WHEN offsets."hours" = 0 THEN slots."id" ELSE lower(hex(randomblob(16))) END,
       slots."hour" + offsets."hours", slots."day", slots."professorPreferenceId"
FROM "SectionNeededHour" AS slots CROSS JOIN offsets;

DROP TABLE "SectionNeededHour";
ALTER TABLE "new_SectionNeededHour" RENAME TO "SectionNeededHour";

COMMIT;
