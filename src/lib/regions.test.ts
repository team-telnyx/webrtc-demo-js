import { describe, expect, it } from 'vitest';
import { Region } from '@telnyx/webrtc';
import {
  AUTO_REGION,
  REGION_OPTIONS,
  STAGING_REGION,
  toSdkRegion,
} from './regions';

describe('REGION_OPTIONS', () => {
  it('starts with auto and lists every SDK region once, plus staging', () => {
    expect(REGION_OPTIONS[0].value).toBe(AUTO_REGION);
    const values = REGION_OPTIONS.slice(1).map((o) => o.value);
    const expected = new Set<string>([
      ...Object.values(Region),
      STAGING_REGION,
    ]);
    expect(new Set(values)).toEqual(expected);
    expect(values).toHaveLength(expected.size);
  });

  it('offers staging once, labelled as the staging environment, before the deprecated names', () => {
    const staging = REGION_OPTIONS.filter((o) => o.value === STAGING_REGION);
    expect(staging).toHaveLength(1);
    expect(staging[0].label).toBe('STAGING (staging environment)');
    expect(staging[0].deprecated).toBeUndefined();
    const index = REGION_OPTIONS.findIndex((o) => o.value === STAGING_REGION);
    const firstDeprecated = REGION_OPTIONS.findIndex((o) => o.deprecated);
    expect(index).toBeLessThan(firstDeprecated);
  });

  it('offers the regions added in 2.28.x', () => {
    const values = REGION_OPTIONS.map((o) => o.value);
    expect(values).toEqual(
      expect.arrayContaining(['asia', 'in', 'me', 'au', 'sy']),
    );
  });

  it('marks south-asia as deprecated and lists it last', () => {
    const last = REGION_OPTIONS[REGION_OPTIONS.length - 1];
    expect(last.value).toBe(Region.SOUTH_ASIA);
    expect(last.deprecated).toBe(true);
    expect(last.label).toContain('ASIA');
  });

  it('maps auto to an unpinned client', () => {
    expect(toSdkRegion(AUTO_REGION)).toBeUndefined();
    expect(toSdkRegion('in')).toBe('in');
  });
});
