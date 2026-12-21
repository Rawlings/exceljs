/**
 * Minimal date parsing/formatting compatible with the subset of `dayjs`
 * (with its `customParseFormat` and `utc` plugins, English locale) that the
 * CSV reader and writer rely on:
 *
 * - `parseDateStrict(input, format)` mirrors `dayjs(input, format, true)`
 * - `formatDate(date, format, utc)` mirrors `dayjs(date).format(format)` /
 *   `dayjs.utc(date).format(format)`
 *
 * Format strings therefore keep their dayjs meaning (`YYYY`, `MM`, `DD`,
 * `HH`, `mm`, `ss`, `SSS`, `Z`, `[escaped text]`, ...).
 */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const INVALID_DATE = 'Invalid Date';
const FORMAT_DEFAULT = 'YYYY-MM-DDTHH:mm:ssZ';
const FORMAT_DEFAULT_UTC = 'YYYY-MM-DDTHH:mm:ss[Z]';

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

const FORMAT_TOKENS =
  /\[([^\]]+)]|YYYY|YY|M{1,4}|D{1,2}|d{1,4}|H{1,2}|h{1,2}|a|A|m{1,2}|s{1,2}|Z{1,2}|SSS/g;

function pad(value: number, length: number): string {
  const text = String(value);
  return text.length >= length ? text : '0'.repeat(length - text.length) + text;
}

function zoneString(date: Date, utc: boolean): string {
  // dayjs rounds the local offset to a multiple of 15 minutes
  const negMinutes = utc ? 0 : Math.round(date.getTimezoneOffset() / 15) * 15;
  const minutes = Math.abs(negMinutes);
  return `${negMinutes <= 0 ? '+' : '-'}${pad(Math.floor(minutes / 60), 2)}:${pad(minutes % 60, 2)}`;
}

/** Format a date the way `dayjs(date).format(format)` (or `dayjs.utc(date)...` when `utc`) does. */
export function formatDate(date: Date, format?: string, utc = false): string {
  if (Number.isNaN(date.getTime())) return INVALID_DATE;

  const pattern = format || (utc ? FORMAT_DEFAULT_UTC : FORMAT_DEFAULT);
  const year = utc ? date.getUTCFullYear() : date.getFullYear();
  const month = utc ? date.getUTCMonth() : date.getMonth();
  const day = utc ? date.getUTCDate() : date.getDate();
  const weekday = utc ? date.getUTCDay() : date.getDay();
  const hours = utc ? date.getUTCHours() : date.getHours();
  const minutes = utc ? date.getUTCMinutes() : date.getMinutes();
  const seconds = utc ? date.getUTCSeconds() : date.getSeconds();
  const milliseconds = utc ? date.getUTCMilliseconds() : date.getMilliseconds();
  const zone = zoneString(date, utc);

  const hours12 = hours % 12 || 12;
  const weekdayName = WEEKDAYS[weekday] as string;
  const monthName = MONTHS[month] as string;

  return pattern.replace(FORMAT_TOKENS, (match: string, escaped?: string) => {
    if (escaped) return escaped;
    switch (match) {
      case 'YY':
        return String(year).slice(-2);
      case 'YYYY':
        return pad(year, 4);
      case 'M':
        return String(month + 1);
      case 'MM':
        return pad(month + 1, 2);
      case 'MMM':
        return monthName.slice(0, 3);
      case 'MMMM':
        return monthName;
      case 'D':
        return String(day);
      case 'DD':
        return pad(day, 2);
      case 'd':
        return String(weekday);
      case 'dd':
        return weekdayName.slice(0, 2);
      case 'ddd':
        return weekdayName.slice(0, 3);
      case 'dddd':
        return weekdayName;
      case 'H':
        return String(hours);
      case 'HH':
        return pad(hours, 2);
      case 'h':
        return String(hours12);
      case 'hh':
        return pad(hours12, 2);
      case 'a':
        return hours < 12 ? 'am' : 'pm';
      case 'A':
        return hours < 12 ? 'AM' : 'PM';
      case 'm':
        return String(minutes);
      case 'mm':
        return pad(minutes, 2);
      case 's':
        return String(seconds);
      case 'ss':
        return pad(seconds, 2);
      case 'SSS':
        return pad(milliseconds, 3);
      case 'Z':
        return zone;
      default:
        // 'ZZ'
        return zone.replace(':', '');
    }
  });
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

interface ParsedTime {
  year?: number;
  month?: number;
  day?: number;
  hours?: number;
  minutes?: number;
  seconds?: number;
  milliseconds?: number;
  zoneOffset?: number;
  afternoon?: boolean;
}

type TimeSetter = (time: ParsedTime, input: string) => void;

const MATCH_1 = /\d/;
const MATCH_2 = /\d\d/;
const MATCH_3 = /\d{3}/;
const MATCH_4 = /\d{4}/;
const MATCH_1_TO_2 = /\d\d?/;
const MATCH_SIGNED = /[+-]?\d+/;
const MATCH_OFFSET = /[+-]\d\d:?(\d\d)?|Z/;
const MATCH_WORD = /\d*[^-_:/,()\s\d]+/;

const PARSE_TOKENS =
  /(\[[^[]*\])|([-_:/.,()\s]+)|(A|a|Q|YYYY|YY?|ww?|MM?M?M?|Do|DD?|hh?|HH?|mm?|ss?|S{1,3}|z|ZZ?)/g;
const LOCALISED_FORMAT_TOKENS = /(\[[^\]]+])|(LTS?|l{1,4}|L{1,4})/g;

function offsetFromString(value: string): number {
  if (!value || value === 'Z') return 0;
  const parts = value.match(/([+-]|\d\d)/g) ?? [];
  const minutes = Number(parts[1]) * 60 + (Number(parts[2]) || 0);
  if (minutes === 0) return 0;
  return parts[0] === '+' ? -minutes : minutes;
}

function parseTwoDigitYear(input: string): number {
  const year = Number(input);
  return year + (year > 68 ? 1900 : 2000);
}

function ordinal(n: number): string {
  const suffixes = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffixes[(v - 20) % 10] ?? suffixes[v] ?? 'th'}`;
}

function monthFromName(names: string[], input: string): number {
  const index = names.indexOf(input) + 1;
  if (index < 1) throw new Error('unknown month');
  return index % 12 || index;
}

function numberSetter(property: 'seconds' | 'minutes' | 'hours' | 'day' | 'month'): TimeSetter {
  return (time, input) => {
    time[property] = Number(input);
  };
}

const zoneSetter: TimeSetter = (time, input) => {
  time.zoneOffset = offsetFromString(input);
};

const EXPRESSIONS: Record<string, [RegExp, TimeSetter]> = {
  A: [
    MATCH_WORD,
    (time, input) => {
      time.afternoon = input === 'PM';
    },
  ],
  a: [
    MATCH_WORD,
    (time, input) => {
      time.afternoon = input === 'pm';
    },
  ],
  Q: [
    MATCH_1,
    (time, input) => {
      time.month = (Number(input) - 1) * 3 + 1;
    },
  ],
  S: [
    MATCH_1,
    (time, input) => {
      time.milliseconds = Number(input) * 100;
    },
  ],
  SS: [
    MATCH_2,
    (time, input) => {
      time.milliseconds = Number(input) * 10;
    },
  ],
  SSS: [
    MATCH_3,
    (time, input) => {
      time.milliseconds = Number(input);
    },
  ],
  s: [MATCH_1_TO_2, numberSetter('seconds')],
  ss: [MATCH_1_TO_2, numberSetter('seconds')],
  m: [MATCH_1_TO_2, numberSetter('minutes')],
  mm: [MATCH_1_TO_2, numberSetter('minutes')],
  H: [MATCH_1_TO_2, numberSetter('hours')],
  h: [MATCH_1_TO_2, numberSetter('hours')],
  HH: [MATCH_1_TO_2, numberSetter('hours')],
  hh: [MATCH_1_TO_2, numberSetter('hours')],
  D: [MATCH_1_TO_2, numberSetter('day')],
  DD: [MATCH_2, numberSetter('day')],
  Do: [
    MATCH_WORD,
    (time, input) => {
      time.day = Number((input.match(/\d+/) as RegExpMatchArray)[0]);
      for (let i = 1; i <= 31; i += 1) {
        if (ordinal(i) === input) time.day = i;
      }
    },
  ],
  M: [MATCH_1_TO_2, numberSetter('month')],
  MM: [MATCH_2, numberSetter('month')],
  MMM: [
    MATCH_WORD,
    (time, input) => {
      time.month = monthFromName(
        MONTHS.map((name) => name.slice(0, 3)),
        input,
      );
    },
  ],
  MMMM: [
    MATCH_WORD,
    (time, input) => {
      time.month = monthFromName(MONTHS, input);
    },
  ],
  Y: [
    MATCH_SIGNED,
    (time, input) => {
      time.year = Number(input);
    },
  ],
  YY: [
    MATCH_2,
    (time, input) => {
      time.year = parseTwoDigitYear(input);
    },
  ],
  YYYY: [
    MATCH_4,
    (time, input) => {
      time.year = Number(input);
    },
  ],
  Z: [MATCH_OFFSET, zoneSetter],
  ZZ: [MATCH_OFFSET, zoneSetter],
};

type ParserStep = string | { regex: RegExp; setter: TimeSetter };

function makeParser(format: string): (input: string) => ParsedTime {
  // localised formats (L, LT, ...) are not available without a locale: dayjs fails on them
  for (const match of format.matchAll(LOCALISED_FORMAT_TOKENS)) {
    if (match[2] !== undefined) throw new Error('unsupported format');
  }

  const tokens = format.match(PARSE_TOKENS);
  if (!tokens) throw new Error('no format tokens');
  const steps: ParserStep[] = tokens.map((token) => {
    const expression = EXPRESSIONS[token];
    return expression
      ? { regex: expression[0], setter: expression[1] }
      : token.replace(/^\[|\]$/g, '');
  });

  return (source) => {
    const time: ParsedTime = {};
    let input = source;
    let start = 0;
    for (const step of steps) {
      if (typeof step === 'string') {
        start += step.length;
      } else {
        const match = step.regex.exec(input.slice(start));
        if (!match) throw new Error('input does not match format');
        const value = match[0];
        step.setter(time, value);
        input = input.replace(value, '');
      }
    }

    if (time.afternoon !== undefined) {
      const hours = time.hours ?? NaN;
      if (time.afternoon) {
        if (hours < 12) time.hours = hours + 12;
      } else if (hours === 12) {
        time.hours = 0;
      }
    }
    return time;
  };
}

function parseFormattedInput(input: string, format: string): Date {
  try {
    if (format === 'x' || format === 'X') {
      return new Date((format === 'X' ? 1000 : 1) * Number(input));
    }
    const time = makeParser(format)(input);
    const { year, month, day, hours, minutes, seconds, milliseconds, zoneOffset } = time;

    const now = new Date();
    const d = day || (!year && !month ? now.getDate() : 1);
    const y = year || now.getFullYear();
    let m = 0;
    if (!(year && !month)) {
      m = (month ?? 0) > 0 ? (month as number) - 1 : now.getMonth();
    }

    const h = hours || 0;
    const min = minutes || 0;
    const s = seconds || 0;
    const ms = milliseconds || 0;

    if (zoneOffset !== undefined) {
      return new Date(Date.UTC(y, m, d, h, min, s, ms + zoneOffset * 60 * 1000));
    }
    return new Date(y, m, d, h, min, s, ms);
  } catch {
    return new Date(Number.NaN);
  }
}

/**
 * Parse `input` according to `format` in strict mode, like `dayjs(input, format, true)`:
 * the parsed date must format back to exactly `input`. Returns `null` when invalid.
 */
export function parseDateStrict(input: string, format: string): Date | null {
  const date = parseFormattedInput(input, format);
  if (Number.isNaN(date.getTime())) return null;
  return formatDate(date, format) === input ? date : null;
}
