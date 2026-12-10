// Shared types used by both backend and frontend

export interface AdditionalCardFee {
  label: string;
  perCard: number;
  perCardByYear?: Record<string, number>;
  legacy?: {
    fee: number;
    cardsIncluded: number;
    description: string;
  };
  note?: string;
  sourceUrls: string[];
}

export interface CreditCard {
  id: string;
  name: string;
  annualFeeByYear: Record<string, number>;
  additionalCardFee?: AdditionalCardFee;
  color: string;
}

export type BenefitStatus = 'pending' | 'completed' | 'missed' | 'unavailable';

export interface StoredTransaction {
  date: string;
  description: string;
  amount: number;
  type?: string; // Transaction type (e.g., "Adjustment", "Sale", "Return" for Chase)
}

export interface InferredAirline {
  name: string;
  creditCount: number;
  latestCreditDate: string;
}

// Period definition for runtime-generated periods
export interface BenefitPeriodDefinition {
  id: string;
  startDate: string;
  endDate: string;
}

// Full period with computed usage data
export interface BenefitPeriod extends BenefitPeriodDefinition {
  usedAmount: number;
  status: BenefitStatus;
  transactions?: StoredTransaction[];
  isCurrent?: boolean;
  timeProgress?: number;
  daysLeft?: number;
  allowance?: number;
  availableNow?: number;
  policyNote?: string;
  unavailableReason?: string;
  sourceUrls?: string[];
}

// User-specific state stored in localStorage
export interface BenefitUserState {
  enrolled: boolean;
  ignored: boolean;
  annualResetDate?: string;
}

export interface CardSettings {
  newCardDuringRefresh?: boolean;
  hidden?: boolean;
  additionalCards?: number;
  legacyAdditionalCardFee?: boolean;
}

export type ResetFrequency = 'annual' | 'twice-yearly' | 'quarterly' | 'monthly' | '4-year';

export interface BenefitPolicy {
  startsOn: string;
  endsOn?: string;
  newCardStartsOn?: string;
  allowance: number;
  resetFrequency: ResetFrequency;
  description: string;
  note?: string;
  sourceUrls: string[];
  resetOnChange?: boolean;
  monthlyAllowances?: number[];
  maxPerTransaction?: number;
  tsaAllowance?: number;
}

export interface BenefitDefinition {
  id: string;
  cardId: string;
  name: string;
  shortDescription: string;
  creditAmount: number;
  resetFrequency: ResetFrequency;
  enrollmentRequired: boolean;
  unsupported?: boolean;
  excludeFromTotals?: boolean;
  // Benefits with no cap or statement credit (lounge visits). Each logged use is worth this many dollars,
  // and the benefit's value for a year is whatever was logged.
  valuePerUse?: number;
  resetBasis?: 'calendar' | 'anniversary';
  policies?: BenefitPolicy[];
}

// Full benefit with all computed fields (definition + user state + derived)
export type Benefit = BenefitDefinition &
  BenefitUserState & {
    currentUsed: number;
    status: BenefitStatus;
    startDate: string;  // Computed at runtime
    endDate: string;    // Computed at runtime
    periods?: BenefitPeriod[];
    transactions?: StoredTransaction[];
    card?: CreditCard;
    claimedElsewhereYear?: number;
    autoEnrolledAt?: string;
    annualValue?: number;
    availableNow?: number | null;
    availabilityNote?: string;
    inferredAirline?: InferredAirline;
  };


export interface BenefitsStaticData {
  cards: CreditCard[];
  benefits: BenefitDefinition[];
}

export interface CardTransactionStore {
  transactions: StoredTransaction[];
  importedAt: string; // ISO date of last import
  // Pre-matched transactions by benefit ID (computed on import)
  matchedByBenefit?: Record<string, StoredTransaction[]>;
}

// Usage the user logged by hand or imported from their own tracking spreadsheet.
// Counts toward a benefit the same way a matched statement credit does.
export interface ManualCredit {
  id: string;
  benefitId: string;
  date: string; // ISO date (UTC midnight)
  amount: number; // Positive credit value
  note?: string;
}

export interface UserBenefitsData {
  benefits: Record<string, BenefitUserState>;
  manualCredits?: Record<string, ManualCredit[]>; // Keyed by card ID
  importNotes?: Record<string, string>;
  cardTransactions?: Record<string, CardTransactionStore>;
  cardSettings?: Record<string, CardSettings>;
}


export interface Stats {
  totalBenefits: number;
  totalValue: number;
  usedValue: number;
  currentPeriodCompletedCount: number;
  ytdCompletedPeriods: number;
  ytdTotalPeriods: number;
  pendingCount: number;
  missedCount: number;
  availableValue: number;
  unknownAvailabilityCount: number;
  currentPeriodCount: number;
}



// Value captured vs annual fee for one card in one year
export interface CardYearValue {
  cardId: string;
  year: number;
  captured: number;
  fee: number;
  baseFee: number;
  additionalCardsFee: number;
  net: number;
  maxValue: number;
}

// Transaction status for card data imports
export interface TransactionStatus {
  dateRange: { min: Date; max: Date } | null;
  loggedCount?: number;
}

// Progress segment type used by UI components
export interface ProgressSegment {
  id: string;
  status: BenefitStatus;
  label?: string;
  timeProgress?: number;
  startDate?: string;
  endDate?: string;
  daysLeft?: number;
  isCurrent?: boolean;
  transactions?: StoredTransaction[];
  usedAmount?: number;
  segmentValue?: number;
  isMultiYear?: boolean; // True for 4-year benefits
  availableNow?: number;
  policyNote?: string;
  unavailableReason?: string;
  sourceUrls?: string[];
}
