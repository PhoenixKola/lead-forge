export type CsvRow = Record<string, string>;

/**
 * Parses CSV that may still be being written: a trailing record without its newline,
 * or with an unterminated quote, is dropped rather than returned half-read.
 */
export function parseCsv(text: string): CsvRow[] {
  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      record.push(cell);
      cell = '';
    } else if (char === '\n') {
      record.push(cell.endsWith('\r') ? cell.slice(0, -1) : cell);
      records.push(record);
      record = [];
      cell = '';
    } else cell += char;
  }

  const headers = records.shift()?.map((header) => header.trim().toLowerCase());
  if (!headers) return [];
  return records
    .filter((row) => row.length === headers.length && row.some(Boolean))
    .map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])));
}

const FORMULA_START = /^[=@\t\r]|^[+-](?![\d\s().-]+$)/;

export function toCsv(rows: Record<string, unknown>[], columns: readonly string[]): string {
  const quote = (value: unknown) => {
    let text = value == null ? '' : String(value);
    // Spreadsheets execute cells that look like formulas; business names come from the open web.
    if (typeof value === 'string' && FORMULA_START.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const lines = [
    columns.join(','),
    ...rows.map((row) => columns.map((column) => quote(row[column])).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
