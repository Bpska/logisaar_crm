/** Pure: `YYYY-MM` (or the current month) -> the `[from, to)` UTC range and its canonical label. */
export function monthRange(month: string | undefined, now: Date = new Date()): { from: Date; to: Date; label: string } {
  let year: number;
  let monthIndex: number; // 0-based
  if (month) {
    const match = /^(\d{4})-(\d{2})$/.exec(month);
    if (!match) throw new Error('month must be YYYY-MM');
    year = Number(match[1]);
    monthIndex = Number(match[2]) - 1;
  } else {
    year = now.getUTCFullYear();
    monthIndex = now.getUTCMonth();
  }
  const from = new Date(Date.UTC(year, monthIndex, 1));
  const to = new Date(Date.UTC(year, monthIndex + 1, 1));
  const label = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  return { from, to, label };
}
