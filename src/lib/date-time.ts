export function formatLocalTimeInput(hours: number, minutes: number) {
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function parseLocalTimeInput(time: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return null;

  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

export function withLocalTime(date: Date, time: string): Date | null {
  const parts = parseLocalTimeInput(time);
  if (!parts) return null;

  const { hours, minutes } = parts;
  const result = new Date(date);
  result.setHours(hours, minutes, 0, 0);

  if (
    result.getDate() !== date.getDate() ||
    result.getHours() !== hours ||
    result.getMinutes() !== minutes
  ) {
    return null;
  }

  return result;
}
