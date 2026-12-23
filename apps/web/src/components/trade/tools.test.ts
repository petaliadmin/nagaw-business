import { describe, expect, it } from 'vitest';
import { FULL_DISPLAY } from '@/components/shell/navigation';
import { commerceTools, moreTools, toolFor } from './tools';

const labels = (tools: { label: string }[]) => tools.map((t) => t.label);

describe('tools of Commerce', () => {
  it('shows the owner the nine tools of the mock-up, in its order', () => {
    expect(labels(commerceTools('owner', FULL_DISPLAY))).toEqual([
      'Caisse',
      'Ventes',
      'Stock',
      'Clients',
      'Crédit',
      'Achats',
      'Argent',
      'Vitrine',
      'Rapports',
    ]);
  });

  it('never shows a tool the role may not open or the shop hides', () => {
    const seller = labels(commerceTools('member', FULL_DISPLAY));
    expect(seller).toContain('Caisse');
    expect(seller).not.toContain('Rapports');
    expect(seller).not.toContain('Vitrine');
    expect(labels(commerceTools('viewer', FULL_DISPLAY))).not.toContain(
      'Caisse',
    );
    const quiet = { ...FULL_DISPLAY, hiddenSections: ['credit'] as const };
    expect(labels(commerceTools('owner', quiet))).not.toContain('Crédit');
  });

  it('names a page after its closest tool', () => {
    const all = [
      ...commerceTools('owner', FULL_DISPLAY),
      ...moreTools('owner', FULL_DISPLAY),
    ];
    expect(toolFor(all, '/espace/produits/abc')?.label).toBe('Stock');
    expect(toolFor(all, '/espace/produits/fournisseurs')?.label).toBe('Achats');
    expect(toolFor(all, '/espace/tresorerie/depenses')?.label).toBe('Dépenses');
    expect(toolFor(all, '/espace/abonnement')).toBeNull();
  });
});
