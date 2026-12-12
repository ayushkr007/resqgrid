import { describe, expect, it } from 'vitest';
import type { GuidanceDTO } from '@resqgrid/contracts';
import { fixtures } from '@resqgrid/contracts/fixtures';
import { formatTime, relativeTime } from './format';
import { orderGuidance, groupByPhase, profileKeysFor } from './guidance';
import { applyOtpInput, digitsOnly, isIndianMobile, parsePastedOtp } from './otp';
import { checkState, leafIds, toggleNode, toTree, type TreeNode } from './targetTree';
import { distanceKm, nearest } from './geo';
import { getAck, readCache, saveAck, writeCache, type KV } from './storage';

const g = (over: Partial<GuidanceDTO>): GuidanceDTO => ({
  id: 'x', alertId: 'a', phase: 'before', profileKey: 'general', lang: 'en', title: 't', body: 'b',
  audioUrl: null, aiDrafted: false, reviewedBy: 'R', reviewedAt: 1, ...over,
});

describe('guidance ordering', () => {
  const items = [
    g({ id: 'gen-during', phase: 'during' }),
    g({ id: 'gen-before' }),
    g({ id: 'fish-before', profileKey: 'fisherfolk' }),
    g({ id: 'eld-before', profileKey: 'elderly' }),
    g({ id: 'or-gen', lang: 'or' }),
    g({ id: 'farm-before', profileKey: 'farmer' }),
  ];

  it('profile flags → keys', () => {
    expect([...profileKeysFor({ fisherfolk: true, elderly: true })].sort()).toEqual(['elderly', 'fisherfolk']);
    expect(profileKeysFor(null).size).toBe(0);
  });

  it('before first, household cards before general, other profiles dropped', () => {
    const out = orderGuidance(items, 'en', { fisherfolk: true, elderly: true });
    expect(out.map((o) => o.item.id)).toEqual(['fish-before', 'eld-before', 'gen-before', 'gen-during']);
    expect(out[0]!.forHousehold).toBe(true);
    expect(out[2]!.forHousehold).toBe(false);
  });

  it('only the chosen language', () => {
    expect(orderGuidance(items, 'or', null).map((o) => o.item.id)).toEqual(['or-gen']);
  });

  it('falls back to English when the language has no cards', () => {
    const enOnly = items.filter((i) => i.lang === 'en');
    expect(orderGuidance(enOnly, 'or', null).length).toBeGreaterThan(0);
  });

  it('works on the fixture alert and groups by phase', () => {
    const alert = fixtures.activeAlert!;
    const groups = groupByPhase(orderGuidance(alert.guidance, 'en', { elderly: true }));
    expect(groups[0]!.phase).toBe('before');
    expect(groups[0]!.items[0]!.item.profileKey).toBe('elderly');
  });
});

describe('OTP input', () => {
  it('keeps digits, converts Odia digits', () => {
    expect(digitsOnly('48 2-9a')).toBe('4829');
    expect(digitsOnly('୪୮୨')).toBe('482');
  });
  it('parses a pasted code', () => {
    expect(parsePastedOtp('Your OTP: 482 913')).toEqual(['4', '8', '2', '9', '1', '3']);
    expect(parsePastedOtp('12345')).toBeNull();
    expect(parsePastedOtp('1234567')).toBeNull();
  });
  it('typing advances; several digits spread; clearing stays', () => {
    const empty = ['', '', '', '', '', ''];
    expect(applyOtpInput(empty, 0, '4')).toEqual({ boxes: ['4', '', '', '', '', ''], focus: 1 });
    expect(applyOtpInput(empty, 2, '9876')).toEqual({ boxes: ['', '', '9', '8', '7', '6'], focus: 5 });
    expect(applyOtpInput(['1', '2', '', '', '', ''], 1, '')).toEqual({ boxes: ['1', '', '', '', '', ''], focus: 1 });
    expect(applyOtpInput(empty, 0, 'x')).toEqual({ boxes: empty, focus: 0 });
  });
  it('mobile rule matches the contracts', () => {
    expect(isIndianMobile('9000000001')).toBe(true);
    expect(isIndianMobile('5000000001')).toBe(false);
    expect(isIndianMobile('900000001')).toBe(false);
  });
});

describe('target tree', () => {
  const tree: TreeNode = {
    id: 'd', name: 'D', nameOr: 'D', children: [
      { id: 'b', name: 'B', nameOr: 'B', children: [
        { id: 'g1', name: 'G1', nameOr: 'G1', children: [
          { id: 'v1', name: 'V1', nameOr: 'V1', children: [] },
          { id: 'v2', name: 'V2', nameOr: 'V2', children: [] },
        ] },
        { id: 'g2', name: 'G2', nameOr: 'G2', children: [{ id: 'v3', name: 'V3', nameOr: 'V3', children: [] }] },
      ] },
    ],
  };
  it('leaves are villages', () => expect(leafIds(tree)).toEqual(['v1', 'v2', 'v3']));
  it('ticking a parent ticks every village under it', () => {
    expect([...toggleNode(tree, new Set())].sort()).toEqual(['v1', 'v2', 'v3']);
  });
  it('partial selection is indeterminate, and unticking clears it', () => {
    const sel = new Set(['v1']);
    expect(checkState(tree, sel)).toBe('some');
    expect(checkState(tree.children[0]!.children[0]!, sel)).toBe('some');
    expect(checkState(tree.children[0]!.children[1]!, sel)).toBe('none');
    expect(toggleNode(tree, sel).size).toBe(0);
  });
  it('all selected', () => expect(checkState(tree, new Set(['v1', 'v2', 'v3']))).toBe('all'));
  it('converts the geoTree fixture', () => {
    const t = toTree(fixtures.geoTree);
    expect(leafIds(t[0]!).length).toBe(2);
  });
});

describe('nearest shelter', () => {
  it('distance is roughly right (1° latitude ≈ 111 km)', () => {
    expect(distanceKm({ lat: 19, lng: 85 }, { lat: 20, lng: 85 })).toBeCloseTo(111.2, 0);
  });
  it('picks the closest', () => {
    const near = { id: 'near', lat: 19.735, lng: 85.613 };
    const far = { id: 'far', lat: 19.9, lng: 85.9 };
    expect(nearest([far, near], { lat: 19.733, lng: 85.611 })?.item.id).toBe('near');
    expect(nearest([], { lat: 0, lng: 0 })).toBeNull();
  });
});

describe('relative time', () => {
  const now = Date.UTC(2026, 11, 12, 6, 0);
  it('english', () => {
    expect(relativeTime(now - 20_000, now, 'en')).toBe('just now');
    expect(relativeTime(now - 5 * 60_000, now, 'en')).toBe('5 min ago');
    expect(relativeTime(now - 3 * 3_600_000, now, 'en')).toBe('3 h ago');
    expect(relativeTime(now - 2 * 86_400_000, now, 'en')).toBe('2 d ago');
    expect(relativeTime(now + 60_000, now, 'en')).toBe('just now');
  });
  it('odia', () => expect(relativeTime(now - 5 * 60_000, now, 'or')).toContain('ମିନିଟ'));
  it('formats in IST regardless of device zone', () => {
    expect(formatTime(Date.UTC(2026, 11, 12, 4, 30), 'en')).toBe('10:00');
  });
});

describe('ack persistence', () => {
  const mem = (): KV => {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  };
  it('remembers per alert', () => {
    const s = mem();
    expect(getAck(s, 'a1')).toBeNull();
    saveAck(s, 'a1', 100, 'c1');
    expect(getAck(s, 'a1')).toEqual({ at: 100, clientId: 'c1' });
    expect(getAck(s, 'a2')).toBeNull();
  });
  it('keeps only the newest 20', () => {
    const s = mem();
    for (let i = 0; i < 25; i++) saveAck(s, `a${i}`, i, `c${i}`);
    expect(getAck(s, 'a0')).toBeNull();
    expect(getAck(s, 'a24')).not.toBeNull();
  });
  it('survives corrupt storage', () => {
    const s = mem();
    s.setItem('resqgrid-acks', '{bad json');
    expect(getAck(s, 'a1')).toBeNull();
    saveAck(s, 'a1', 1, 'c');
    expect(getAck(s, 'a1')?.at).toBe(1);
  });
  it('response cache round-trips', () => {
    const s = mem();
    writeCache(s, 'k', { x: 1 }, 5);
    expect(readCache(s, 'k')).toEqual({ data: { x: 1 }, at: 5 });
  });
});
