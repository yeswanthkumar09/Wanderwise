import { describe, expect, it } from 'vitest';
import { sanitizeCsvCell } from '../../src/modules/expenses/expense.service.js';

describe('Expense CSV Formula Injection Neutralization', () => {
  it('neutralizes spreadsheet formula prefixes (=, +, -, @, tab, CR) and leading spaces', () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe(`"'=SUM(A1:A2)"`);
    expect(sanitizeCsvCell(`+cmd|'/C calc'!A0`)).toBe(`"'+cmd|'/C calc'!A0"`);
    expect(sanitizeCsvCell('-2+3')).toBe(`"'-2+3"`);
    expect(sanitizeCsvCell('@SUM(1+1)')).toBe(`"'@SUM(1+1)"`);
    expect(sanitizeCsvCell('\t=1+1')).toBe(`"'\t=1+1"`);
    expect(sanitizeCsvCell('\r=1+1')).toBe(`"'\r=1+1"`);
    expect(sanitizeCsvCell('  =HYPERLINK("https://evil.test","click")')).toBe(
      `"'  =HYPERLINK(""https://evil.test"",""click"")"`
    );
  });

  it('preserves ordinary text, quotes escaping, ISO dates, and valid numeric amounts', () => {
    expect(sanitizeCsvCell('Group Dinner')).toBe('"Group Dinner"');
    expect(sanitizeCsvCell('Dinner "Shinjuku" - Main')).toBe('"Dinner ""Shinjuku"" - Main"');
    expect(sanitizeCsvCell('2026-12-10')).toBe('"2026-12-10"');
    expect(sanitizeCsvCell(125.5, { isNumeric: true })).toBe('"125.5"');
    expect(sanitizeCsvCell(1500, { isNumeric: true })).toBe('"1500"');
    expect(sanitizeCsvCell(null)).toBe('""');
    expect(sanitizeCsvCell(undefined)).toBe('""');
  });
});
