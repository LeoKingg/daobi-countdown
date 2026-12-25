import { mergeSponsorConfig } from '@dy/shared-monetization';
import type { ShopPack, SponsorConfig } from '../types';
import { BBQ_PACK } from './bbq';
import { MILKTEA_PACK } from './milktea';

export const SHOP_PACKS: ShopPack[] = [MILKTEA_PACK, BBQ_PACK];

export function getPackById(id: string): ShopPack {
  return SHOP_PACKS.find((p) => p.id === id) ?? MILKTEA_PACK;
}

export function resolvePackWithSponsor(
  pack: ShopPack,
  sponsorOverride?: Partial<SponsorConfig> | null
): ShopPack {
  return {
    ...pack,
    sponsor: mergeSponsorConfig(pack.sponsor, sponsorOverride),
  };
}
