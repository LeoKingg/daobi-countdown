import type {
  MonetizationAdapter,
  RewardPlacement,
  RewardResult,
  SponsorConfig,
} from '../data/types';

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

export function loadSponsorOverride(): Partial<SponsorConfig> | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SPONSOR_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SponsorConfig>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSponsorOverride(override: Partial<SponsorConfig> | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!override) {
      localStorage.removeItem(SPONSOR_STORAGE_KEY);
      return;
    }
    localStorage.setItem(SPONSOR_STORAGE_KEY, JSON.stringify(override));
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
