import { memo } from 'react';
import type { CardYearValue, CreditCard } from '@lib/types';

interface ValueSummaryProps {
  cards: CreditCard[];
  yearValues: CardYearValue[];
  years: number[];
  selectedYear: number;
  currentYear?: number;
}

const money = (value: number) => `$${Math.round(Math.abs(value)).toLocaleString('en-US')}`;

function shortName(name: string): string {
  return name.replace('American Express', 'Amex');
}

function NetLabel({ net, inProgress }: { net: number; inProgress: boolean }) {
  if (net >= 0) {
    return <span className="text-emerald-400 font-semibold">▲ {money(net)} ahead of the fee</span>;
  }
  return (
    <span className={`${inProgress ? 'text-amber-400' : 'text-red-400'} font-semibold`}>
      ▼ {money(net)} {inProgress ? 'to break even' : 'short of the fee'}
    </span>
  );
}

interface FeeBarProps {
  captured: number;
  fee: number;
  maxValue: number;
  color: string;
  label: string;
  height?: string;
  scale?: number;
}

/** Bullet bar: captured value as the fill, the annual fee as a marker, and the full credit value as the track. */
function FeeBar({ captured, fee, maxValue, color, label, height = 'h-3', scale: sharedScale }: FeeBarProps) {
  const scale = sharedScale ?? Math.max(captured, fee, maxValue, 1);
  const capturedPct = (captured / scale) * 100;
  const feePct = (fee / scale) * 100;
  const maxPct = (maxValue / scale) * 100;
  return (
    <div
      className={`relative w-full ${height} rounded-full bg-slate-800`}
      role="img"
      aria-label={label}
      title={label}
    >
      <div className={`absolute inset-y-0 left-0 rounded-full bg-slate-700`} style={{ width: `${maxPct}%` }} />
      <div
        className="absolute inset-y-0 left-0 rounded-full transition-all"
        style={{ width: `${capturedPct}%`, backgroundColor: color }}
      />
      {fee > 0 && (
        <div
          className="absolute -top-1 -bottom-1 w-0.5 bg-slate-100 ring-2 ring-slate-900"
          style={{ left: `calc(${feePct}% - 1px)` }}
        />
      )}
    </div>
  );
}

function ValueSummaryComponent({ cards, yearValues, years, selectedYear, currentYear = new Date().getUTCFullYear() }: ValueSummaryProps) {
  if (cards.length === 0) return null;

  const find = (cardId: string, year: number) => yearValues.find(v => v.cardId === cardId && v.year === year);
  const inProgress = selectedYear >= currentYear;

  const rows = cards
    .map(card => ({ card, value: find(card.id, selectedYear) }))
    .filter((row): row is { card: CreditCard; value: CardYearValue } => !!row.value);

  const total = rows.reduce(
    (sum, { value }) => ({ captured: sum.captured + value.captured, fee: sum.fee + value.fee, maxValue: sum.maxValue + value.maxValue }),
    { captured: 0, fee: 0, maxValue: 0 }
  );

  // One scale for every row of the by-year table so bars compare across years.
  const tableScale = Math.max(1, ...yearValues.map(v => Math.max(v.captured, v.fee, v.maxValue)));

  return (
    <section className="bg-slate-800/60 rounded-lg p-5 border border-slate-700 mb-6" aria-labelledby="value-summary-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <h2 id="value-summary-title" className="text-lg font-semibold">
          Value captured vs annual fee, {selectedYear}{inProgress ? ' so far' : ''}
        </h2>
        <div className="flex items-center gap-4 text-xs text-slate-400">
          <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-2 rounded-full bg-emerald-500" />Captured</span>
          <span className="flex items-center gap-1.5"><span className="inline-block w-0.5 h-3 bg-slate-100" />Fees</span>
          <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-2 rounded-full bg-slate-700" />Credits available</span>
        </div>
      </div>

      <div className="space-y-5">
        {rows.map(({ card, value }) => (
          <div key={card.id}>
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm mb-2">
              <span className="font-medium">{shortName(card.name)}</span>
              <span className="text-slate-300">
                {money(value.captured)} captured of {money(value.maxValue)} in credits ·{' '}
                {value.additionalCardsFee > 0
                  ? `${money(value.fee)} in fees (${money(value.baseFee)} + ${money(value.additionalCardsFee)} additional cards)`
                  : `${money(value.fee)} fee`} ·{' '}
                <NetLabel net={value.net} inProgress={inProgress} />
              </span>
            </div>
            <FeeBar
              captured={value.captured}
              fee={value.fee}
              maxValue={value.maxValue}
              color="#10b981"
              label={`${card.name} ${selectedYear}: ${money(value.captured)} captured, ${money(value.fee)} annual fee, ${money(value.maxValue)} in credits`}
            />
          </div>
        ))}
        {rows.length > 1 && (
          <div className="pt-3 border-t border-slate-700">
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm mb-2">
              <span className="font-medium">All cards shown</span>
              <span className="text-slate-300">
                {money(total.captured)} captured · {money(total.fee)} in fees ·{' '}
                <NetLabel net={total.captured - total.fee} inProgress={inProgress} />
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="mt-6">
        <h3 className="text-sm text-slate-400 mb-2">By year</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500">
              <th className="font-normal pb-1 pr-3">Year</th>
              {cards.length > 1 && <th className="font-normal pb-1 pr-3">Card</th>}
              <th className="font-normal pb-1 pr-3 text-right">Captured</th>
              <th className="font-normal pb-1 pr-3 text-right">Fee</th>
              <th className="font-normal pb-1 pr-3 text-right">Net</th>
              <th className="font-normal pb-1 w-2/5 hidden sm:table-cell" aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {years.filter(year => year <= currentYear || year === selectedYear).flatMap(year => cards.map(card => {
              const value = find(card.id, year);
              if (!value) return null;
              const selected = year === selectedYear;
              return (
                <tr key={`${year}-${card.id}`} className={selected ? 'text-white' : 'text-slate-400'}>
                  <td className="py-1 pr-3">
                    {year}{year === currentYear ? <span className="text-xs text-slate-500"> (so far)</span> : ''}
                  </td>
                  {cards.length > 1 && <td className="py-1 pr-3">{shortName(card.name)}</td>}
                  <td className="py-1 pr-3 text-right tabular-nums">{money(value.captured)}</td>
                  <td className="py-1 pr-3 text-right tabular-nums">{money(value.fee)}</td>
                  <td className={`py-1 pr-3 text-right tabular-nums ${value.net >= 0 ? 'text-emerald-400' : year >= currentYear ? 'text-amber-400' : 'text-red-400'}`}>
                    {value.net >= 0 ? '+' : '−'}{money(value.net)}
                  </td>
                  <td className="py-1 hidden sm:table-cell">
                    <FeeBar
                      captured={value.captured}
                      fee={value.fee}
                      maxValue={value.maxValue}
                      color={selected ? '#10b981' : '#047857'}
                      height="h-2"
                      scale={tableScale}
                      label={`${card.name} ${year}: ${money(value.captured)} captured vs ${money(value.fee)} fee`}
                    />
                  </td>
                </tr>
              );
            }))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-slate-500 mt-4">
        Captured counts statement credits at face value from your imported transactions. Credits the app can't track (such as Uber Cash) and hidden benefits are left out, so the real total may be higher.
      </p>
    </section>
  );
}

export const ValueSummary = memo(ValueSummaryComponent);
