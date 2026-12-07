import { formatShortDate, parseDateValue } from '../format';

const ymd = (date: Date) => [
  date.getFullYear(),
  date.getMonth() + 1,
  date.getDate(),
];

describe('parseDateValue', () => {
  it('giữ nguyên ngày thuần YYYY-MM-DD', () => {
    expect(ymd(parseDateValue('2026-12-01'))).toEqual([2026, 12, 1]);
  });

  it('giữ nguyên ngày lịch khi mốc là 00:00 UTC', () => {
    const value = '2026-12-01T00:00:00.000Z';
    expect(ymd(parseDateValue(value))).toEqual([2026, 12, 1]);
  });

  it('đổi mốc có giờ sang ngày theo giờ máy (BUG0712-01)', () => {
    // Đầu ngày 01/12 giờ Việt Nam được backend trả về là 17:00 UTC 30/11.
    const value = '2026-11-30T17:00:00.000Z';
    expect(ymd(parseDateValue(value))).toEqual(ymd(new Date(value)));
  });

  it('trả về Invalid Date với chuỗi không hợp lệ', () => {
    const parsed = parseDateValue('khong-hop-le');
    expect(Number.isNaN(parsed.getTime())).toBe(true);
  });
});

describe('formatShortDate', () => {
  it('hiển thị ngày thuần theo dd/mm/yyyy', () => {
    expect(formatShortDate('2026-12-01')).toBe('01/12/2026');
  });

  it('trả lại chuỗi gốc khi không đọc được ngày', () => {
    expect(formatShortDate('khong-hop-le')).toBe('khong-hop-le');
  });
});
