/**
 * One cell of a CSV opened in Excel (semicolon separated). Excel runs a cell that starts with = + - or @ as a formula, and
 * names and addresses come from clients and shops: such text gets a leading ' so it shows as text and nothing runs.
 * Numbers stay numbers; a phone ("+373 69 123 456") is written as ="…" so Excel shows it as typed.
 */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^\+\d[\d ]{5,}$/.test(s)) s = `="${s}"`;
  else if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
