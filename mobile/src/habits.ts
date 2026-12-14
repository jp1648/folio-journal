export function reminderDates(now: Date, time: string | null, wrote: boolean) {
  if (!time) return [];
  const [hour, minute] = time.split(":").map(Number);
  const dates: Date[] = [];
  for (let i = 0; i < 45; i++) {
    const date = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + i,
      hour,
      minute,
    );
    if (date > now && (i > 0 || !wrote)) dates.push(date);
  }
  return dates;
}
export function preview(text: string) {
  const short = text.split("\n").slice(0, 5).join("\n").slice(0, 320);
  return short === text ? text : short.trimEnd() + "…";
}
