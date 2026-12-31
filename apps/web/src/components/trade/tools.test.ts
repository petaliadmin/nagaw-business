import { describe, expect, it } from 'vitest';
import { FULL_DISPLAY } from '@/components/shell/navigation';
import {
  barTools,
  beauteTools,
  commerceTools,
  coutureTools,
  hardwareTools,
  pharmacyTools,
  phoneTools,
  restaurantTools,
  schoolTools,
  moreTools,
  toolFor,
  toolsOf,
} from './tools';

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

describe('tools of Couture (ADR-087)', () => {
  it('shows the owner the nine tools of the mock-up, in its order', () => {
    expect(labels(coutureTools('owner', FULL_DISPLAY))).toEqual([
      'Commandes',
      'Mesures',
      'Essayages',
      'Clients',
      'Tissus',
      'Modèles',
      'Argent',
      'Couturiers',
      'Rapports',
    ]);
  });

  it('keeps the till and the others, without showing one twice', () => {
    const { main, more } = toolsOf('couture', 'owner', {
      ...FULL_DISPLAY,
      ordersEnabled: true,
    });
    expect(labels(more)).toContain('Caisse');
    expect(labels(more)).toContain('Crédit');
    const all = [...main, ...more].map((tool) => tool.href);
    expect(new Set(all).size).toBe(all.length);
    expect(labels(barTools(main))[0]).toBe('Commandes');
  });

  it('does not offer fabrics to who sells only services', () => {
    const tools = coutureTools('owner', { ...FULL_DISPLAY, offer: 'services' });
    expect(labels(tools)).not.toContain('Tissus');
    expect(tools.find((t) => t.label === 'Modèles')?.href).toBe(
      '/espace/produits',
    );
  });
});

describe('tools of Beauté (ADR-089)', () => {
  it('shows the owner the nine tools, the agenda first', () => {
    expect(
      labels(beauteTools('owner', { ...FULL_DISPLAY, ordersEnabled: true })),
    ).toEqual([
      'Agenda',
      'Prestations',
      'Caisse',
      'Clientes',
      'Rappels',
      'Produits',
      'Fidélité',
      'Équipe',
      'Argent',
    ]);
  });

  it('calls « Accès » the accounts, the team being those who serve', () => {
    const { main, more } = toolsOf('beaute', 'owner', {
      ...FULL_DISPLAY,
      ordersEnabled: true,
    });
    const all = [...main, ...more];
    expect(all.filter((tool) => tool.label === 'Équipe')).toHaveLength(1);
    expect(all.find((tool) => tool.href === '/espace/equipe')?.label).toBe(
      'Accès',
    );
    expect(new Set(all.map((tool) => tool.href)).size).toBe(all.length);
  });

  it('keeps the money away from a seller', () => {
    expect(labels(beauteTools('member', FULL_DISPLAY))).not.toContain('Argent');
  });
});

describe('tools of Quincaillerie (ADR-090)', () => {
  it('shows the owner the nine tools, the worksites first', () => {
    expect(labels(hardwareTools('owner', FULL_DISPLAY))).toEqual([
      'Chantiers',
      'Devis',
      'Livraisons',
      'Caisse',
      'Stock',
      'Prix de gros',
      'Clients',
      'Crédit',
      'Argent',
    ]);
  });

  it('shows a reader no calculator, and no tool twice', () => {
    expect(labels(hardwareTools('viewer', FULL_DISPLAY))).not.toContain(
      'Chantiers',
    );
    const { main, more } = toolsOf('quincaillerie', 'owner', {
      ...FULL_DISPLAY,
      ordersEnabled: true,
    });
    const all = [...main, ...more].map((tool) => tool.href);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('tools of Téléphonie (ADR-091)', () => {
  it('shows the owner the nine tools, in the order of the mock-up', () => {
    expect(labels(phoneTools('owner', FULL_DISPLAY))).toEqual([
      'Caisse',
      'Réparations',
      'Passeports',
      'Téléphones',
      'Accessoires',
      'Garanties',
      'Pièces',
      'Clients',
      'Argent',
    ]);
  });

  it('shows no tool twice', () => {
    const { main, more } = toolsOf('telephonie', 'owner', {
      ...FULL_DISPLAY,
      ordersEnabled: true,
    });
    const all = [...main, ...more].map((tool) => tool.href);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('tools of Restaurant (ADR-092)', () => {
  it('shows the owner the nine tools, in the order of the mock-up', () => {
    expect(labels(restaurantTools('owner', FULL_DISPLAY))).toEqual([
      'Salle',
      'Commandes',
      'Cuisine',
      'Livraisons',
      'Menu du jour',
      'Ingrédients',
      'Coût des plats',
      'Équipe',
      'Argent',
    ]);
  });

  it('keeps the money from a waiter, and shows no tool twice', () => {
    expect(labels(restaurantTools('member', FULL_DISPLAY))).not.toContain(
      'Argent',
    );
    const { main, more } = toolsOf('restaurant', 'owner', {
      ...FULL_DISPLAY,
      ordersEnabled: true,
    });
    expect(labels(barTools(main)).slice(0, 3)).toEqual([
      'Salle',
      'Cuisine',
      'Commandes',
    ]);
    const all = [...main, ...more].map((tool) => tool.href);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('tools of École (ADR-093)', () => {
  it('shows the owner the nine tools, in the order of the mock-up', () => {
    expect(labels(schoolTools('owner', FULL_DISPLAY))).toEqual([
      'Élèves',
      'Classes',
      'Mensualités',
      'Encaisser',
      'Reçus',
      'Inscriptions',
      'Messages',
      'Personnel',
      'Argent',
    ]);
  });

  it('keeps the money from a teacher, and shows no tool twice', () => {
    expect(labels(schoolTools('member', FULL_DISPLAY))).not.toContain('Argent');
    const { main, more } = toolsOf('ecole', 'owner', FULL_DISPLAY);
    expect(labels(barTools(main)).slice(0, 3)).toEqual([
      'Classes',
      'Élèves',
      'Inscriptions',
    ]);
    const all = [...main, ...more].map((tool) => tool.href);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('tools of Pharmacie (ADR-094)', () => {
  it('shows the owner the nine tools, in the order of the mock-up', () => {
    expect(labels(pharmacyTools('owner', FULL_DISPLAY))).toEqual([
      'Vente',
      'Ordonnances',
      'Péremption',
      'Stock',
      'Assurances',
      'Commandes',
      'Patients',
      'Argent',
      'Rapports',
    ]);
  });

  it('keeps the prescriptions from the accountant', () => {
    const seen = labels(pharmacyTools('viewer', FULL_DISPLAY));
    expect(seen).toContain('Péremption');
    expect(seen).not.toContain('Ordonnances');
    expect(seen).not.toContain('Assurances');
    const { main, more } = toolsOf('pharmacie', 'owner', FULL_DISPLAY);
    const all = [...main, ...more].map((tool) => tool.href);
    expect(new Set(all).size).toBe(all.length);
  });
});
