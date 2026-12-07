export const formatCurrency = (value: number, currency = 'VND') => {
  const locale = currency === 'VND' ? 'vi-VN' : 'en-US';

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).format(value);
};

export const formatCompactCurrency = (value: number, currency = 'VND') => {
  const locale = currency === 'VND' ? 'vi-VN' : 'en-US';
  const compactValue = new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);

  return currency === 'VND' ? compactValue : `${compactValue} ${currency}`;
};

const UTC_MIDNIGHT_SUFFIX = /T00:00:00(\.0+)?(Z|[+-]00:?00)$/;

// Ngày thuần (YYYY-MM-DD) hoặc mốc 00:00 UTC giữ nguyên ngày lịch.
// Mốc có giờ khác (ví dụ đầu ngày giờ Việt Nam = 17:00 UTC hôm trước)
// được đổi sang giờ máy để không hiển thị lùi một ngày.
export const parseDateValue = (value: string) => {
  const dateOnly = value.slice(0, 10);
  const [year, month, day] = dateOnly.split('-').map(Number);
  const hasTime = value.length > 10;

  const keepCalendarDay = !hasTime || UTC_MIDNIGHT_SUFFIX.test(value);

  if (year && month && day && keepCalendarDay) {
    return new Date(year, month - 1, day);
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return parsed;
  }

  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};

export const formatShortDate = (value: string) => {
  const date = parseDateValue(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
};

export const formatDisplayDate = (value: string) => {
  const date = parseDateValue(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
};
