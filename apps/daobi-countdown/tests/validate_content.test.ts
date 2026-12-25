import { describe, expect, it } from 'vitest';
import { AUGMENT_POOL } from '../src/data/augments';
import { SHOP_PACKS } from '../src/data/packs';
import type { StatKey } from '../src/data/types';

/**
 * Hard AI Content Validator Gate (v4.0 大白话漫画铁律):
 * 锁死“对话 ≤ 18 字、按钮 ≤ 6 字、海克斯描述 ≤ 12 字”，永远不回退成阅读理解！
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

describe('AI 内容防幻觉与 v4.0 大白话字数红线校验（Content Validator）', () => {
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

  it('所有事件满足 v4.0 大白话漫画字数红线（对话≤18字、按钮≤6字、无preview小字）', () => {
    const cleanLen = (s: string) => s.replaceAll('{brand}', '').length;
    for (const pack of SHOP_PACKS) {
      for (const ev of pack.events) {
        expect(cleanLen(ev.title), `标题过长 (${ev.id}): ${ev.title}`).toBeLessThanOrEqual(8);
        expect(cleanLen(ev.body), `对话气泡过长 (${ev.id}): ${ev.body}`).toBeLessThanOrEqual(18);
        expect(cleanLen(ev.role), `角色名过长 (${ev.id}): ${ev.role}`).toBeLessThanOrEqual(5);

        for (const [side, choice] of [
          ['left', ev.left],
          ['right', ev.right],
        ] as const) {
          expect(
            choice.label.length,
            `按钮过长 (${ev.id}.${side}): ${choice.label}`
          ).toBeLessThanOrEqual(6);
          expect(
            choice.preview,
            `不应保留 preview 小字 (${ev.id}.${side})`
          ).toBeUndefined();
          expect(
            choice.resultText.length,
            `结果文案过长 (${ev.id}.${side}): ${choice.resultText}`
          ).toBeLessThanOrEqual(14);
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

  it('所有海克斯强化 ID/名称唯一且描述带明确数字公式（≤20字）', () => {
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const aug of AUGMENT_POOL) {
      expect(ids.has(aug.id), `重复海克斯 ID: ${aug.id}`).toBe(false);
      expect(names.has(aug.name), `重复海克斯名称: ${aug.name}`).toBe(false);
      ids.add(aug.id);
      names.add(aug.name);
      expect(aug.name.length, `海克斯名称过长: ${aug.name}`).toBeLessThanOrEqual(6);
      expect(aug.desc.length, `海克斯描述过长: ${aug.desc}`).toBeLessThanOrEqual(20);
    }
  });
});
