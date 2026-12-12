import { describe, expect, it } from 'vitest';
import { routes, type RouteKey } from '@resqgrid/contracts';
import { buildUrl } from './url';

describe('buildUrl', () => {
  it('uses the contracts path and method table', () => {
    expect(buildUrl('health', undefined, undefined, '/api/v1')).toBe('/api/v1/health');
    expect(buildUrl('assignSos', { id: 'sos-1' }, undefined, '/api/v1')).toBe('/api/v1/sos/sos-1/assign');
    expect(routes.assignSos.method).toBe('POST');
  });
  it('adds query strings and drops empty values', () => {
    expect(buildUrl('activeAlert', undefined, { villageId: 'vil-arakhakuda' }, '/api/v1')).toBe('/api/v1/alerts/active?villageId=vil-arakhakuda');
    expect(buildUrl('listVillages', undefined, { q: '' }, '/api/v1')).toBe('/api/v1/geo/villages');
  });
  it('fails loudly when a path parameter is missing', () => {
    expect(() => buildUrl('getSos', {}, undefined, '/api/v1')).toThrow(/id/);
  });
  it('every route builds a URL under the prefix', () => {
    for (const key of Object.keys(routes) as RouteKey[]) {
      const params = routes[key].path.includes(':id') ? { id: 'x' } : undefined;
      expect(buildUrl(key, params, undefined, '/api/v1').startsWith('/api/v1/')).toBe(true);
    }
  });
});
