# Instructions permanentes pour Claude Code — Nagaw Business

## Méthode

- Développement **par phases** (voir `docs/ROADMAP.md`). Ne pas commencer une phase sans validation explicite du propriétaire.
- Avant de modifier : lire le code concerné, `IMPLEMENTATION_STATUS.md` et les ADR de `docs/DECISIONS.md`.
- Après chaque phase : mettre à jour `IMPLEMENTATION_STATUS.md` et les documents concernés, puis produire le rapport de fin de phase (sections A à I du prompt maître).
- Toute décision technique structurante fait l'objet d'un ADR dans `docs/DECISIONS.md`.

## Règles non négociables

- Pas de page vide, de bouton sans action, de TODO à la place d'une fonctionnalité, ni de données fictives présentées comme réelles.
- Ne jamais déclarer opérationnelle une intégration non vérifiée.
- Pas de `catch` vide : chaque erreur est traitée ou propagée avec contexte.
- Autorisation vérifiée côté serveur sur chaque opération. Ne jamais utiliser un `organization_id` venant du client sans vérifier l'appartenance.
- Tout nouvel endpoint métier est accompagné d'un test d'isolation inter-organisations.
- Secrets uniquement côté serveur, jamais dans `NEXT_PUBLIC_*`, jamais dans Git, jamais en clair dans les logs.
- Seuils et politiques d'action configurables en base, jamais codés en dur.
- Les migrations SQL de `supabase/migrations` sont la seule source de vérité du schéma. Ne jamais modifier une migration déjà fusionnée : en créer une nouvelle.
- Ne jamais désactiver un test pour obtenir une CI verte.
- `legacy` est la production, `main` la nouvelle version (ADR-086). Pas de push direct sur `main`. Un incrément de la nouvelle version est fusionné dans `main` par PR, automatiquement quand la CI est verte (`auto-merge.yml` ; brouillon pour retenir) ; toute autre fusion, tout changement de `legacy` et tout déploiement en production demandent une autorisation explicite.

## Commandes

À exécuter depuis la racine, toutes vertes avant chaque commit :

```
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm test:integration && pnpm build
```

## Produit

- Application SaaS de **gestion de boutique** (ADR-019) : produits et stock, ventes, statistiques et trésorerie, comptabilité SYSCOHADA, factures et devis. Une organisation est une boutique.
- **Mobile first** (360 px d'abord), responsive ordinateur, **hors ligne** pour vendre (ADR-020) : toute écriture de vente ou de stock est une opération idempotente (`client_operation_id`), revérifiée par le serveur.
- Public peu à l'aise avec le numérique : suivre `docs/DESIGN.md` (couleurs vives par module, jetons sémantiques, WCAG 2.2 AA, densité native (ADR-066) : cibles de 44 px, texte principal 16 px et secondaire 14 px au moins, une action principale par écran, mots du quotidien).
- Montants en `bigint` (`XOF` sans décimales), calculs de totaux partagés dans `packages/shared`. Factures numérotées uniquement par le serveur.

## Conventions

- L'interface est en français uniquement (ADR-012), sans bibliothèque i18n.
- L'IA est reportée (ADR-007) : aucun fournisseur à intégrer sans décision du propriétaire.
- API : modules ESM, donc des imports relatifs suffixés `.js`. Les tests unitaires s'écrivent dans `src/**/*.spec.ts`, les tests d'intégration dans `test/**/*.integration-spec.ts`. `setupApp()` est partagé entre `main.ts` et les tests.
- Web : Next.js 16 avec Cache Components. Lire `apps/web/node_modules/next/dist/docs/` avant d'utiliser une API Next.js. Une donnée dynamique doit être placée sous `<Suspense>`.
- Contrats partagés : `packages/shared`, à reconstruire (`pnpm --filter @nagaw/shared build`) avant le typecheck des applications.
- Hébergement : tout sur Vercel (ADR-010). Pas de processus permanent, le traitement asynchrone suit ADR-006.
