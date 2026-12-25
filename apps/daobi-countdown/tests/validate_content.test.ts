import { describe, expect, it } from 'vitest';
import { AUGMENT_POOL } from '../src/data/augments';
import { SHOP_PACKS } from '../src/data/packs';
import type { StatKey } from '../src/data/types';

/**
 * Hard AI Content Validator Gate:
 * Prevents AI-generated copy/data from silently hallucinating unknown avatars,
 * overflowing 390px mobile buttons, duplicating titles, or inserting absurd stat spikes.
 */
const VALID_AVATAR_KEYS = new Set([
  'influencer',
  'landlord',
  'inspector',
  'rider',
  'auntie',
  'office_lady',
  'uncle',
  'staff',
  'rival',
  'vip',
  'supplier',
  'student',
  'cat',
]);

const STAT_KEYS: StatKey[] = ['cash', 'rep', 'hygiene', 'sanity'];

describe('AI 内容防幻觉与移动端防爆版强校验（Content Validator）', () => {
  it('所有门店事件的 avatarKey 均在漫画立绘白名单内，且无重复标题', () => {
    for (const pack of SHOP_PACKS) {
      const titles = new Set<string>();
      for (const ev of pack.events) {
        expect(
          VALID_AVATAR_KEYS.has(ev.avatarKey),
          `${pack.id}/${ev.id} 使用了未实现的 avatarKey: "${ev.avatarKey}"`
        ).toBe(true);
        expect(
          titles.has(ev.title),
          `${pack.id} 存在重复事件标题: "${ev.title}"`
        ).toBe(false);
        titles.add(ev.title);
      }
    }
  });

  it('所有事件标题、正文、选项字数满足 390px 竖屏防爆版红线，且单卡数值不越界', () => {
    for (const pack of SHOP_PACKS) {
      for (const ev of pack.events) {
        expect(ev.title.length, `标题过长 (${ev.id}): ${ev.title}`).toBeLessThanOrEqual(16);
        expect(ev.body.length, `正文过长 (${ev.id}): ${ev.body}`).toBeLessThanOrEqual(82);

        for (const [side, choice] of [
          ['left', ev.left],
          ['right', ev.right],
        ] as const) {
          expect(
            choice.label.length,
            `选项过长 (${ev.id}.${side}): ${choice.label}`
          ).toBeLessThanOrEqual(14);
          if (choice.preview) {
            expect(
              choice.preview.length,
              `预览过长 (${ev.id}.${side}): ${choice.preview}`
            ).toBeLessThanOrEqual(18);
          }
          for (const k of STAT_KEYS) {
            const v = choice.effects[k];
            if (typeof v === 'number') {
              expect(
                Math.abs(v),
                `单卡数值异常 (${ev.id}.${side}.${k}=${v})`
              ).toBeLessThanOrEqual(32);
            }
          }
        }
      }
    }
  });

  it('所有海克斯强化 ID/名称唯一且描述简洁不撑爆抽卡弹窗', () => {
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const aug of AUGMENT_POOL) {
      expect(ids.has(aug.id), `重复海克斯 ID: ${aug.id}`).toBe(false);
      expect(names.has(aug.name), `重复海克斯名称: ${aug.name}`).toBe(false);
      ids.add(aug.id);
      names.add(aug.name);
      expect(aug.name.length, `海克斯名称过长: ${aug.name}`).toBeLessThanOrEqual(10);
      expect(aug.desc.length, `海克斯描述过长: ${aug.desc}`).toBeLessThanOrEqual(48);
    }
  });
});
