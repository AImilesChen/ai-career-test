import { describe, expect, it } from 'vitest';
import { mergePublicCatalogPaths } from './sitemap-contract';

describe('R3 Batch 2 sitemap publication gate', () => {
  it('keeps catalog routes absent when flags or corpus gates do not return paths', () => {
    expect(mergePublicCatalogPaths(['/pricing'], [], [])).toEqual(['/pricing']);
  });

  it('adds only the online catalog paths returned by the gated server readers', () => {
    expect(mergePublicCatalogPaths(
      ['/pricing'],
      ['/careers', '/careers/product-manager'],
      ['/interview-prep', '/interview-prep/behavioral-example'],
    )).toEqual([
      '/pricing',
      '/careers',
      '/careers/product-manager',
      '/interview-prep',
      '/interview-prep/behavioral-example',
    ]);
  });
});
