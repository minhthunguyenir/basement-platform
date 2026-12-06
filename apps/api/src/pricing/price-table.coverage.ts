import { DAY_NAMES } from './pricing.engine';
import { toMinute, type PriceTableRowDto } from './price-table.schemas';

const DAY_MINUTES = 24 * 60;

function formatMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function formatDayList(days: number[]): string {
  if (days.length === 7) return 'Mọi ngày';
  const names = days.map((d) => DAY_NAMES[d]);
  const text = names.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Kiểm tra bảng giá phủ kín 00:00–24:00 mỗi ngày trong tuần, không khung nào chồng nhau.
 * Chi nhánh mở 24/24 và nhân viên đóng phiên quên vào bất kỳ giờ nào, nên giờ hở sẽ làm check-out báo lỗi.
 * Trả danh sách lỗi (rỗng = hợp lệ); lỗi giống nhau ở nhiều ngày gộp thành một dòng.
 */
export function coverageProblems(rows: PriceTableRowDto[]): string[] {
  const byProblem = new Map<string, number[]>();
  const add = (problem: string, day: number) => {
    const days = byProblem.get(problem) ?? [];
    days.push(day);
    byProblem.set(problem, days);
  };

  for (let day = 1; day <= 7; day++) {
    const slots = rows
      .filter((row) => row.days.includes(day))
      .map((row) => ({ name: row.name, start: toMinute(row.startTime), end: toMinute(row.endTime) }))
      .sort((a, b) => a.start - b.start || a.end - b.end);

    let covered = 0;
    let last: (typeof slots)[number] | undefined;
    for (const slot of slots) {
      if (slot.start > covered) {
        add(`còn hở ${formatMinute(covered)}–${formatMinute(slot.start)}`, day);
      } else if (slot.start < covered && last) {
        const overlapEnd = Math.min(covered, slot.end);
        add(`"${last.name}" và "${slot.name}" chồng nhau ${formatMinute(slot.start)}–${formatMinute(overlapEnd)}`, day);
      }
      if (slot.end > covered) {
        covered = slot.end;
        last = slot;
      }
    }
    if (covered < DAY_MINUTES) {
      add(`còn hở ${formatMinute(covered)}–24:00`, day);
    }
  }

  return [...byProblem].map(([problem, days]) => `${formatDayList(days)}: ${problem}`);
}
