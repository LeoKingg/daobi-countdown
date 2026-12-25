export type StatKey = 'cash' | 'rep' | 'hygiene' | 'sanity';

export type StatMap = Record<StatKey, number>;

export type WeatherType = 'sunny' | 'rain' | 'night' | 'hot';

export type MoodType = 'calm' | 'angry' | 'smug' | 'panic' | 'weird' | 'rich';

export type EndingKey =
  | 'cash_zero'
  | 'cash_max'
  | 'rep_zero'
  | 'rep_max'
  | 'hygiene_zero'
  | 'sanity_zero'
  | 'sanity_max'
  | 'survived_30';

export interface Choice {
  label: string;
  preview?: string;
  effects: Partial<Record<StatKey, number>>;
  resultText: string;
  tag?: string;
  chainEventId?: string;
  chainDelay?: number;
  headline?: string;
}

export interface FlipOutcome {
  label: string;
  effects: Partial<Record<StatKey, number>>;
  resultText: string;
  headline: string;
  viral: boolean;
}

export interface GameEvent {
  id: string;
  role: string;
  avatarKey: string;
  mood: MoodType;
  title: string;
  body: string;
  boss?: boolean;
  chainOnly?: boolean;
  minDay?: number;
  weight?: number;
  weather?: WeatherType;
  left: Choice;
  right: Choice;
  flipOutcome?: FlipOutcome;
}

export interface ReviveCopy {
  title: string;
  desc: string;
  buttonLabel: string;
  resolvedText: string;
  headline: string;
}

export interface EndingDef {
  key: EndingKey;
  title: string;
  stamp: string;
  victory: boolean;
  causeTemplate: string;
  roastTags: [string, string, string];
  rankBias: number;
  reviveCopy?: ReviveCopy;
}

export interface SponsorConfig {
  enabled: boolean;
  brandName: string;
  awningText: string;
  couponTitle: string;
  couponSubtitle: string;
  couponCode: string;
  couponUrl?: string;
  logoDataUrl?: string;
  accentColor?: string;
}

export interface ThemePalette {
  bg: string;
  cardBg: string;
  ink: string;
  accent: string;
  accentDark: string;
  secondary: string;
  sceneSkyDay: string;
  sceneSkyNight: string;
  counterWood: string;
  awningStripeA: string;
  awningStripeB: string;
}

export interface ShopPack {
  id: string;
  name: string;
  subtitle: string;
  sceneType: 'milktea' | 'bbq';
  badge: string;
  defaultNames: string[];
  initialStats: StatMap;
  targetDays: number;
  palette: ThemePalette;
  sponsor: SponsorConfig;
  events: GameEvent[];
  genericFlips: FlipOutcome[];
  endings: Record<EndingKey, EndingDef>;
}

export interface ScheduledChain {
  eventId: string;
  dueDay: number;
}

export interface TimelineEntry {
  day: number;
  title: string;
  outcomeTag: string;
  priority: number;
}

export interface LastResolution {
  action: 'left' | 'right' | 'flip' | 'revive';
  day: number;
  eventTitle: string;
  eventRole: string;
  choiceLabel: string;
  resultText: string;
  deltas: Partial<Record<StatKey, number>>;
  upkeepPaid?: number;
  rollKind?: 'crit' | 'backfire' | 'normal';
  augmentTriggers?: string[];
  overdriveEvents?: Array<'rep_boom' | 'hyg_gold' | 'san_zen'>;
  headline?: string;
  viral?: boolean;
  chainTriggered?: boolean;
}

export type AugmentTier = 'silver' | 'gold' | 'prismatic';

export interface AugmentDef {
  id: string;
  name: string;
  tier: AugmentTier;
  icon: string;
  buildTag: string;
  desc: string;
}

export interface AugmentOffer {
  day: number;
  tier: AugmentTier;
  choices: string[];
  rerollsLeft: number;
}

export interface GameState {
  packId: string;
  shopName: string;
  seed: number;
  seedCode: string;
  rngState: number;
  day: number;
  stats: StatMap;
  initialCash: number;
  peakCash: number;
  flipsLeft: number;
  flipsUsed: number;
  flipRefillsUsed: number;
  flipCooldownUntilDay: number;
  rage: number;
  rageMax: number;
  streak: number;
  allInLeft: number;
  allInArmed: boolean;
  revivesLeft: number;
  revivedOnce: boolean;
  augments: string[];
  pendingAugmentOffer: AugmentOffer | null;
  currentEventId: string | null;
  usedEventIds: string[];
  seenBossIds: string[];
  chainQueue: ScheduledChain[];
  headlines: string[];
  timelineLog: TimelineEntry[];
  lastResolution: LastResolution | null;
  endingKey: EndingKey | null;
  weather: WeatherType;
  turnCount: number;
  goldenReceipt: boolean;
}

export interface RunSummary {
  shopName: string;
  packName: string;
  daysSurvived: number;
  finalCashYuan: number;
  initialCashYuan: number;
  peakCashYuan: number;
  ending: EndingDef;
  causeText: string;
  rank: 'EX' | 'S' | 'A' | 'B' | 'C' | 'F';
  rankTitle: string;
  beatPercent: number;
  seedCode: string;
  uniqueCouponCode: string;
  augments: AugmentDef[];
  headlines: string[];
  highlights: TimelineEntry[];
  flipsUsed: number;
  revivedOnce: boolean;
  goldenReceipt: boolean;
  stats: StatMap;
  sponsor: SponsorConfig;
  shareText: string;
}

export type RewardPlacement = 'revive' | 'refillFlip' | 'goldenReceipt';

export interface RewardResult {
  granted: boolean;
  message: string;
  mode: 'demo' | 'ad' | 'sponsor';
}

export interface MonetizationAdapter {
  readonly mode: 'demo' | 'ad';
  requestReward(placement: RewardPlacement): Promise<RewardResult>;
}
