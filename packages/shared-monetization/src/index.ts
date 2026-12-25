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

const SPONSOR_STORAGE_KEY = 'daobi_sponsor_override_v2';

const PLACEMENT_COPY: Record<RewardPlacement, string> = {
  revive: '救急方案已生效，危急指标拉回安全区！',
  refillFlip: '心态蓄满！已重新获得 1 次「掀桌发疯」机会！',
  goldenReceipt: '已切换黑金上市纪念小票！',
};

/**
 * Clean monetization adapter interface.
 * Swap this implementation for Douyin / WeChat rewarded-video SDK when publishing.
 */
export function createDemoAdapter(): MonetizationAdapter {
  return {
    mode: 'demo',
    async requestReward(placement: RewardPlacement): Promise<RewardResult> {
      return {
        granted: true,
        message: PLACEMENT_COPY[placement],
        mode: 'demo',
      };
    },
  };
}

export function loadSponsorOverride(storageKey = SPONSOR_STORAGE_KEY): Partial<SponsorConfig> | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SponsorConfig>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSponsorOverride(
  override: Partial<SponsorConfig> | null,
  storageKey = SPONSOR_STORAGE_KEY
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!override) {
      localStorage.removeItem(storageKey);
      return;
    }
    localStorage.setItem(storageKey, JSON.stringify(override));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function mergeSponsorConfig(
  base: SponsorConfig,
  override?: Partial<SponsorConfig> | null
): SponsorConfig {
  if (!override) return { ...base };
  return {
    enabled: override.enabled ?? base.enabled,
    brandName: override.brandName?.trim() || base.brandName,
    awningText: override.awningText?.trim() || base.awningText,
    couponTitle: override.couponTitle?.trim() || base.couponTitle,
    couponSubtitle: override.couponSubtitle?.trim() || base.couponSubtitle,
    couponCode: override.couponCode?.trim() || base.couponCode,
    couponUrl: override.couponUrl?.trim() ?? base.couponUrl,
    logoDataUrl: override.logoDataUrl ?? base.logoDataUrl,
    accentColor: override.accentColor || base.accentColor,
  };
}
