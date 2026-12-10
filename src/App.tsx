import { useState, useCallback, useEffect, useMemo, lazy, Suspense } from 'react';
import type { CreditCard, Benefit, BenefitDefinition, CardSettings, CardYearValue, StoredTransaction, TransactionStatus } from '@lib/types';
import { calculateStats, summarizeCardYear } from '@lib/utils';
import { Dashboard } from './pages/Dashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BenefitsProvider } from './context/BenefitsContext';
import * as benefitsService from './services/benefits';
import { api } from './api/client';
import { saveCardTransactions, getCardTransactionDateRange, getManualCredits, updateUserState, updateCardSettings, useUserBenefitsStore } from './storage/userBenefits';

const TransactionsModal = lazy(() => import('./components/TransactionsModal/TransactionsModal').then(m => ({ default: m.TransactionsModal })));

const YEARS = [2024, 2025, 2026, 2027];

function App() {
  const userData = useUserBenefitsStore();
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [definitions, setDefinitions] = useState<BenefitDefinition[]>([]);
  const [benefits, setBenefits] = useState<Benefit[]>([]);
  const [allBenefits, setAllBenefits] = useState<Benefit[]>([]);
  const [benefitsByYear, setBenefitsByYear] = useState<Record<number, Benefit[]>>({});
  const [selectedYear, setSelectedYear] = useState(() => Math.min(Math.max(new Date().getFullYear(), YEARS[0]), YEARS[YEARS.length - 1]));
  const [error, setError] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [transactionsModalOpen, setTransactionsModalOpen] = useState(false);
  const [transactionVersion, setTransactionVersion] = useState(0);

  const refreshBenefits = useCallback(async (year: number, signal?: AbortSignal) => {
    const allBenefitsData = await benefitsService.getBenefits(undefined, true, year);
    if (signal?.aborted) return;

    const benefitsData = allBenefitsData.filter((benefit) => !benefit.ignored);

    // Every year's benefits feed the value vs annual fee history.
    const yearEntries = await Promise.all(YEARS.map(async (y) => [
      y,
      y === year ? benefitsData : (await benefitsService.getBenefits(undefined, false, y)),
    ] as const));

    if (signal?.aborted) return;

    setAllBenefits(allBenefitsData);
    setBenefits(benefitsData);
    setBenefitsByYear(Object.fromEntries(yearEntries));
  }, []);

  const loadData = useCallback(async (signal: AbortSignal | undefined, year: number) => {
    try {
      // Fetch cards and definitions from static JSON
      const [cardsData, definitionsData] = await Promise.all([
        api.getCards(),
        api.getBenefitDefinitions(),
      ]);
      
      // Check if aborted before continuing
      if (signal?.aborted) return;
      
      setCards(cardsData);
      setDefinitions(definitionsData);
      await refreshBenefits(year, signal);
    } catch (err) {
      if (signal?.aborted) return;
      setError((err as Error).message);
    } finally {
      // Data loaded
    }
  }, [refreshBenefits]);

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal, selectedYear);
    return () => {
      controller.abort();
    };
  }, [loadData, selectedYear]);

  const handleToggleEnrollment = useCallback(async (id: string) => {
    const definition = definitions.find(d => d.id === id);
    if (!definition) {
      setUpdateError('Benefit not found');
      return;
    }

    await benefitsService.toggleEnrollment(id, definition, selectedYear);
    await refreshBenefits(selectedYear);
    setUpdateError(null);
  }, [definitions, selectedYear, refreshBenefits]);

  const handleToggleVisibility = useCallback(async (id: string) => {
    const definition = definitions.find(d => d.id === id);
    if (!definition) {
      setUpdateError('Benefit not found');
      return;
    }

    const currentBenefit = allBenefits.find(b => b.id === id);
    const newIgnored = !currentBenefit?.ignored;

    await benefitsService.updateBenefit(id, definition, newIgnored, selectedYear);
    await refreshBenefits(selectedYear);
    setUpdateError(null);
  }, [definitions, allBenefits, selectedYear, refreshBenefits]);

  const handleTransactionsUpdate = useCallback(async (
    cardId: string,
    transactions: StoredTransaction[]
  ) => {
    // Save all transactions to card-level storage
    saveCardTransactions(cardId, transactions);
    
    // Bump version to trigger cardTransactionStatus recomputation
    setTransactionVersion(v => v + 1);
    
    await refreshBenefits(selectedYear);
    setUpdateError(null);
  }, [selectedYear, refreshBenefits]);

  const handleLoggedUsageChange = useCallback(async () => {
    setTransactionVersion(v => v + 1);
    await refreshBenefits(selectedYear);
  }, [selectedYear, refreshBenefits]);

  const handleAnnualResetDateChange = useCallback(async (id: string, date: string) => {
    updateUserState(id, { annualResetDate: date || undefined });
    await refreshBenefits(selectedYear);
  }, [selectedYear, refreshBenefits]);

  const handleCardSettingsChange = useCallback(async (id: string, settings: CardSettings) => {
    updateCardSettings(id, settings);
    await refreshBenefits(selectedYear);
  }, [selectedYear, refreshBenefits]);

  // Build card transaction status for UI
  // transactionVersion triggers recomputation when transactions change
  const cardTransactionStatus = useMemo(() => {
    void transactionVersion; // Used to trigger recomputation
    const status: Record<string, TransactionStatus> = {};
    for (const card of cards) {
      status[card.id] = {
        dateRange: getCardTransactionDateRange(card.id),
        loggedCount: getManualCredits(card.id).length,
      };
    }
    return status;
  }, [cards, transactionVersion]);

  const hiddenCardIds = useMemo(() => new Set(
    Object.entries(userData.cardSettings ?? {}).filter(([, settings]) => settings?.hidden).map(([id]) => id)
  ), [userData.cardSettings]);

  const visibleCards = useMemo(() => cards.filter(card => !hiddenCardIds.has(card.id)), [cards, hiddenCardIds]);
  const visibleBenefits = useMemo(() => benefits.filter(b => !hiddenCardIds.has(b.cardId)), [benefits, hiddenCardIds]);
  const visibleAllBenefits = useMemo(() => allBenefits.filter(b => !hiddenCardIds.has(b.cardId)), [allBenefits, hiddenCardIds]);

  const stats = useMemo(
    () => (cards.length ? calculateStats(visibleBenefits, selectedYear) : null),
    [cards.length, visibleBenefits, selectedYear]
  );

  const yearValues = useMemo<CardYearValue[]>(() => visibleCards.flatMap(card =>
    YEARS.map(year => summarizeCardYear(card, benefitsByYear[year] ?? [], year, undefined, userData.cardSettings?.[card.id]))
  ), [visibleCards, benefitsByYear, userData.cardSettings]);

  const handleToggleCardHidden = useCallback((cardId: string) => {
    updateCardSettings(cardId, { hidden: !hiddenCardIds.has(cardId) });
  }, [hiddenCardIds]);

  const handleClearError = useCallback(() => {
    setUpdateError(null);
  }, []);

  const handleRetry = useCallback(() => {
    loadData(undefined, selectedYear);
  }, [loadData, selectedYear]);

  const handleYearSelect = useCallback((year: number) => {
    if (year === selectedYear) return;
    const update = () => {
      setSelectedYear(year);
    };
    if (document.startViewTransition) {
      document.startViewTransition(update);
    } else {
      update();
    }
  }, [selectedYear]);
  const benefitsContextValue = useMemo(() => ({
    definitions,
    selectedYear,
    onToggleEnrollment: handleToggleEnrollment,
    onToggleVisibility: handleToggleVisibility,
    onAnnualResetDateChange: handleAnnualResetDateChange,
    onCardSettingsChange: handleCardSettingsChange,
    cardSettings: userData.cardSettings ?? {},
  }), [definitions, selectedYear, handleToggleEnrollment, handleToggleVisibility,
    handleAnnualResetDateChange, handleCardSettingsChange, userData.cardSettings]);

  if (error) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-400 mb-4">Error: {error}</p>
          <button onClick={handleRetry} className="btn-primary" type="button">
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-900">
      {updateError && (
        <div className="fixed top-4 right-4 bg-red-600 text-white px-4 py-2 rounded-lg shadow-lg z-50 flex items-center gap-2">
          <span>{updateError}</span>
          <button 
            onClick={handleClearError}
            className="text-white hover:text-red-200"
            type="button"
          >
            ✕
          </button>
        </div>
      )}
      <header className="bg-slate-800 border-b border-slate-700 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-4">
          <div className="flex flex-col gap-3 md:flex-row md:justify-between md:items-center">
            <div className="flex flex-wrap items-center gap-4">
              <h1 className="font-bold text-xl text-white">
                Use Your Benefits
              </h1>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded-lg border border-slate-700 overflow-hidden">
                  {YEARS.map(year => (
                    <button
                      key={year}
                      onClick={() => handleYearSelect(year)}
                      className={`px-3 py-1.5 text-sm font-medium transition-colors ${
                        selectedYear === year
                          ? 'bg-slate-200 text-slate-900'
                          : 'bg-slate-800 text-slate-400 hover:text-white'
                      }`}
                      type="button"
                    >
                      {year}
                    </button>
                  ))}
                </div>
                {cards.length > 1 && (
                  <div className="flex items-center gap-1 ml-2" role="group" aria-label="Cards shown">
                    {cards.map(card => {
                      const shown = !hiddenCardIds.has(card.id);
                      return (
                        <button
                          key={card.id}
                          onClick={() => handleToggleCardHidden(card.id)}
                          aria-pressed={shown}
                          title={shown ? `Hide ${card.name}` : `Show ${card.name}`}
                          className={`px-2 py-1 text-xs rounded-full border transition-colors ${
                            shown
                              ? 'border-slate-400 text-slate-200'
                              : 'border-slate-700 text-slate-500 line-through hover:text-slate-300'
                          }`}
                          type="button"
                        >
                          {card.name.replace('American Express', 'Amex')}
                        </button>
                      );
                    })}
                  </div>
                )}
                <button
                  onClick={() => setTransactionsModalOpen(true)}
                  className="p-2 hover:bg-slate-700 rounded-lg text-slate-400 hover:text-white transition-colors"
                  title="Transactions"
                  type="button"
                >
                  {/* Database with down arrow icon */}
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    {/* Database cylinder - pushed down, drawn first so arrow is on top */}
                    <ellipse cx="12" cy="14" rx="9" ry="3" />
                    <path d="M3 14v4c0 1.66 4.03 3 9 3s9-1.34 9-3v-4" />
                    {/* Big down arrow on top - drawn last so it's in front */}
                    <path d="M12 1v10m0 0l-4-4M12 11l4-4" strokeWidth="2.5" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {/* README/Book icon */}
              <a
                href="readme.html"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 hover:bg-slate-700 rounded-lg text-slate-400 hover:text-white transition-colors"
                title="View README"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>
                </svg>
              </a>
              {/* GitHub icon */}
              <a
                href="https://github.com/chet911/card_benefits"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 hover:bg-slate-700 rounded-lg text-slate-400 hover:text-white transition-colors"
                title="View on GitHub"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/>
                </svg>
              </a>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8">
        <BenefitsProvider
          value={benefitsContextValue}
        >
          <ErrorBoundary>
            <Dashboard
              benefits={visibleBenefits}
              cards={visibleCards}
              allBenefits={visibleAllBenefits}
              stats={stats}
              yearValues={yearValues}
              years={YEARS}
              cardTransactionStatus={cardTransactionStatus}
              onOpenTransactions={() => setTransactionsModalOpen(true)}
            />
          </ErrorBoundary>
        </BenefitsProvider>
      </main>

      <Suspense fallback={null}>
        <TransactionsModal
          isOpen={transactionsModalOpen}
          cards={cards}
          definitions={definitions}
          onClose={() => setTransactionsModalOpen(false)}
          onTransactionsUpdate={handleTransactionsUpdate}
          onLoggedUsageChange={handleLoggedUsageChange}
        />
      </Suspense>
    </div>
  );
}

export default App;
