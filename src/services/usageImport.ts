// Import usage the user tracked themselves (for example in a spreadsheet)
// from a simple CSV: date,benefit,amount,note

import type { BenefitDefinition, ManualCredit, StoredTransaction } from '@lib/types';
import { parseCsvRows, parseDate, parseAmount } from './csvParser';

export const USAGE_CSV_HEADER = 'date,benefit,amount,note';

export interface UsageImportResult {
  credits: ManualCredit[];
  errors: string[];
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseUsageDate(value: string): Date | null {
  const iso = value.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return parseDate(`${iso[2]}/${iso[3]}/${iso[1]}`);
  }
  return parseDate(value.trim());
}

/** True when the CSV's first row is a usage header (date, benefit and amount columns). */
export function isUsageCsv(content: string): boolean {
  const firstLine = content.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  const header = firstLine.split(',').map(cell => cell.trim().replace(/^"|"$/g, '').toLowerCase());
  return ['date', 'benefit', 'amount'].every(name => header.includes(name));
}

/** Find a card's benefit by its ID or its display name (case and punctuation ignored). */
export function findBenefit(
  value: string,
  definitions: BenefitDefinition[]
): BenefitDefinition | undefined {
  const key = normalize(value);
  if (!key) return undefined;
  return definitions.find(d => normalize(d.id) === key)
    ?? definitions.find(d => normalize(d.name) === key);
}

export function createManualCreditId(): string {
  return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Parse a usage CSV for one card. Rows with a zero amount are skipped.
 * Each problem row is reported in errors and left out of credits.
 */
export function parseUsageCsv(
  content: string,
  cardId: string,
  definitions: BenefitDefinition[]
): UsageImportResult {
  const cardDefinitions = definitions.filter(d => d.cardId === cardId);
  const rows = parseCsvRows(content.replace(/^﻿/, ''))
    .filter(row => row.some(cell => cell.trim() !== ''));
  const credits: ManualCredit[] = [];
  const errors: string[] = [];

  if (rows.length === 0) {
    return { credits, errors: ['The file is empty.'] };
  }

  const header = rows[0].map(cell => cell.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const dateCol = col('date');
  const benefitCol = col('benefit');
  const amountCol = col('amount');
  const noteCol = col('note');

  if (dateCol < 0 || benefitCol < 0 || amountCol < 0) {
    return { credits, errors: [`The first row must be the header: ${USAGE_CSV_HEADER}`] };
  }

  rows.slice(1).forEach((row, index) => {
    const line = index + 2;
    const date = parseUsageDate(row[dateCol] ?? '');
    const benefit = findBenefit(row[benefitCol] ?? '', cardDefinitions);
    const amount = Math.abs(parseAmount(row[amountCol] ?? ''));

    if (!date) {
      errors.push(`Row ${line}: date "${row[dateCol] ?? ''}" is not YYYY-MM-DD or MM/DD/YYYY.`);
      return;
    }
    if (!benefit) {
      errors.push(`Row ${line}: "${row[benefitCol] ?? ''}" is not a benefit on this card.`);
      return;
    }
    if (amount === 0) return;

    const note = noteCol >= 0 ? (row[noteCol] ?? '').trim() : '';
    credits.push({
      id: createManualCreditId(),
      benefitId: benefit.id,
      date: date.toISOString(),
      amount: Math.round(amount * 100) / 100,
      ...(note ? { note } : {}),
    });
  });

  return { credits, errors };
}

/** Turn logged credits back into a CSV the user can keep or re-import. */
export function manualCreditsToCsv(credits: ManualCredit[]): string {
  const escape = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const lines = [...credits]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(c => [c.date.slice(0, 10), c.benefitId, c.amount.toFixed(2), escape(c.note ?? '')].join(','));
  return [USAGE_CSV_HEADER, ...lines].join('\n') + '\n';
}

/**
 * Group logged credits by benefit as transactions. Logged credits dated inside the
 * imported statement's date range are skipped, because the statement already has them.
 */
export function groupManualCreditsByBenefit(
  credits: ManualCredit[],
  statementRange: { min: Date; max: Date } | null
): Record<string, StoredTransaction[]> {
  const grouped: Record<string, StoredTransaction[]> = {};
  for (const credit of credits) {
    const time = new Date(credit.date).getTime();
    if (statementRange && time >= statementRange.min.getTime() && time <= statementRange.max.getTime()) {
      continue;
    }
    (grouped[credit.benefitId] ??= []).push({
      date: credit.date,
      description: credit.note ? `Logged: ${credit.note}` : 'Logged usage',
      amount: credit.amount,
    });
  }
  return grouped;
}
