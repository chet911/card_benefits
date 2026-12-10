import { describe, it, expect } from 'bun:test';
import type { BenefitDefinition } from '@lib/types';
import { isUsageCsv, parseUsageCsv, groupManualCreditsByBenefit, manualCreditsToCsv } from './usageImport';

function def(id: string, name: string, cardId = 'amex-platinum'): BenefitDefinition {
  return { id, cardId, name, shortDescription: '', creditAmount: 100, resetFrequency: 'annual', enrollmentRequired: false };
}

const definitions = [
  def('amex-resy-credit', 'Resy'),
  def('amex-lululemon', 'lululemon'),
  def('csr-lyft', 'Lyft', 'chase-sapphire-reserve'),
];

describe('parseUsageCsv', () => {
  it('reads rows by benefit name or id with ISO and US dates', () => {
    const csv = 'date,benefit,amount,note\n2026-01-15,Resy,$100.00,dinner\n4/15/2026,amex-lululemon,75,\n';
    const result = parseUsageCsv(csv, 'amex-platinum', definitions);
    expect(result.errors).toEqual([]);
    expect(result.credits.map(c => [c.benefitId, c.date.slice(0, 10), c.amount, c.note])).toEqual([
      ['amex-resy-credit', '2026-01-15', 100, 'dinner'],
      ['amex-lululemon', '2026-04-15', 75, undefined],
    ]);
  });

  it('reports unknown benefits, other cards, and bad dates, and skips zero rows', () => {
    const csv = 'Date,Benefit,Amount\n2026-01-15,Lyft,10\n2026-13-01,Resy,5\n2026-02-01,Resy,0\n2026-02-01,Nope,5\n';
    const result = parseUsageCsv(csv, 'amex-platinum', definitions);
    expect(result.credits).toHaveLength(0);
    expect(result.errors).toHaveLength(3);
  });

  it('requires the header row', () => {
    const result = parseUsageCsv('2026-01-15,Resy,100\n', 'amex-platinum', definitions);
    expect(result.errors[0]).toContain('header');
  });
});

describe('groupManualCreditsByBenefit', () => {
  const credits = [
    { id: 'a', benefitId: 'amex-resy-credit', date: '2026-01-15T00:00:00.000Z', amount: 100 },
    { id: 'b', benefitId: 'amex-resy-credit', date: '2026-07-15T00:00:00.000Z', amount: 100, note: 'x' },
  ];

  it('groups credits as positive transactions', () => {
    const grouped = groupManualCreditsByBenefit(credits, null);
    expect(grouped['amex-resy-credit'].map(t => t.amount)).toEqual([100, 100]);
    expect(grouped['amex-resy-credit'][1].description).toBe('Logged: x');
  });

  it('skips credits inside the imported statement range', () => {
    const grouped = groupManualCreditsByBenefit(credits, {
      min: new Date('2026-06-01T00:00:00Z'),
      max: new Date('2026-12-01T00:00:00Z'),
    });
    expect(grouped['amex-resy-credit'].map(t => t.date.slice(0, 10))).toEqual(['2026-01-15']);
  });
});

describe('manualCreditsToCsv', () => {
  it('round-trips through the parser', () => {
    const csv = manualCreditsToCsv([
      { id: 'a', benefitId: 'amex-resy-credit', date: '2026-01-15T00:00:00.000Z', amount: 100, note: 'a, "b"' },
    ]);
    const result = parseUsageCsv(csv, 'amex-platinum', definitions);
    expect(result.credits[0].note).toBe('a, "b"');
    expect(result.credits[0].amount).toBe(100);
  });
});

describe('isUsageCsv', () => {
  it('spots a usage header and ignores statement exports', () => {
    expect(isUsageCsv('\uFEFFdate,benefit,amount,note\n2026-01-15,Resy,100,\n')).toBe(true);
    expect(isUsageCsv('"Date","Benefit","Amount"\r\n')).toBe(true);
    expect(isUsageCsv('Date,Description,Amount,Extended Details\n')).toBe(false);
  });
});
