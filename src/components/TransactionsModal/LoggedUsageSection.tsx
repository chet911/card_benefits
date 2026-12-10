import { useState, useCallback, useEffect, useMemo, useRef, type ChangeEvent, type FormEvent } from 'react';
import type { BenefitDefinition, CreditCard, ManualCredit } from '@lib/types';
import { formatDate } from '@lib/utils';
import { getManualCredits, saveManualCredits } from '../../storage/userBenefits';
import {
  USAGE_CSV_HEADER,
  createManualCreditId,
  manualCreditsToCsv,
  parseUsageCsv,
} from '../../services/usageImport';

interface LoggedUsageSectionProps {
  card: CreditCard;
  definitions: BenefitDefinition[];
  hasStatement: boolean;
  onChange: () => void;
  // A usage CSV dropped on the statement import area, handed over to import here.
  incomingCsv?: string | null;
  onIncomingHandled?: () => void;
}

export function LoggedUsageSection({ card, definitions, hasStatement, onChange, incomingCsv, onIncomingHandled }: LoggedUsageSectionProps) {
  const [credits, setCredits] = useState<ManualCredit[]>(() => getManualCredits(card.id));
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [benefitId, setBenefitId] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);

  const cardDefinitions = useMemo(
    () => definitions.filter(d => d.cardId === card.id),
    [definitions, card.id]
  );
  const selectedPerUse = cardDefinitions.find(d => d.id === benefitId)?.valuePerUse;
  const nameById = useMemo(
    () => Object.fromEntries(cardDefinitions.map(d => [d.id, d.name])),
    [cardDefinitions]
  );

  const save = useCallback((next: ManualCredit[]) => {
    saveManualCredits(card.id, next);
    setCredits(next);
    onChange();
  }, [card.id, onChange]);

  const importContent = useCallback((content: string) => {
    setMessage(null);
    setErrors([]);

    const result = parseUsageCsv(content, card.id, definitions);
    setErrors(result.errors);
    if (result.credits.length === 0) {
      setMessage({ tone: 'error', text: 'No usage rows could be imported from this file.' });
      return;
    }
    save(result.credits);
    setMessage({
      tone: 'ok',
      text: `Imported ${result.credits.length} logged credits. This replaced any usage logged earlier for ${card.name}.`,
    });
  }, [card.id, card.name, definitions, save]);

  const handleImport = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) importContent(await file.text());
  }, [importContent]);

  useEffect(() => {
    if (!incomingCsv) return;
    importContent(incomingCsv);
    onIncomingHandled?.();
    sectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [incomingCsv, importContent, onIncomingHandled]);

  const handleAdd = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const perUse = cardDefinitions.find(d => d.id === benefitId)?.valuePerUse;
    const value = Math.abs(parseFloat(amount)) * (perUse ?? 1);
    if (!benefitId || !date || !value) {
      setMessage({ tone: 'error', text: 'Pick a benefit, a date and an amount.' });
      return;
    }
    const entry: ManualCredit = {
      id: createManualCreditId(),
      benefitId,
      date: new Date(`${date}T00:00:00Z`).toISOString(),
      amount: Math.round(value * 100) / 100,
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    save([...credits, entry]);
    setAmount('');
    setNote('');
    setMessage({ tone: 'ok', text: `Logged $${entry.amount.toFixed(2)} for ${nameById[benefitId]}.` });
  }, [amount, benefitId, cardDefinitions, credits, date, nameById, note, save]);

  const handleExport = useCallback(() => {
    const blob = new Blob([manualCreditsToCsv(credits)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${card.id}-logged-usage.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [card.id, credits]);

  const sorted = useMemo(
    () => [...credits].sort((a, b) => b.date.localeCompare(a.date)),
    [credits]
  );

  return (
    <section ref={sectionRef} className="mt-6 pt-4 border-t border-slate-700" aria-labelledby={`logged-usage-${card.id}`}>
      <h3 id={`logged-usage-${card.id}`} className="text-lg font-semibold">Logged usage</h3>
      <p className="text-sm text-slate-400 mt-1">
        Usage you track yourself counts toward each benefit like a statement credit.
        {hasStatement && ' Logged entries dated inside the imported statement range are ignored, so nothing is counted twice.'}
      </p>

      <div className="flex flex-wrap items-center gap-2 mt-3">
        <label className="btn-primary cursor-pointer text-sm">
          Import usage CSV
          <input type="file" accept=".csv" onChange={handleImport} className="hidden" aria-label="Import usage CSV" />
        </label>
        {credits.length > 0 && (
          <button onClick={handleExport} className="px-3 py-1.5 text-sm rounded border border-slate-600 text-slate-300 hover:bg-slate-700">
            Export CSV
          </button>
        )}
        {credits.length > 0 && !confirmClear && (
          <button onClick={() => setConfirmClear(true)} className="px-3 py-1.5 text-sm rounded border border-slate-600 text-slate-400 hover:text-red-400">
            Clear logged usage
          </button>
        )}
        {confirmClear && (
          <>
            <span className="text-sm text-slate-300">Delete all {credits.length} logged entries?</span>
            <button onClick={() => { save([]); setConfirmClear(false); }} className="px-3 py-1.5 text-sm rounded bg-red-600 hover:bg-red-700 text-white">
              Yes, delete
            </button>
            <button onClick={() => setConfirmClear(false)} className="px-3 py-1.5 text-sm rounded border border-slate-600 text-slate-300">
              Cancel
            </button>
          </>
        )}
      </div>
      <p className="text-xs text-slate-500 mt-2">
        CSV columns: <code>{USAGE_CSV_HEADER}</code>. Benefit can be its name (for example Resy) or its ID. Importing replaces this card's logged usage.
      </p>

      {message && (
        <p className={`mt-3 text-sm ${message.tone === 'ok' ? 'text-emerald-400' : 'text-red-400'}`}>{message.text}</p>
      )}
      {errors.length > 0 && (
        <ul className="mt-2 text-xs text-amber-300 list-disc pl-5">
          {errors.slice(0, 10).map(error => <li key={error}>{error}</li>)}
          {errors.length > 10 && <li>{errors.length - 10} more rows were skipped.</li>}
        </ul>
      )}

      <form onSubmit={handleAdd} className="mt-4 grid grid-cols-2 md:grid-cols-5 gap-2 items-end text-sm">
        <label className="flex flex-col gap-1 col-span-2 md:col-span-1">
          <span className="text-slate-400">Benefit</span>
          <select value={benefitId} onChange={e => setBenefitId(e.target.value)} className="rounded bg-slate-900 border border-slate-600 p-2">
            <option value="">Choose…</option>
            {cardDefinitions.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-slate-400">Date</span>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className="rounded bg-slate-900 border border-slate-600 p-2" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-slate-400">{selectedPerUse ? `Visits ($${selectedPerUse} each)` : 'Amount ($)'}</span>
          <input type="number" min="0" step={selectedPerUse ? '1' : '0.01'} value={amount} onChange={e => setAmount(e.target.value)} className="rounded bg-slate-900 border border-slate-600 p-2" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-slate-400">Note</span>
          <input type="text" value={note} onChange={e => setNote(e.target.value)} className="rounded bg-slate-900 border border-slate-600 p-2" />
        </label>
        <button type="submit" className="btn-primary">Log usage</button>
      </form>

      {sorted.length > 0 && (
        <table className="w-full mt-4 text-sm">
          <thead>
            <tr className="text-left text-slate-400 border-b border-slate-700">
              <th className="py-2 font-medium">Date</th>
              <th className="py-2 font-medium">Benefit</th>
              <th className="py-2 font-medium">Note</th>
              <th className="py-2 font-medium text-right">Amount</th>
              <th className="py-2" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {sorted.map(credit => (
              <tr key={credit.id} className="border-b border-slate-800">
                <td className="py-1.5">{formatDate(credit.date, { includeYear: true })}</td>
                <td className="py-1.5">{nameById[credit.benefitId] ?? credit.benefitId}</td>
                <td className="py-1.5 text-slate-400">{credit.note ?? ''}</td>
                <td className="py-1.5 text-right text-emerald-400">${credit.amount.toFixed(2)}</td>
                <td className="py-1.5 text-right">
                  <button
                    onClick={() => save(credits.filter(c => c.id !== credit.id))}
                    className="text-slate-500 hover:text-red-400 px-2"
                    aria-label={`Delete ${nameById[credit.benefitId] ?? credit.benefitId} on ${credit.date.slice(0, 10)}`}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
