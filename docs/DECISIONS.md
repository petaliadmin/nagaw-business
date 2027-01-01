# Décisions techniques (ADR)

Chaque décision a un statut : **Proposée**, **Acceptée**, **Remplacée**, **Reportée**. Les ADR 001 à 010 ont été validés le 2026-10-20, avec les ajustements suivants du propriétaire : IA reportée (Q2), API hébergée sur Vercel (Q6), interface en français uniquement (Q7).

---

## ADR-001 — Monorepo pnpm workspaces

- **Statut** : Acceptée
- **Contexte** : le dépôt est vide. Le frontend, l'API, le worker et les contrats partagés doivent évoluer ensemble.
- **Décision** : utiliser un monorepo **pnpm workspaces** avec `apps/web`, `apps/api`, `packages/shared` et `supabase/`. Pas de Turborepo au départ. Des scripts pnpm récursifs suffisent ; un outil de build incrémental ne sera ajouté que si les temps de CI le justifient.
- **Conséquences** : une seule PR peut modifier un contrat d'API et ses deux consommateurs.

## ADR-002 — Frontend Next.js (App Router) + Tailwind

- **Statut** : Acceptée
- **Décision** : utiliser Next.js (dernière version stable compatible), React, TypeScript `strict` et Tailwind CSS, avec des composants accessibles de type **shadcn/ui** (Radix), copiés dans le dépôt et non pris comme dépendance opaque. La validation des formulaires repose sur **react-hook-form + zod**, avec des schémas partagés via `packages/shared`.
- **Règle** : le frontend n'utilise Supabase que pour l'**authentification** (clé `anon` publique). Toutes les données métier passent par l'API.

## ADR-003 — API NestJS versionnée `/api/v1`

- **Statut** : Acceptée
- **Décision** : NestJS, modules par domaine, DTO validés côté serveur (zod via un pipe partagé, décision confirmée en Phase 2 lors du premier endpoint avec corps de requête), OpenAPI/Swagger, filtre d'exceptions global, logs JSON structurés (pino). Limitation de débit : sur Vercel, chaque instance a sa propre mémoire, donc un compteur en mémoire est inefficace. Le stockage des compteurs (Postgres ou Vercel Firewall) sera choisi en Phase 2.

## ADR-004 — Supabase : Postgres + Auth + Storage, migrations SQL versionnées

- **Statut** : Acceptée
- **Décision** : les migrations SQL dans `supabase/migrations` (Supabase CLI) constituent la **seule source de vérité** du schéma. L'API accède à Postgres via une connexion directe et un query builder typé (**Kysely**, avec types générés depuis la base). Aucun ORM ne génère ses propres migrations.
- **Alternatives écartées** : Prisma et Drizzle, dont les migrations entreraient en concurrence avec celles de Supabase ; `supabase-js` côté serveur, qui ne gère pas les transactions.

## ADR-005 — Isolation multi-tenant : contrôle applicatif + RLS en défense en profondeur

- **Statut** : Acceptée
- **Décision** :
  1. L'API vérifie le JWT Supabase (JWKS) à chaque requête.
  2. L'organisation active est transmise par en-tête (`X-Organization-Id`). L'API **vérifie l'appartenance** (`organization_memberships`) et charge le rôle. Un `organization_id` venant du client n'est jamais utilisé sans cette vérification.
  3. Chaque requête métier est filtrée par `organization_id` via un repository de base qui l'impose.
  4. La RLS est activée sur toutes les tables métier. Les rôles `anon` et `authenticated` n'ont **aucun accès direct** aux tables métier, ce qui couvre le cas d'une clé `anon` utilisée en dehors du frontend. L'API utilise un rôle Postgres dédié.
  5. Des tests d'intégration démontrent qu'une organisation A ne peut ni lire ni modifier les ressources de B, endpoint par endpoint.

## ADR-006 — Traitement asynchrone compatible Vercel

- **Statut** : Acceptée (révisée le 2026-10-20 suite au choix de Vercel pour l'API)
- **Contexte** : Vercel n'exécute pas de processus permanent. Un worker pg-boss en écoute continue n'y est donc pas possible.
- **Décision** : la file de tâches est une **table Postgres** (`jobs`), consommée par `SELECT … FOR UPDATE SKIP LOCKED`. Un endpoint interne de l'API traite un lot borné par la durée maximale d'une fonction. Il est déclenché :
  1. immédiatement après la mise en file (appel asynchrone non bloquant) ;
  2. par **Vercel Cron**, en filet de sécurité et pour les planifications. Il est protégé par `CRON_SECRET`.
- **Contraintes** : chaque job doit être idempotent et découpable en étapes courtes. Une étape longue est reprise au cycle suivant.
- **À vérifier en Phase 7** : la fréquence minimale de Vercel Cron selon le plan de l'équipe (le plan Hobby est limité à une exécution quotidienne). L'alternative est Vercel Queues.

## ADR-007 — Couche IA indépendante du fournisseur

- **Statut** : **Reportée** (décision du propriétaire, 2026-10-20)
- **Décision** : aucun fournisseur IA n'est intégré pour l'instant. Les phases Agents (5) et Moteur (7) livrent la configuration, le moteur d'exécution, les politiques et les approbations, sans appel à un modèle. Les capacités IA sont affichées comme **non configurées**, et non comme disponibles.
- **Quand l'IA sera réactivée** : une interface `LlmProvider` (messages, outils, sortie structurée, timeouts, comptage de jetons) avec un adaptateur par fournisseur. Les sorties du modèle restent non fiables : chaque appel d'outil passe par le moteur de politiques (ADR-008), puis par la validation des paramètres.

## ADR-008 — Moteur de politiques et approbations liées à l'empreinte de l'action

- **Statut** : Acceptée
- **Décision** : chaque outil déclare une catégorie d'action. L'organisation et l'agent associent à chaque outil une politique : `read_only`, `prepare_only`, `auto_within_limits`, `approval_required` ou `forbidden`, avec des conditions (par exemple un seuil de montant) **stockées en base**, jamais codées en dur. Une approbation référence un **hash canonique** de l'outil et de ses paramètres significatifs. Si les paramètres changent, le hash ne correspond plus et l'approbation est invalide.

## ADR-009 — Chiffrement applicatif des credentials d'intégration

- **Statut** : Acceptée
- **Décision** : les jetons et clés d'intégration sont chiffrés (AES-256-GCM) par l'API avec une clé maître hors base (variable d'environnement, rotation documentée). Ils ne sont jamais renvoyés au frontend et sont masqués dans les logs. Supabase Vault reste une alternative à évaluer en Phase 9.

## ADR-010 — Hébergement entièrement sur Vercel

- **Statut** : Acceptée (Q6, 2026-10-20)
- **Décision** : deux projets Vercel dans l'équipe `Petalia`, reliés au dépôt GitHub :
  - `nagaw-web` (racine `apps/web`, framework Next.js) ;
  - `nagaw-api` (racine `apps/api`, framework NestJS, une fonction unique).
    Leurs fonctions s'exécutent dans la région `cdg1` (Paris), proche de la base Supabase `eu-west-3`. Trois environnements sont prévus : local, préproduction (déploiements _preview_) et production, chacun avec son propre projet Supabase.
- **Conséquences** : le traitement asynchrone suit ADR-006 révisé. Les connexions Postgres passent par le pooler Supabase (mode transaction), car les fonctions serverless ouvrent de nombreuses connexions courtes.

## ADR-011 — Versions d'outillage

- **Statut** : Acceptée (Phase 1)
- **Décision** :
  - TypeScript 6.0, car TypeScript 7 est publié mais encore incompatible avec le CLI NestJS 12, qui exige `~6.0` ;
  - Node.js 24 en CI et sur Vercel (`.nvmrc`) ;
  - Next.js 16.4 avec Cache Components ;
  - NestJS 12 en modules ESM ;
  - Vitest pour tous les paquets ;
  - oxlint pour l'API, ESLint pour le web, Prettier pour le formatage.

## ADR-012 — Interface en français uniquement

- **Statut** : Acceptée (Q7, 2026-10-20)
- **Décision** : pas de bibliothèque i18n. Les textes sont écrits directement en français. Les dates et montants passent par `Intl` avec la locale `fr`, dans le fuseau de l'organisation. Un passage à l'i18n reste possible plus tard, mais ne sera pas préparé à l'avance.

## ADR-013 — Schéma privé `app` et rôle Postgres dédié `nagaw_api`

- **Statut** : Acceptée (Phase 2)
- **Décision** :
  - les tables métier sont dans le schéma `app`, non exposé par l'API Data de Supabase ;
  - l'API se connecte avec le rôle `nagaw_api`, qui dispose de `SELECT`, `INSERT` et `UPDATE` sur les tables utiles, de `SELECT` et `INSERT` seulement sur `audit_logs`, et d'aucun `DELETE` ;
  - `anon` et `authenticated` n'ont aucun droit sur le schéma ;
  - la RLS est activée partout, avec des politiques ouvertes uniquement à `nagaw_api` ;
  - `audit_logs` est protégé contre `UPDATE`, `DELETE` et `TRUNCATE` par des triggers, y compris pour le propriétaire des tables.
- **Conséquence** : la clé publishable de Supabase, présente dans le navigateur, ne donne accès à aucune donnée métier, même en cas de bug de l'API.
- **Mot de passe du rôle** : il est défini par le propriétaire, hors de Git (voir `docs/DEPLOYMENT.md`).

## ADR-014 — Authentification : Supabase Auth, jetons asymétriques vérifiés par l'API

- **Statut** : Acceptée (Phase 2)
- **Décision** :
  - le web utilise `@supabase/ssr` : session dans des cookies, rafraîchie par `proxy.ts`, et formulaires traités par des Server Actions qui valident les champs côté serveur ;
  - les liens d'e-mail (confirmation, réinitialisation du mot de passe) utilisent le flux PKCE et aboutissent sur `/auth/callback`, qui n'accepte que des redirections internes ;
  - l'API vérifie chaque jeton avec le JWKS du projet : signature ES256/RS256, émetteur, audience `authenticated`, expiration, rejet des utilisateurs anonymes ;
  - un projet encore signé avec le secret HS256 _legacy_ n'est pas pris en charge : `/health/ready` le détecte (`auth: "no_signing_keys"`).

## ADR-015 — Invitations par lien, sans fournisseur d'e-mail pour l'instant

- **Statut** : Acceptée pour l'instant (Phase 4, 2026-10-23), à revoir lors du choix d'un fournisseur d'e-mail
- **Contexte** : la roadmap prévoyait d'envoyer les invitations par e-mail. Aucun fournisseur d'e-mail transactionnel n'a encore été choisi ni configuré, et une intégration non vérifiée ne doit pas être présentée comme opérationnelle.
- **Décision** :
  - l'API crée l'invitation et renvoie le jeton **une seule fois** ; le web affiche le lien `/invitation?jeton=…` à l'administrateur, qui le transmet lui-même ;
  - l'interface indique explicitement que l'envoi automatique par e-mail n'est pas configuré ;
  - le jeton fait 256 bits ; seul son hash SHA-256 est stocké ; il expire selon `organizations.invitation_ttl_hours`, sert une seule fois et n'est accepté que par l'utilisateur dont l'adresse de profil est l'adresse invitée ;
  - le jeton circule dans le corps des requêtes vers l'API (jamais dans son URL, donc jamais dans ses logs) ; la page d'invitation n'envoie pas de `Referer`.
- **Suite** : quand le propriétaire aura choisi un fournisseur (par exemple Resend ou Brevo), l'API enverra le même lien par e-mail. L'affichage du lien restera disponible en secours.

## ADR-016 — Agents : configuration versionnée, test contrôlé déterministe, registre d'outils en code

- **Statut** : **Remplacée par ADR-017** (les agents ont été retirés le 2026-10-23). Acceptée initialement en Phase 5.
- **Décision** :
  - l'identité d'un agent (nom, domaine, statut) est modifiable ; tout ce qui pilote son comportement est dans des **versions immuables** (`agent_versions`, ajout seul) : chaque modification crée une version, l'historique n'est jamais réécrit ;
  - le cycle de vie est brouillon → actif ↔ suspendu → archivé ; l'archivage est définitif ; l'activation (et toute nouvelle version d'un agent actif) exige une configuration complète ;
  - le « test contrôlé » est **déterministe** : vérifications de la configuration et consignes assemblées, sans appel de modèle ni action (ADR-007) ;
  - les outils sont déclarés dans un registre en code (`packages/shared/src/agents.ts`) ; un outil n'est autorisable que lorsqu'il est implémenté et testé (`available: true`). `email.send` est annoncé, non disponible (Phase 9) ;
  - les plafonds (nombre d'agents, étapes et durée par exécution) sont des colonnes de `organizations`, non modifiables par l'organisation elle-même (préparation des quotas de la Phase 12).
- **Conséquence** : aucune configuration de modèle n'existe tant qu'un fournisseur n'est pas choisi ; les colonnes `provider`/`model` seront ajoutées à ce moment.

## ADR-017 — Application 100 % manuelle pour l'instant

- **Statut** : Acceptée (décision du propriétaire, 2026-10-23) ; contexte produit remplacé par ADR-019 (proposée), principe « 100 % manuel » maintenu
- **Décision** : « pour l'instant l'application doit être 100 % manuelle : pas d'automatisation, ni agent IA ».
  - Aucune planification, aucun déclenchement automatique, aucune tâche de fond : une personne lance toujours le travail.
  - Aucun modèle d'IA n'est intégré ni appelé (complète ADR-007).
  - **Aucun agent** : la section Agents est retirée de l'application, de l'API et des contrats partagés (décision du propriétaire, 2026-10-23). Les responsabilités sont confiées à un membre de l'équipe (migration `20261023211917_responsibility_assignee`). Les tables `agents` et `agent_versions` sont conservées en base, inutilisées : aucune donnée n'est supprimée sans accord explicite.
- **Conséquences** :
  - Phase 6 : la planification prévue (fréquence, heure) est retirée ; une responsabilité se déclenche uniquement à la main.
  - Phase 7 redéfinie par le propriétaire : **suivi manuel des tâches** (une personne lance, renseigne et clôt chaque tâche) ; Phase 11 (tâches planifiées) reportée ; ADR-006 (traitement asynchrone) suspendue.
  - Phases 8 (approbations d'actions) et 9 (outils et intégrations) à redéfinir, faute d'actions automatiques.

## ADR-018 — Suivi manuel des tâches

- **Statut** : Acceptée le 2026-10-23 (Phase 7 validée par le propriétaire), puis remplacée par ADR-019 : le module Tâches est retiré sur décision du propriétaire (2026-10-24). Les tables restent en base, inutilisées.
- **Contexte** : la Phase 7 est redéfinie par ADR-017 : une personne lance, renseigne et clôt chaque tâche ; rien ne s'exécute automatiquement.
- **Décision** :
  - une tâche est ponctuelle ou rattachée à une responsabilité **active et dans sa période** ; elle est confiée à un membre actif (clé étrangère composite vers les appartenances) ;
  - cycle de vie : à faire → en cours ↔ bloquée → terminée ou annulée ; terminée et annulée sont définitives ; un blocage exige un motif, une clôture exige un résultat (atteint, partiel, non atteint) et un compte rendu ; ces règles sont aussi des contraintes SQL ;
  - droits (choix recommandés, appliqués faute de réponse explicite) : propriétaires et administrateurs lancent et modifient toutes les tâches ; un membre lance des tâches **pour lui-même**, ponctuelles ou sur les responsabilités qui lui sont confiées, et fait avancer les siennes ; un lecteur consulte ;
  - la limite « tâches par jour » d'une responsabilité compte les tâches lancées le jour même dans le fuseau de l'organisation ; le plafond `max_open_tasks` (défaut 500) borne les tâches ouvertes ; les deux sont vérifiés sous verrou de l'organisation ;
  - le journal d'une tâche est fait de **notes en ajout seul** (`task_notes`) ; les changements de statut et les modifications sont dans `audit_logs`. Les tables `task_steps` et `task_events`, prévues pour l'exécution automatique, ne sont pas créées ;
  - un blocage affiche la personne à prévenir définie sur la responsabilité ; **aucune notification n'est envoyée** (pas de fournisseur d'e-mail, ADR-015).

## ADR-019 — Repositionnement : application de gestion de boutique

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-24, questions tranchées : voir **Décisions du propriétaire**). Retrait de Responsabilités et Tâches fait en Phase 8.
- **Contexte** : le propriétaire redéfinit le produit : « une application SaaS moderne, mobile first, responsive desktop, hors ligne, de gestion de boutique », avec produits et stock, ventes, statistiques (chiffre d'affaires, trésorerie), comptabilité, factures et devis. Elle doit être jolie, colorée, accessible, et facile pour les personnes peu à l'aise avec le numérique.
- **Décision proposée** :
  - le socle livré est conservé tel quel : authentification (ADR-014), multi-tenant (ADR-005, ADR-013), équipe et invitations (ADR-015), journal d'audit. Une **organisation** devient une **boutique** dans l'interface ; le schéma garde le nom `organizations` ;
  - les rôles restent `owner`, `admin`, `member`, `viewer`, présentés comme propriétaire, gérant, vendeur et lecteur (comptable) ; les permissions boutique sont ajoutées dans `packages/shared/src/permissions.ts` ;
  - les modules **Responsabilités** et **Tâches** (Phases 6 et 7, ADR-018) sont **retirés** de la navigation, de l'API et des contrats partagés, comme les agents (ADR-017) ; leurs tables sont conservées, inutilisées : aucune donnée n'est supprimée sans accord explicite ;
  - ADR-017 reste en vigueur : pas d'IA, pas d'agent, pas de tâche planifiée. Un calcul déterministe déclenché par une saisie (stock, écriture comptable, numéro de facture) fait partie de l'opération et n'est pas une automatisation ;
  - les phases 8 (approbations), 9 (outils et intégrations), 10 (documents) et 11 (notifications, planification) sont **remplacées** par les phases boutique de `ROADMAP.md` ;
  - devise par défaut `XOF` (sans décimales, montants en `bigint`), comptabilité selon le SYSCOHADA révisé, en commençant par le système minimal de trésorerie ;
  - les paiements Mobile Money sont **saisis à la main** ; aucune intégration de paiement n'est présentée comme opérationnelle tant qu'elle n'est pas choisie et vérifiée.
- **Décisions du propriétaire (2026-10-24)** :
  1. Responsabilités et Tâches : **retirées** (en Phase 8) ;
  2. comptabilité au MVP : **système minimal de trésorerie** SYSCOHADA ; la partie double vient plus tard ;
  3. impression de tickets sur imprimante Bluetooth : **au MVP** (ADR-022) ;
  4. police : **Nunito** (ADR-021).

## ADR-020 — Mode hors ligne : PWA, base locale et synchronisation par opérations idempotentes

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-24). Socle livré en Phase 8 ; base locale, appareils et synchronisation livrés en Phase 11 (ADR-025).
- **Contexte** : la connexion est intermittente chez les commerçants visés. Un vendeur ne doit jamais être empêché d'encaisser. L'architecture actuelle (toutes les données passent par l'API, ADR-002) suppose une connexion permanente. Vercel n'héberge pas de processus permanent (ADR-010), ce qui n'est pas un obstacle : la synchronisation est initiée par l'appareil.
- **Décision proposée** :
  - le web devient une **PWA installable** (manifeste, service worker) : l'application s'ouvre sans réseau ; l'outil de service worker est choisi en Phase 8 après lecture du guide PWA de la version installée de Next.js ;
  - une **base locale IndexedDB** (bibliothèque type Dexie) contient, par boutique : le catalogue, les stocks connus, les clients, les ventes et opérations en attente ;
  - toute écriture hors ligne est une **opération** avec un identifiant UUID généré sur l'appareil, envoyée par lot à `POST /api/v1/sync` quand le réseau revient. L'identifiant sert de clé d'idempotence (`UNIQUE (organization_id, client_operation_id)`) : un renvoi ne crée jamais de doublon ;
  - **le serveur reste l'autorité** : il revérifie l'appartenance, le rôle et les règles métier de chaque opération (prix, remises autorisées, produit existant). Une opération refusée est renvoyée avec son motif et affichée sur l'appareil, jamais ignorée en silence ;
  - les ventes et mouvements de stock sont en **ajout seul** : ils ne créent pas de conflit. Le stock est la somme des mouvements ; deux ventes hors ligne du même dernier article donnent un stock négatif **signalé** au gérant, plutôt qu'une vente refusée après coup ;
  - les données modifiables (produit, client) portent un numéro de version : une modification faite sur une version dépassée est présentée comme un conflit à résoudre, pas écrasée ;
  - hors ligne, un appareil émet des **tickets de caisse** numérotés avec son préfixe (`A3-000127`). Les **numéros de facture** légaux, séquentiels sans trou, ne sont attribués que par le serveur ; une facture créée hors ligne est un brouillon jusqu'à la synchronisation ;
  - quotas et durée de vie : un appareil garde au plus N jours d'opérations non synchronisées (valeur configurable en base) et alerte avant ;
  - la déconnexion efface la base locale de l'appareil ; une opération non synchronisée bloque la déconnexion avec un avertissement explicite.
- **Conséquences** : chaque module de vente et de stock est conçu dès sa phase pour l'écriture hors ligne (identifiant client, opération rejouable) ; les lectures analytiques (statistiques, comptabilité) restent en ligne, avec la dernière version consultée en cache. Le jeton Supabase expire : l'appareil continue de travailler hors ligne avec l'identité connue, et la synchronisation exige une session rafraîchie.
- **Mise en œuvre (Phase 8)** :
  - service worker écrit à la main (`apps/web/src/lib/pwa/service-worker-source.ts`, servi sur `/sw.js`), plutôt qu'une bibliothèque (Serwist) : une soixantaine de lignes, testées unitairement, sans dépendance ni étape de build supplémentaire ;
  - il ne met en cache **aucune donnée d'utilisateur** : seulement la page `/hors-ligne`, ses fichiers et les fichiers immuables de `/_next/static/`. Les pages et les réponses de l'API passent toujours par le réseau ; une navigation impossible affiche la page hors ligne ;
  - le cache est versionné par build (`NAGAW_BUILD_ID`) et les anciens caches sont supprimés à l'activation ;
  - `experimental.useOffline` de Next.js met en attente navigations et Server Actions pendant la coupure et les relance au retour du réseau ; le hook `useOffline` alimente le bandeau « Pas de connexion internet ».
- **Alternatives écartées** : PowerSync, ElectricSQL ou réplication Postgres directe vers le client, qui contourneraient l'API et donc les contrôles d'ADR-005 et ADR-013 ; application native, plus coûteuse à distribuer et à maintenir pour un premier produit.

## ADR-021 — Design system coloré et accessible, mobile first

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-24), livrée en Phase 8.
- **Décision proposée** : palette vive avec une couleur par module, jetons sémantiques Tailwind 4, police **Nunito** (choix du propriétaire, 2026-10-24), typographie de 16 px minimum, cibles tactiles de 48 px, WCAG 2.2 AA vérifié automatiquement (axe-core) et tests sur mobile (360 px) et ordinateur. Détail et contrastes calculés : [`DESIGN.md`](./DESIGN.md).
- **Conséquence** : l'interface livrée en Phases 3 à 7 est reprise en Phase 8 avec ces jetons et la nouvelle navigation (barre inférieure sur mobile, barre latérale sur ordinateur).

## ADR-022 — Impression des tickets sur imprimante thermique Bluetooth, dès le MVP

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-24, inclusion au MVP). Mise en œuvre en Phase 10.
- **Contexte** : les boutiques utilisent des imprimantes thermiques portables (papier de 58 ou 80 mm, commandes ESC/POS). L'application est une PWA (ADR-020), et non une application native.
- **Décision proposée** :
  - impression via **Web Bluetooth** (Bluetooth basse consommation, profil GATT), depuis le navigateur, **sans réseau** : le ticket est généré sur l'appareil à partir de la vente locale ;
  - un encodeur ESC/POS dans `apps/web/src/lib/printing/` (texte, montants alignés, accents, coupe du papier), testé unitairement ;
  - l'imprimante choisie et la largeur du papier sont des réglages **de l'appareil** (stockés localement), pas de la boutique ;
  - en secours, toujours disponibles : partage du ticket en image ou en PDF (WhatsApp) et impression système du navigateur.
- **Limites connues, à vérifier sur du matériel réel avant de déclarer la fonction opérationnelle** :
  - Web Bluetooth n'existe que sur les navigateurs Chromium (Chrome, Edge) sous Android et sur ordinateur ; il est absent de Safari sur iPhone et de Firefox : ces appareils n'ont que le secours ;
  - beaucoup d'imprimantes d'entrée de gamme n'offrent que le Bluetooth « classique » (profil série), inaccessible à Web Bluetooth : l'application annoncera la liste des modèles **testés** ;
  - si les modèles courants chez les boutiques pilotes ne sont pas compatibles, l'alternative est d'emballer la PWA dans une application Android (par exemple Capacitor) avec un module Bluetooth natif : cela ferait l'objet d'un nouvel ADR.
- **État (Phase 10)** : non livrée. La Phase 10 fournit l'impression par l'imprimante du système (mise en page 58 mm) et le partage du ticket sur WhatsApp. L'impression Bluetooth directe sera développée dès qu'au moins un modèle d'imprimante réel sera disponible pour les essais : elle ne sera pas annoncée avant d'avoir été vérifiée.
- **Cible fixée par le propriétaire (2026-10-24)** : être compatible avec les modèles les plus répandus sur le marché, **en priorité les petites imprimantes portables 58 mm**. Conséquence : la Phase 10 commence par un banc d'essai sur plusieurs de ces modèles ; comme une grande partie d'entre eux n'offre que le Bluetooth classique, l'emballage Android (Capacitor) est probablement nécessaire pour atteindre cette cible, et fera l'objet d'un ADR au vu des résultats.

## ADR-023 — Catalogue et stock : prix TTC, stock par mouvements, photos en base

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-24, Phase 9).
- **Décision** :
  - **prix de vente taxes comprises** : c'est le prix affiché et payé en boutique. Le taux de taxe du produit sert à retrouver le hors-taxe sur les factures (Phase 12). Les taux sont des données de la boutique (`tax_rates`), jamais codés en dur ;
  - **montants entiers en unités mineures** de la devise de la boutique, lus et affichés par des fonctions partagées (`packages/shared/src/money.ts`) ; **quantités** en `numeric(14,3)`, entières pour les unités comptées à la pièce (pièce, carton, sac…), décimales pour le poids, le volume et la longueur ;
  - **le stock n'est jamais écrasé** : il est la somme d'un journal de mouvements en ajout seul (stock de départ, entrée, perte, inventaire ; vente et retour en Phase 10). Un inventaire enregistre la quantité comptée et l'écart. Une perte supérieure au stock est refusée ; l'inventaire corrige un stock faux ;
  - chaque création (produit, mouvement) porte un **identifiant d'opération** fourni par l'appareil : un renvoi répond 200 avec le résultat d'origine, sans doublon (préparation d'ADR-020) ; les modifications d'un produit exigent la **version** lue (409 `VERSION_CONFLICT` sinon) ;
  - seuls le propriétaire et les gérants gèrent le catalogue et le stock (`catalog.manage`, `stock.move`) ; tout le monde le consulte (`catalog.read`) ;
  - noms uniques parmi les éléments actifs (insensible à la casse) ; **archivage** au lieu de suppression ; plafonds par boutique en base (`max_products`, `max_product_categories`, `max_suppliers`, `max_tax_rates`) ;
  - **photos dans Postgres** (`product_photos`, 512 Ko au plus), réduites à 800 px et réencodées en WebP (ou JPEG) **sur l'appareil**, vérifiées par signature côté API, servies au navigateur par une route du web qui relaie la session. Supabase Storage aurait demandé une nouvelle clé privilégiée côté API et une intégration non vérifiée ; le passage à Storage reste possible si le volume le justifie.
- **Conséquence** : une photo retirée est masquée (`photo_sha256` à null), ses octets restent jusqu'à la prochaine photo, faute de droit `DELETE` pour l'API (ADR-013).

## ADR-024 — Ventes au comptoir et crédit client

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-24, Phase 10).
- **Décision** :
  - **le serveur fait foi** : l'appareil n'envoie que les produits, les quantités, la remise et les paiements. Les prix sont relus dans le catalogue et les totaux recalculés avec la même fonction partagée (`computeSaleTotals`). Si le total affiché au vendeur diffère, la vente est refusée (`PRICE_CHANGED`) avec le nouveau total : jamais de surprise à la caisse ;
  - **taxes incluses** : la taxe de chaque ligne est extraite du montant payé après une remise répartie au prorata des lignes ;
  - **remise** sur la vente entière ; un vendeur est limité par `organizations.seller_max_discount_basis_points` (10 % par défaut, réglable en base), le propriétaire et les gérants non ;
  - **paiements** : espèces (somme reçue et monnaie rendue), Mobile Money saisi à la main avec l'opérateur et le numéro de transaction facultatif (aucune intégration, ADR-019), carte, **crédit** ; plusieurs moyens par vente ; leur somme égale exactement le total ;
  - **crédit client** : le solde dû n'est jamais stocké, il est calculé (crédits des ventes non annulées moins remboursements) ; un plafond de crédit facultatif par client est vérifié sous verrou ; un remboursement ne peut pas dépasser le solde ;
  - **stock** : chaque vente crée des mouvements `sale` liés à la vente ; le stock peut devenir négatif plutôt que de bloquer une vente déjà faite (ADR-020) ;
  - **numéros de ticket** séquentiels par boutique, pris sous verrou de la boutique (sans trou) ; les numéros par appareil viendront avec le hors ligne (Phase 11) ;
  - **une vente n'est jamais modifiée** : lignes et paiements en ajout seul ; seule l'**annulation** est possible (propriétaire ou gérant, motif obligatoire), garantie par un trigger en base ; elle remet les articles en stock par des mouvements `return` et efface le crédit correspondant ;
  - **visibilité** : un vendeur voit ses propres ventes ; propriétaire, gérants et lecteur voient toutes celles de la boutique.
- **Reporté** : retours partiels (une partie des articles), caisses et clôture de caisse (Phase 13), impression Bluetooth (ADR-022).

## ADR-025 — Caisse hors ligne : page statique, file d'attente et prix vu par le client

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-24, Phase 11).
- **Contexte** : ADR-020 fixe le principe ; cette décision précise la mise en œuvre de la vente sans réseau.
- **Décision** :
  - **une seule caisse**, `/caisse`, page **statique** (aucune donnée de personne dans son code), gardée par le service worker : elle s'ouvre sans réseau. Elle lit le catalogue, les clients et l'appareil dans une base locale **IndexedDB**, rafraîchie à chaque ouverture avec réseau. L'ancienne page `/espace/vendre` redirige vers elle ;
  - **toute vente passe par la file d'attente** du téléphone, même en ligne : elle est enregistrée localement (avec son numéro de ticket d'appareil), puis envoyée aussitôt si le réseau le permet. Il n'existe donc qu'un seul chemin, testé hors ligne comme en ligne ;
  - **appareils** : un navigateur s'enregistre à la première ouverture de la caisse et reçoit un préfixe (`A`, `B`… `AA`) ; ses tickets hors ligne sont numérotés `B-000012`. Le serveur attribue en plus son numéro séquentiel à l'arrivée. Un gérant peut **retirer** un appareil (perdu, volé) : ses envois sont alors refusés ;
  - **synchronisation** : `POST /api/v1/sync`, lots de 50 opérations au plus, traitées dans l'ordre et chacune dans sa transaction ; réponses `accepted`, `duplicate` (déjà reçue, sans effet) ou `rejected` (avec le motif, conservé et affiché sur le téléphone et dans le bandeau) ; un client créé hors ligne est envoyé avant la vente qui le référence ;
  - **prix** : une vente faite hors ligne garde **le prix payé par le client** ; si ce prix diffère du catalogue au moment de l'envoi, la vente est acceptée et marquée **« Prix à vérifier »** pour le gérant, plutôt que refusée après coup. Les autres règles (remise des vendeurs, paiements, crédit, produits de la boutique) s'appliquent à l'identique ;
  - **ancienneté** : une vente de plus de `organizations.max_offline_days` jours (7 par défaut, réglable en base) ou datée dans le futur (au-delà de 5 minutes) est refusée avec son motif ;
  - **envoi automatique** : à l'ouverture, au retour du réseau et toutes les 30 secondes tant que des ventes attendent ; un bandeau indique en permanence ce qui attend ou a été refusé ;
  - **déconnexion** : la base locale est effacée ; s'il reste des ventes non envoyées, la personne est prévenue qu'elles seraient perdues et peut annuler.
- **Limites** : les entrées, pertes et inventaires de stock restent en ligne ; les fiches et listes de l'espace (hors caisse) demandent le réseau ; une session expirée doit être renouvelée pour envoyer (les ventes attendent sans risque).

## ADR-026 — Factures, devis et avoirs

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-25, Phase 12).
- **Contexte** : une boutique doit remettre des devis et des factures conformes (numéro unique et continu, identité du vendeur et du client, HT / TVA / TTC) et ne jamais pouvoir réécrire une facture déjà remise.
- **Décision** :
  - **numérotation par le serveur seul**, par boutique, type et année : `D-2026-0001` (devis, dès la création), `F-2026-0001` (facture, **à l'émission**), `A-2026-0001` (avoir). Le compteur `document_sequences` est verrouillé pendant l'attribution : ni trou ni doublon, même avec deux gérants en même temps ;
  - **facture en deux temps** : un **brouillon** sans numéro se modifie librement ; une fois **émise**, la facture reçoit son numéro, sa date et son échéance, et **ne change plus** (trigger en base, même pour un accès SQL direct) ;
  - **annulation par un avoir** du même montant, numéroté, lié à la facture ; une facture qui a déjà reçu des paiements ne s'annule pas (rembourser d'abord) ; un seul avoir par facture ;
  - **lignes en JSON validé** sur le document (`lines jsonb`, schéma partagé `documentLineSchema`) plutôt qu'en tables de lignes : les lignes sont figées avec le document et un brouillon se réécrit sans droit de suppression (ADR-013) ; lignes du catalogue (produit vérifié de la boutique) ou libres (service) ;
  - **prix TTC** comme à la caisse (ADR-024) et **même calcul partagé** (`computeDocumentTotals` sur `computeSaleTotals`), avec la TVA détaillée par taux et le total HT ;
  - **paiements partiels** en ajout seul (espèces, Mobile Money avec opérateur, carte, virement, chèque), jamais au-delà du reste à payer, idempotents (`clientOperationId`) ; l'état « à payer / payée en partie / payée / en retard » est **calculé**, jamais stocké ;
  - **devis** : brouillon → envoyé → accepté ou refusé ; modifiable seulement en brouillon ; « expiré » calculé après la date de validité ; un devis accepté donne **une** facture brouillon qui reprend ses lignes ;
  - **facture d'une vente** payée en caisse (pas à crédit) : brouillon reprenant les lignes du ticket, au nom du client de la vente ou d'un client choisi ; à l'émission, les paiements de la vente y sont recopiés, marqués « réglé en caisse » (`from_sale`) pour ne jamais être comptés deux fois en trésorerie (Phase 13) ; une vente n'a qu'une facture non annulée ;
  - **PDF généré par l'API** (`pdf-lib`, sans navigateur ni service externe), A4, police standard : identité de la boutique (raison sociale, adresse, téléphone, NINEA, RCCM, mention de bas de page), client, lignes, HT / TVA / TTC, paiements et reste à payer, mention « ACQUITTÉE » ou « ANNULÉE ». Le web le relaie avec le jeton de la personne ; il se partage par la feuille de partage du téléphone (WhatsApp, e-mail) ;
  - **réglages en base** : identité légale, délai de paiement (`invoice_due_days`, 30 jours par défaut) et validité des devis (`quote_validity_days`, 30 jours) dans `organizations`, modifiables dans Paramètres ;
  - **droits** : propriétaire et gérants font les documents (`documents.manage`) ; le lecteur les consulte (`documents.read`) ; un vendeur n'y a pas accès (le menu ne les montre pas).
- **Limites** : pas de logo sur le PDF ; pas d'envoi d'e-mail par le serveur (partage par le téléphone) ; avoir uniquement total (pas d'avoir partiel) ; pas de facture d'acompte ; documents en ligne uniquement (pas de création hors ligne).

## ADR-027 — Trésorerie et statistiques calculées, jamais stockées

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-25, Phase 13).
- **Contexte** : le commerçant doit savoir combien il a gagné et où est son argent, sans double saisie et sans écart possible entre ventes, factures et caisses.
- **Décision** :
  - **caisses** (`cash_accounts`) créées pour chaque boutique (trigger à la création, migration pour les existantes) : « Caisse » (espèces), un compte par opérateur Mobile Money (Wave, Orange Money, Free Money, autre) et « Banque ». Une seule caisse espèces par boutique au MVP ;
  - **chaque paiement va dans la caisse de son moyen** : espèces → Caisse, Mobile Money → compte de l'opérateur, carte, virement et chèque → Banque ; le crédit n'apporte pas d'argent. Rien n'est saisi deux fois ;
  - **le solde n'est jamais stocké** : il est calculé à chaque lecture à partir de ce qui enregistre déjà l'argent (paiements des ventes, remboursements des clients, paiements de factures hors ceux recopiés d'une vente) et de ce que cette phase ajoute (dépenses, transferts, écarts de clôture), plus l'**argent de départ** saisi par le gérant. Une vente annulée rend son argent le jour de l'annulation ;
  - **dépenses** avec catégorie portant son **compte SYSCOHADA** (catégories par défaut modifiables, plafond en base) ; elles ne s'effacent pas, elles s'**annulent** avec un motif (trigger) ;
  - **transferts** entre caisses (dépôt à la banque, retrait Mobile Money) : l'argent change de caisse sans entrer ni sortir de la boutique ;
  - **clôture de caisse** : le serveur calcule ce qui devrait y avoir à la fin du jour, la personne saisit ce qu'elle a compté ; l'écart est enregistré et devient un mouvement du jour, si bien que le lendemain part de ce qui était réellement là. Une journée clôturée **ne change plus** : dépense, transfert, annulation de dépense ou argent de départ à cette date ou avant sont refusés. Une clôture par caisse et par jour, toujours après la précédente ;
  - **statistiques** par période (un an au plus) dans le fuseau de la boutique : chiffre d'affaires, nombre de ventes, panier moyen, ventes par jour, par moyen de paiement, produits les plus vendus, produits en stock sans vente, dépenses ; ventes annulées exclues ; remise répartie au prorata des lignes ;
  - **marge brute honnête** : le prix d'achat est désormais **figé sur chaque ligne de vente** (`sale_lines.unit_cost`) ; la marge ne porte que sur les lignes dont le coût était connu et la page dit quelle part du chiffre d'affaires elle couvre ;
  - **comparaison entre boutiques** : `GET /stats/shops` parcourt les boutiques de la personne et ne retient que celles où son rôle permet de lire les statistiques, l'appartenance étant vérifiée pour chacune ;
  - **droits** : propriétaire et gérants gèrent l'argent (`treasury.manage`) ; le lecteur (comptable) lit statistiques et trésorerie ; un vendeur n'y a pas accès.
- **Limites** : une vente faite hors ligne et envoyée après la clôture de son jour fausse cette clôture et ressort en écart à la clôture suivante (d'où le conseil d'envoyer les ventes avant de clôturer) ; achats de marchandises non reliés au stock (à saisir comme dépense « Achat de marchandises ») ; pas de justificatif photo des dépenses (Phase 14) ; ventes d'avant cette phase sans coût d'achat, donc hors marge ; calcul à la lecture, à revoir par des agrégats si une boutique dépasse quelques centaines de milliers d'opérations.

## ADR-028 — Comptabilité : système minimal de trésorerie (SMT) SYSCOHADA

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-25, Phase 14).
- **Contexte** : les très petites entités relevant du SYSCOHADA révisé peuvent tenir un **système minimal de trésorerie** : un journal des recettes et des dépenses et un état de fin d'exercice. Le commerçant ne doit rien saisir de plus que ses ventes, paiements et dépenses ; le comptable doit pouvoir tout reprendre.
- **Décision** :
  - **comptabilité de trésorerie** : une recette est de l'argent reçu, une dépense de l'argent sorti, à la date du mouvement. Le journal est **calculé** à partir des mouvements de la trésorerie (ADR-027), jamais saisi ni stocké : il ne peut pas diverger des caisses ;
  - **comptes du plan SYSCOHADA révisé** : 70 « Ventes » pour les encaissements (ventes au comptoir, remboursements des clients, paiements de factures ; une vente annulée vient en déduction), compte de la catégorie pour une dépense, 585 « Virements de fonds » pour un transfert entre caisses, 658 / 758 pour un manquant / un excédent de caisse ; trésorerie : 571 Caisse, 55 monnaie électronique (Mobile Money), 521 Banques ;
  - **pièces** : chaque ligne porte sa pièce (n° de ticket, n° de facture) ; les dépenses reçoivent un **numéro de pièce** `DEP-AAAA-NNNN` attribué par le serveur, par boutique et par année de la dépense, sans trou (compteur verrouillé, ADR-026) ; les dépenses existantes ont été numérotées par la migration dans l'ordre de leur saisie ; une dépense annulée garde son numéro ;
  - **justificatif** : une photo par dépense (WebP, JPEG ou PNG, 512 Ko au plus, réduite sur le téléphone, signature vérifiée), remplaçable mais jamais supprimée ;
  - **exercice = année civile** (SYSCOHADA) ; l'**état de fin d'exercice** donne les recettes et les dépenses par compte, le résultat (recettes − dépenses), la trésorerie au début et à la fin par caisse (sa variation égale le résultat, les transferts étant neutres), les créances clients et les factures à encaisser à la date de fin, et le stock estimé au prix d'achat actuel ; l'exercice en cours est marqué **provisoire** ;
  - **exports CSV** pour le comptable : séparateur `;`, UTF-8 avec BOM et fins de ligne CRLF (ouverture directe dans un tableur réglé en français), dates `JJ/MM/AAAA`, montants sans séparateur de milliers ;
  - **droits** : `accounting.read` pour le propriétaire, les gérants et le lecteur (le comptable) ; un vendeur n'y a pas accès.
- **Reporté** : clôture définitive d'un exercice (verrou des dépenses et transferts de l'année), export PDF, partie double (journaux, grand livre, balance), dettes fournisseurs et achats à crédit, immobilisations.

## ADR-029 — Offres et quotas, sans prestataire de paiement

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-25, Phase 15). Pas de prestataire de paiement pour l’instant (décision du propriétaire du 2026-10-25).
- **Contexte** : le modèle économique repose sur des offres par boutique. Le propriétaire a fixé la grille le 2026-10-25 ; il n'a pas encore choisi de prestataire de paiement (Mobile Money), qui ne doit pas être intégré sans sa décision.
- **Décision** :
  - **offres en base** (`plans`), modifiables sans déploiement : **Gratuit** (0 F : 50 produits, 2 personnes, 1 téléphone de caisse), **Essentiel** (5 000 F par mois : 500, 5, 3), **Pro** (15 000 F par mois : 5 000, 20, 10) — limites de produits remplacées par l'ADR-033 (3, 10, sans limite). Ventes, factures, trésorerie et comptabilité sont dans toutes les offres ;
  - **un abonnement par boutique** (`subscriptions`) : une nouvelle boutique démarre en Gratuit ; les boutiques créées avant cette phase sont passées en **Pro** (décision du propriétaire : personne ne perd rien) ;
  - **les limites de l'offre deviennent les plafonds de la boutique** (`organizations.max_products`, `max_members`, `max_devices`), recopiés par un trigger à chaque changement d'offre. Les contrôles déjà en place à chaque création s'appliquent donc sans code nouveau ; un nouveau plafond, **`max_members`**, compte les personnes actives (et, à l'invitation, les invitations en attente), vérifié à l'invitation, à l'acceptation et à la réactivation, sous verrou de la boutique ;
  - **passer à une offre plus petite ne retire rien** : ce qui existe reste ; seules les nouvelles créations au-delà de la limite sont refusées, avec un message qui renvoie vers « Abonnement » ;
  - **changement d'offre** : l'API ne peut pas modifier un abonnement (aucun droit en base). Le propriétaire **demande** une offre (une demande en cours à la fois, annulable, auditée, jamais supprimée) ; la plateforme fait le changement, en attendant le paiement en ligne et l'administration de la plateforme (Phase 16) ;
  - **droits** : propriétaire et gérants voient l'abonnement (`subscription.read`) ; seul le propriétaire demande un changement (`subscription.manage`) ; la grille des offres est lisible par toute personne connectée.
- **Reporté** : paiement en ligne et renouvellement automatique (prestataire à choisir par le propriétaire), facturation de l'abonnement, période d'essai, offre annuelle.
- **Points d'attention** : une boutique existante qui avait plus de 10 téléphones de caisse les garde mais ne peut plus en ajouter (le plafond était de 20) ; une demande de changement n'est traitée que par la plateforme, à la main, jusqu'à la Phase 16.

## ADR-030 — Administration de la plateforme et observabilité

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-25, Phase 16).
- **Contexte** : sans paiement en ligne, les demandes de changement d'offre (ADR-029) doivent être traitées par quelqu'un ; la plateforme doit aussi voir la santé de la synchronisation et les boutiques proches de leurs limites, sans jamais lire leurs ventes, produits ou clients.
- **Décision** :
  - **administrateurs de la plateforme** dans une table à part (`platform_admins`), **ajoutés uniquement en SQL** par le propriétaire : aucun endpoint n'en crée. Un administrateur n'est membre d'aucune boutique : les routes des boutiques lui restent fermées (404) ;
  - **endpoints `/api/v1/admin/*`** protégés par une garde qui relit la table à chaque requête ; ils ne renvoient que des comptes, des offres et des agrégats (nombre de produits, de personnes, de téléphones, date de la dernière vente), jamais de contenu métier ;
  - **demandes d'offre** : l'administrateur accepte (l'offre change, la demande est close) ou refuse, avec une remarque ; il peut aussi changer l'offre d'une boutique directement (paiement reçu hors application). L'API reçoit pour cela le droit de modifier l'offre d'un abonnement, protégé par la garde ;
  - **suspension** d'une boutique avec un motif : ses membres n'y ont plus accès (la boutique disparaît de leur liste) ; rien n'est effacé ; la réactivation rend tout ;
  - **transparence** : chaque action de la plateforme sur une boutique est inscrite dans **l'historique de cette boutique** (« Nagaw (plateforme) »), visible par son propriétaire ;
  - **métriques de synchronisation** : chaque lot reçu (acceptées, doublons, refusées) et chaque refus avec son motif sont désormais **enregistrés en base** (ajout seul) ; vue par jour, motifs les plus fréquents, téléphones silencieux ;
  - **alertes calculées** à l'ouverture du tableau de bord, avec des **seuils en base** (`platform_settings`) : taux de refus hors ligne sur 7 jours (5 % par défaut), quota presque atteint (90 %), téléphone sans envoi depuis 3 jours, demandes d'offre en attente ;
  - **espace web séparé** `/admin`, lien « Administration de la plateforme » affiché aux seuls administrateurs.
- **Reporté** : envoi des alertes (e-mail, SMS, WhatsApp : prestataire à choisir), métriques HTTP par route (fournies par Vercel en attendant), gestion des administrateurs dans l'application, effacement d'une boutique.

## ADR-031 — Garde-fous de stabilisation

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-25, Phase 17).
- **Contexte** : avant le pilote, chaque règle de sécurité doit être vérifiée automatiquement, pour qu'une phase future ne puisse pas la casser sans que la CI le voie.
- **Décision** :
  - **inventaire des routes** : un test d'intégration énumère toutes les routes de l'API depuis le routeur et vérifie que chacune refuse une requête sans session (401) et, pour toute route d'une boutique, une personne qui n'en est pas membre (404) ; les routes d'administration refusent un propriétaire de boutique (403). Les seules exceptions (santé, profil, création de boutique, invitations, offres, comparaison entre boutiques, documentation hors production) sont listées dans le test : une nouvelle route sans contrôle fait échouer la CI ;
  - **aucun secret dans le navigateur** : la CI construit le web avec des **valeurs leurres** pour les secrets (`API_PROTECTION_BYPASS`, clé `service_role` et clé secrète Supabase, `DATABASE_URL`), puis `scripts/check-client-bundle.mjs` vérifie qu'aucune n'apparaît, ni aucune forme de clé privilégiée, dans le JavaScript client et les pages pré-rendues ; gitleaks ignore ces seuls leurres (`.gitleaks.toml`) ;
  - **dépendances** : `pnpm audit --prod --audit-level high` en CI ; une dépendance transitive vulnérable est corrigée par une surcharge datée (`pnpm-workspace.yaml`) ;
  - **en-têtes de sécurité du site** : `X-Frame-Options: DENY` et `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, HSTS, `Permissions-Policy` (caméra seule), `base-uri`, `form-action` et `object-src` restreints. **Pas encore de CSP sur les scripts** : Next.js insère des scripts en ligne qui demanderaient des nonces (et rendraient toutes les pages dynamiques) ;
  - **base injoignable = 503, pas 500** : une connexion à Postgres qui n'aboutit pas (délai dépassé, refus, trop de connexions) répond `503 DATABASE_UNAVAILABLE` « réessayez », que la caisse hors ligne traite comme un envoi à reporter ; le délai d'ouverture d'une connexion devient réglable (`DATABASE_CONNECT_TIMEOUT_MS`, 5 s par défaut, inchangé en production) ;
  - **budget de poids** des pages clés (caisse, accueil, produits, statistiques, factures) au premier chargement, compressé : 300 Ko de JavaScript et 450 Ko au total, vérifié en end-to-end.
- **Reporté** : CSP complète avec nonces, limitation de débit applicative (l'API sur Vercel est sans état : à faire au niveau de la plateforme ou d'un service tiers), mesure de performance sur appareil réel pendant le pilote.

## ADR-032 — Outillage du pilote : avis dans l'application et test de fumée

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-25, Phase 18).
- **Contexte** : pendant le pilote, chaque difficulté d'un commerçant doit remonter sans friction, et chaque déploiement de production être vérifié sans attendre qu'un commerçant tombe sur un problème.
- **Décision** :
  - **« Donner mon avis »** dans le menu de toute personne d'une boutique (vendeurs compris) : problème, idée ou question, avec la page d'où elle écrit (chemin seul, jamais l'adresse complète ni ses paramètres) ; elle retrouve ses messages et la réponse de l'équipe ; la plateforme les lit et y répond dans **Administration → Avis** ; un message n'est jamais modifié ni supprimé (trigger), seuls son statut et la réponse changent ; chaque réponse est inscrite dans l'historique de la boutique ;
  - **test de fumée** en lecture seule (`pnpm smoke <site> <API>`) : santé de l'API, routes fermées sans session, pas de documentation en production, pages et en-têtes de sécurité, application installable, aucun secret dans les pages ni le JavaScript téléchargé ; lancé par GitHub quand Vercel signale le déploiement réussi du site sur `main` (statut de commit « Vercel – nagaw-web »), et à la demande ;
  - **plan du pilote et protocole de test utilisateur** dans `docs/PILOT.md`, avec les décisions qui reviennent au propriétaire.
- **Reporté** : notification de l'équipe à chaque nouvel avis (prestataire d'envoi à choisir) ; pièces jointes (capture d'écran) dans un avis.

## ADR-033 — Limite de produits des offres : 3, 10, sans limite

- **Statut** : **Modifiée par ADR-054** (10, 50, sans limite). Acceptée à l'origine (décision du propriétaire, 2026-10-26).
- **Contexte** : la grille de l'ADR-029 donnait 50, 500 et 5 000 produits. Le propriétaire la resserre pour que l'offre Gratuit serve à essayer et que l'offre Pro n'ait pas de plafond.
- **Décision** :
  - **Gratuit** : 3 produits ; **Essentiel** : 10 produits ; **Pro** : **sans limite**. Les autres limites (personnes, téléphones de caisse) et les prix ne changent pas ;
  - « sans limite » est un plafond **vide** (`null`) dans `plans.max_products` et `organizations.max_products`, jamais un grand nombre présenté comme illimité ; l'API ne vérifie alors rien, l'écran affiche « Produits sans limite », l'administration ne lève pas d'alerte de quota ;
  - chaque boutique prend le plafond de son offre (migration `20261026090000_plan_product_limits.sql`) ; comme pour tout passage à une offre plus petite (ADR-029), **les produits déjà créés sont gardés**, seuls les nouveaux sont refusés au-delà du plafond.
- **Conséquence** : une boutique Gratuit qui avait plus de 3 produits (ou Essentiel plus de 10) ne peut plus en ajouter sans changer d'offre.

## ADR-034 — Grille des offres publique, affichée sur la page d'accueil

- **Statut** : **Proposée** (demande du propriétaire du 2026-10-26 : « mettre les tarifs sur le landing page »).
- **Contexte** : la page d'accueil doit montrer les tarifs. Prix et limites sont en base (ADR-029, ADR-033) et ne doivent jamais être écrits dans la page ; `GET /api/v1/plans` demandait une session.
- **Décision** :
  - `GET /api/v1/plans` devient **public** (`@Public`) : la grille ne contient que des noms, des prix et des limites, aucune donnée de boutique ; toutes les autres routes de l'abonnement restent protégées ;
  - la page d'accueil lit la grille **au moment de la requête** (section « Tarifs », sous `<Suspense>`) ; si l'API ne répond pas, elle le dit sans afficher de prix ;
  - le changement d'offre se demande toujours depuis l'application (ADR-029), sans paiement en ligne.
- **Conséquence** : un changement de prix en base apparaît sur la page d'accueil sans redéploiement. L'inventaire des routes (`routes.integration-spec.ts`) classe la route comme publique, et un test vérifie que la grille servie sans session est identique à celle servie avec.

## ADR-035 — Référencement (SEO et GEO) et guides publics

- **Statut** : **Proposée** (demande du propriétaire du 2026-10-26 : « améliorer le référencement SEO, GEO, ajouter un blog et 20 articles »).
- **Contexte** : le site public se résumait à la page d'accueil, sans `robots.txt`, plan du site, URL canonique, image de partage ni données structurées. Les commerçants cherchent des réponses à leurs problèmes (stock, caisse, crédit, TVA, SYSCOHADA) sur Google et, de plus en plus, auprès d'assistants IA.
- **Décision** :
  - **guides** sous `/blog` : articles écrits dans le dépôt (`apps/web/src/content/blog/*.ts`) dans un **sous-ensemble de Markdown** (titres, listes, tableaux, encadrés, gras, liens) analysé par `lib/blog/markdown.ts` et rendu par React, sans HTML brut ni nouvelle dépendance ; pages statiques (`generateStaticParams`), hors du proxy Supabase ;
  - **règle de contenu** (comme la page d'accueil) : toute promesse sur l'application est une fonction livrée, chaque chiffre d'exemple est présenté comme un exemple, aucun prix d'offre n'est écrit (ADR-029), aucun témoignage ni auteur inventé (« l'équipe Nagaw Business ») ; les sujets fiscaux et comptables renvoient au comptable ou à l'administration ;
  - **structure pensée pour les moteurs et les assistants (GEO)** : réponse dès le premier paragraphe, encadré « En bref », intertitres en questions, tableaux, questions fréquentes, date de mise à jour visible, maillage interne entre guides ;
  - **SEO technique** : `metadataBase` depuis `SITE_URL`, URL canoniques, Open Graph et image de partage générée (`next/og`) pour l'accueil et chaque guide, `robots.txt` (pages privées exclues, robots des assistants IA nommés et admis), `sitemap.xml`, **`llms.txt`** généré à partir des mêmes données ; une prévisualisation Vercel (`VERCEL_ENV` ≠ `production`) est fermée à l'indexation ;
  - **données structurées JSON-LD** : `Organization`, `WebSite`, `SoftwareApplication` (offres lues dans la grille en base), `FAQPage` sur l'accueil ; `Blog`, `BlogPosting`, `BreadcrumbList`, `FAQPage` sur les guides ;
  - **garde-fous** : un test unitaire refuse un lien interne cassé, un slug en double, une description hors 110–165 caractères, un titre de plus de 60 caractères ou un article trop court ; des tests de bout en bout vérifient robots, plan du site, `llms.txt`, données structurées et accessibilité (axe) des guides.
- **Reporté** : interface d'édition des articles (un article s'ajoute par un fichier et une revue de code), auteurs nommés, Google Search Console et Bing Webmaster Tools (comptes du propriétaire), traduction.
- **Conséquence** : publier un guide = ajouter un fichier dans `content/blog` et l'inscrire dans `content/blog/index.ts` ; il apparaît dans la liste, le plan du site et `llms.txt` au déploiement suivant.

## ADR-036 — Notifications, accès élargi des vendeurs, contrôle du stock à la vente

- **Statut** : **Acceptée** (validée par le propriétaire le 2026-10-26). Demande du propriétaire du 2026-10-26 : « ajouter un système de notification intelligent, donner plus d'accès raisonnable au profil vendeur, la vente doit vérifier le stock avec possibilité d'ajuster le stock » ; choix faits le même jour : avertir et ajuster, les quatre accès vendeur proposés, notifications dans l'application et sur le téléphone, résumé chaque soir des ventes, factures et dépenses).
- **Décision** :
  - **contrôle du stock à la vente** : la caisse compare le panier au stock connu du téléphone (stock du serveur moins les ventes et plus les corrections pas encore envoyées) et affiche « Stock insuffisant » sous la ligne ; le vendeur peut **corriger le stock** sur place (quantité comptée et raison), sinon le bouton devient « Vendre quand même ». La vente n'est **jamais refusée** pour le stock (ADR-020, ADR-024) : le serveur recompte et marque la vente `stockReview` (« Stock à vérifier »), et les gérants sont prévenus ;
  - **correction de stock à la caisse** : nouvelle opération de synchronisation `stock_correction`, envoyée dans l'ordre avant la vente qui suit, idempotente, enregistrée comme mouvement `adjustment` (la **différence** comptée, pas le compte : les ventes des autres téléphones restent comptées) ; un vendeur est limité par `organizations.seller_stock_correction_max` (20 par défaut, 0 = interdit), le propriétaire et les gérants non ; chaque correction est auditée et signalée aux gérants ;
  - **accès du vendeur** (`member`), en plus de vendre et servir les clients : `stock.receive` (entrées de marchandise, pas les pertes ni l'inventaire, qui restent à `stock.move`), `stock.correct` (corrections à la caisse), `documents.read` (lire factures et devis), `quotes.manage` (préparer, modifier et faire avancer un devis ; le facturer reste à `documents.manage`), et ses **propres chiffres** (`GET /sales/my-stats` : aujourd'hui, 7 jours, panier moyen, meilleurs produits). Il ne voit toujours ni la trésorerie, ni les statistiques de la boutique, ni les ventes des autres ;
  - **notifications** : lignes en base adressées à une personne, créées **dans la transaction** de l'événement qu'elles racontent ; sujets `stock`, `controls`, `credit`, `activity`, `summary`, chacun réservé aux rôles qui ont le droit de lire ce qu'il raconte, avec un choix par défaut par rôle (le propriétaire reçoit tout, le gérant les contrôles, le stock et les crédits, le vendeur le stock) que chacun peut changer ;
  - **« intelligentes »** sans IA (ADR-007) : on prévient **une fois, quand une ligne est franchie** (stock passé sous le seuil, épuisé ; client qui atteint 80 % de son plafond), on **regroupe** ce qui se répète (une seule notification non lue « 12 ventes aujourd'hui : 145 000 F » mise à jour vente après vente ; corrections, entrées et refus du jour), on **anticipe** (produits qui tiendront moins de 3 jours au rythme des 14 derniers), on **ne répète pas** (un produit ou un client déjà annoncé n'est pas redit avant le délai), on **se tait** les jours sans activité, et on ne prévient pas la personne de ce qu'elle vient de faire ;
  - **résumé du soir** : ventes du jour comparées au même jour de la semaine précédente, ventes annulées, crédit accordé, meilleurs produits, factures émises, dépenses, produits à racheter ; préparé à `daily_summary_hour` (20 h, heure de la boutique) avec la prévision de rupture et les crédits en retard (`credit_overdue_days`, 30 jours sans remboursement) ;
  - **planification** (ADR-006) : `GET /api/v1/cron/daily`, appelé par **Vercel Cron une fois par jour à 20 h UTC** (`apps/api/vercel.json`, compatible avec toutes les offres Vercel) et protégé par `CRON_SECRET`, plus un **rattrapage à l'ouverture** de l'application (cloche ou liste). Le jour d'une boutique est **réservé dans la même transaction** que ses notifications (`daily_run_on`) : jamais préparé deux fois, repris à la tentative suivante en cas d'échec ;
  - **sur le téléphone** : **Web Push** standard (clés VAPID générées par nous, bibliothèque `web-push`, aucun prestataire payant), activé par chaque personne sur chaque téléphone ; une notification à envoyer est marquée `pending` puis réservée (`SKIP LOCKED`) et envoyée après la transaction, dans un délai borné (5 s) ; un message du même groupe remplace le précédent sur le téléphone ; un navigateur qui répond 404/410 ou échoue 5 fois est coupé. Sans clés, rien n'est marqué à envoyer et l'écran le dit ;
  - **seuils en base** (`organizations`), modifiables par le propriétaire et les gérants dans Paramètres, audités.
- **Limites** : un message push réservé puis interrompu (fonction arrêtée pendant l'envoi) n'est pas renvoyé ; sur iPhone, le push exige l'application ajoutée à l'écran d'accueil ; les notifications ne sont pas encore purgées (pas de droit `DELETE`, ADR-013) ; prévision au rythme moyen, sans saisonnalité.
- **Reporté** : e-mail, SMS et WhatsApp (prestataire à choisir, ADR-015) ; fréquence de planification plus fine (offre Vercel Pro) ; retours partiels.

## ADR-037 — La caisse s'ouvre dans toutes les circonstances

- **Statut** : **Acceptée** (demande du propriétaire du 2026-10-27 : « plus de blocage sur l'ouverture de la caisse, elle doit s'ouvrir dans toutes les circonstances »). Modifie ADR-029 pour les appareils.
- **Contexte** : une boutique arrivée au nombre d'appareils de son offre (doublons créés par la caisse, navigateurs abandonnés) ne pouvait plus enregistrer de nouveau téléphone : la caisse restait fermée.
- **Décision** :
  - le nombre d'appareils de l'offre **n'est plus un refus** : un nouveau téléphone est toujours enregistré ; le dépassement est inscrit dans l'historique (`device.registered` avec `overLimit`) et reste visible (page Abonnement, alertes de quota de l'administration). Les limites de produits et de personnes ne changent pas ;
  - la caisse s'ouvre **toujours avec la copie du téléphone** quand elle existe, quelle que soit la réponse du serveur ; les ventes attendent sur le téléphone et le bandeau dit pourquoi si elles ne peuvent pas partir ;
  - sans copie (premier passage), elle **réessaie seule** toutes les 15 secondes et au retour du réseau.
- **Limites** : sans aucune copie et sans serveur joignable, il n'y a rien à vendre (ni produits, ni appareil) : la caisse attend et réessaie ; une personne déconnectée doit se reconnecter avant le premier chargement.

## ADR-038 — Unités de vente et prix négocié

- **Statut** : **Acceptée** (demande du propriétaire du 2026-10-28 : « les articles veulent avoir plusieurs unités logiques, stockés en mètre ou en kilogramme puis vendus en mètre ou en kilogramme ; le prix de vente enregistré au départ peut être différent du prix réellement vendu à cause de la négociation » ; choix du même jour : pas de limite de négociation par défaut, elle dépend du vendeur ; pas de prix plancher ; vente sous le prix d'achat interdite aux vendeurs par défaut ; vente « pour un montant » incluse. Complément du même jour : « unités configurables et règles de négociation configurables ; à la vente on peut choisir des sous-multiples, multiples ou autres unités logiques » ; choix : conversions automatiques et modèles de la boutique, prix calculé modifiable, règles par vendeur, écrans compris). Modifie ADR-024 (limite de remise).
- **Décision** :
  - **une unité de stock par produit** (l'actuelle `products.unit`) : stock, inventaire et prix d'achat sont comptés dans cette unité ; le journal des mouvements ne change pas ;
  - **trois sortes d'unités à la vente**, au choix du vendeur quand le produit en a plusieurs :
    - **conversions automatiques** (kg → g, g → kg, L → cl et ml, ml → L, m → cm), proposées sans rien régler, au prix de l'unité de stock ; la liste est dans le code partagé (`UNIT_CONVERSIONS`), jamais en base ;
    - **unités de vente du produit** (`product_units`) : multiples (« sac de 50 kg », « carton de 24 ») ou sous-multiples (« demi-kilo », facteur 0,5), un nom, un **facteur** en unités de stock, un code-barres facultatif (unique dans la boutique, produits et unités confondus), l'autorisation des fractions ; au plus `organizations.max_product_units` par produit (10, réglable en base) ;
    - **modèles de la boutique** (`unit_templates`) : nom, unité de stock concernée et facteur, recopiés en un geste dans un produit ; changer ou retirer un modèle ne change aucun produit ; au plus `organizations.max_unit_templates` (50) ;
  - **prix d'une unité** : **calculé** par défaut (prix de l'unité de stock × stock pris, donc juste même pour 250 g), ou **fixé** pour l'unité (prix de gros d'un sac). La ligne de vente dit lequel (`price_basis` : `unit` ou `stock`) ;
  - **le facteur ne change jamais** (trigger en base) : une vente faite hors ligne avec « sac = 50 kg » est convertie avec le même nombre à son arrivée ; pour un autre conditionnement, on retire l'unité et on en crée une autre. L'unité de stock d'un produit ne change plus tant qu'il a des unités de vente ;
  - **la ligne de vente garde tout** : unité vendue, nom et facteur figés, quantité vendue, **quantité sortie du stock** (`base_quantity`, colonne calculée par la base), base du prix, prix du catalogue et **coût par unité de stock** (× `base_quantity` pour la marge) ;
  - **prix négocié** : le vendeur saisit le **montant convenu de la ligne** (`agreedTotal`), jamais un prix unitaire (28 000 F pour un sac, sans fraction de franc impossible). La ligne garde le montant du catalogue (`list_total`) et le montant payé (`line_total`) ; la remise globale reste possible et se répartit sur les montants convenus ; la taxe est extraite de ce qui est payé. La **vente « pour un montant »** (« 500 F de sucre ») est un montant convenu dont la caisse calcule la quantité ;
  - un prix négocié est un **choix**, pas une anomalie : il ne déclenche pas « Prix à vérifier » (ADR-025), réservé au catalogue changé pendant le hors-ligne ;
  - **règles de négociation réglables** : une **limite de réduction par personne** (`organization_memberships.max_discount_basis_points`, page Équipe), **vide par défaut = sans limite** ; négociations et remise sont additionnées et rapportées au montant du catalogue. Elle remplace `organizations.seller_max_discount_basis_points`, qui n'est plus lue (gardée pour le déploiement en deux temps, supprimée par une migration ultérieure). Aucun prix plancher. **Vente sous le prix d'achat** : refusée à un vendeur sauf si la boutique l'autorise (`seller_can_sell_below_cost`, page Paramètres) ; permise au propriétaire et aux gérants, et les autres gérants sont prévenus (« Vente à vérifier ») ;
  - **la caisse applique les mêmes règles avant la vente** (limite de la personne et réglage gardés avec la copie hors ligne) : le vendeur est arrêté au comptoir avec le motif, pas refusé après coup ; le serveur revérifie ;
  - **facture d'une vente** : prix du catalogue, négociations ajoutées à la remise ; une unité à prix fixe devient « Produit (sac de 50 kg) » comptée en sacs (ou en pièces) ; une unité au prix calculé est reprise dans l'unité de stock (0,25 kg à 650 F).
- **Découpage** : étape 1 (base, contrats, API, tests) et étape 2 (conversions, prix calculé, modèles, fiche produit, caisse, réglages des règles) livrées ; étape 3 à valider : entrées et inventaire par conditionnement, factures et devis multi-unités, statistiques des négociations.
- **Limites** : la facture d'une vente dont un prix a été **augmenté**, ou d'« 1,5 sac », est refusée avec un message (faire une facture à part) ; la taxe d'une facture tirée d'une vente négociée peut différer d'un franc de celle du ticket ; les entrées de stock et l'inventaire restent saisis dans l'unité de stock.

## ADR-039 — Un seul administrateur de la plateforme

- **Statut** : **Acceptée** (demande du propriétaire du 2026-10-29 : « super admin unique », avec le choix de l'imposer en base). Modifie ADR-030.
- **Décision** :
  - `app.platform_admins` contient **au plus une ligne**, imposé par la base (index unique `platform_admins_single`), même en SQL ;
  - désigner un autre administrateur, c'est **retirer l'actuel puis ajouter le nouveau**, dans l'éditeur SQL (procédure dans `docs/OPERATIONS.md`) ; aucun endpoint ni écran ne le permet, comme avant ;
  - les droits de l'administrateur ne changent pas (ADR-030) : comptes, offres, agrégats, suspension, jamais de contenu métier ;
  - le mot de passe du compte est géré par Supabase Auth ; il n'est ni dans le dépôt ni dans une migration, et la migration ne nomme aucun compte.
- **Conséquence** : si le compte administrateur est perdu, l'accès se rétablit en SQL (retrait puis ajout) ; aucun second administrateur de secours n'est possible.

## ADR-040 — Le super administrateur prend la main sur les comptes

- **Statut** : **Acceptée** (demande du propriétaire du 2026-10-29 : « le super admin peut prendre le contrôle de tous les comptes » ; choix du même jour : entrer dans une boutique, se connecter à la place d'un utilisateur et gérer les comptes ; tous les droits du propriétaire ; inscrit dans l'historique de la boutique, sans limite de durée). Modifie ADR-030 : l'administrateur n'est plus tenu à l'écart du contenu métier.
- **Décision** :
  - **entrer dans une boutique** : depuis sa fiche dans `/admin`, avec un **motif obligatoire**. Un accès (`platform_shop_accesses`) reste ouvert jusqu'à ce que l'administrateur le ferme ; une boutique suspendue ne s'ouvre pas. Pendant l'accès, `TenantGuard` lui donne **les droits du propriétaire**, sous **sa propre identité** : il n'est pas membre (l'équipe, les quotas et les notifications ne le comptent pas), et cesser d'être administrateur ferme ses accès ;
  - **traçabilité** : l'entrée (avec le motif) et la sortie sont inscrites dans l'historique de la boutique ; chaque action faite dedans y apparaît au nom de « Nagaw (plateforme) ». Un trigger sur `audit_logs` réécrit en `platform_admin` toute entrée d'un administrateur qui n'est pas membre de la boutique, quel que soit le service qui l'écrit ;
  - dans l'espace de la boutique, un **bandeau** rappelle en permanence qu'il agit au nom de la plateforme, avec « Quitter la boutique ».
- **Découpage** : étape 1 (entrer dans une boutique) livrée ; étape 2 (gérer les comptes : bloquer et débloquer un utilisateur, lui envoyer un lien de mot de passe, changer le propriétaire d'une boutique, retirer un membre) et étape 3 (se connecter à la place d'un utilisateur, l'auteur réel restant inscrit dans l'historique) à faire.
- **Risques acceptés par le propriétaire** : l'administrateur peut lire les ventes, clients et chiffres de toute boutique et y agir ; le propriétaire de la boutique ne l'apprend que par l'historique ; l'accès n'expire pas seul.

## ADR-041 — Tableau de bord, finances et statistiques de la plateforme

- **Statut** : **Acceptée** (demande du propriétaire du 2026-10-29 : « améliorer la présentation de l'administration, ajouter des graphiques statistiques, les finances »).
- **Décision** :
  - **finances = revenu attendu, jamais argent encaissé** : aucun paiement n'est enregistré dans l'application (ADR-029), donc la page Finances montre ce que les offres des boutiques actives doivent rapporter chaque mois (somme des `plans.monthly_price`), sur un an à ce rythme, le revenu moyen par boutique payante, la part de chaque offre et ce qu'ajouteraient les demandes en attente ; un bandeau le dit sur la page ;
  - **historique sur 12 mois reconstitué** à partir de l'historique des boutiques (`subscription.plan_changed`, `organization.suspended`, `organization.reactivated`) : l'offre et la suspension de chaque boutique à la fin de chaque mois UTC ; avant le premier changement, l'offre de départ du changement ; sans changement, l'état actuel. **Aux prix d'aujourd'hui** (les prix ne sont pas historisés). Un changement fait directement en SQL, hors historique, n'y apparaît pas ;
  - **activité** : montant et nombre de ventes de toutes les boutiques par jour sur 30 jours (ventes annulées exclues), boutiques qui ont vendu sur 7 et 30 jours, boutiques et comptes créés par mois, les cinq boutiques qui ont le plus vendu. Les montants ne s'additionnent que dans une devise : celle du plus grand nombre de boutiques ; les autres sont signalées, pas converties. Si les offres ont plusieurs devises, la page Finances le dit (409 `PLANS_MIXED_CURRENCIES`) au lieu d'additionner ;
  - **graphiques faits maison** (CSS, sans bibliothèque), comme ceux des statistiques des boutiques : une seule échelle, une légende dès deux séries, survol pour le détail et **tableau des chiffres** sous chaque graphique ; couleurs de séries `--chart-1` à `--chart-3`, dans un ordre fixe, vérifiées (luminosité, saturation, daltonisme, contraste 3:1) en clair et en sombre ;
  - **présentation** : barre latérale sombre avec la page en cours marquée (comme l'espace des boutiques), tuiles de chiffres clés en couleur, alertes en tête.
- **Limites** : pas de prix historisés ; pas de suivi des paiements ; jours et mois en UTC.

## ADR-042 — Caisse en ligne uniquement, pour l'instant (suspend en partie ADR-020)

- **Statut** : **Remplacée par ADR-053** (2026-11-01). Acceptée à l'origine (demande du propriétaire du 2026-10-29 : un client connecté à internet ne pouvait pas enregistrer ses ventes, la caisse le croyait hors ligne ; « pour l'instant désactiver le mode caisse offline, toutes les ventes sont comptabilisées sur internet »).
- **Constat** :
  - la caisse gardait chaque vente sur le téléphone puis l'envoyait. Toute réponse d'erreur du serveur autre que 401, 403 ou 404 (400, 409, 500, délai dépassé) était traitée comme une absence de réseau : la vente restait « en attente d'envoi » sans explication, et une opération refusée en bloc bloquait les suivantes ;
  - un échec de l'enregistrement du téléphone comme appareil affichait l'écran « ouvrez la caisse une première fois avec internet ».
- **Décision** :
  - la caisse **envoie chaque vente au serveur** (`POST /caisse/vente`, qui relaie `POST /api/v1/sales`) et attend sa réponse. La vente n'est présentée comme faite qu'une fois enregistrée ; sinon le vendeur lit la vraie raison : pas de réseau, ou le refus du serveur avec son message ;
  - un envoi répété de la **même** vente (réseau coupé pendant l'envoi) garde son identifiant d'opération : le serveur ne l'enregistre qu'une fois ;
  - le nouveau client du comptoir est créé sur le serveur (`POST /caisse/client`), puis choisi ; la correction de stock part au serveur à l'instant, par l'appareil du téléphone ;
  - la caisse s'ouvre avec des **données fraîches** seulement ; sans réseau, elle le dit et réessaie toute seule ;
  - l'enregistrement de l'appareil ne bloque plus la vente : il ne sert qu'aux corrections de stock ;
  - les opérations qu'une version précédente a gardées sur un téléphone partent toujours à l'ouverture de la caisse : rien n'est perdu.
- **Conséquences** : sans internet, on ne vend pas avec l'application. La base locale, la file d'opérations et `POST /api/v1/sync` restent en place pour revenir au mode hors ligne quand ses erreurs seront traitées une par une. Les textes de l'application qui promettaient la vente sans internet sont corrigés ; ceux du site public (accueil, référencement, image de partage) attendent la décision du propriétaire.

## ADR-043 — Une migration appliquée n'est plus jamais modifiée, même avant sa fusion

- **Statut** : **Acceptée** (incident du 2026-10-29 : « la validation de vente ne passe pas : le serveur a refusé : Une erreur interne est survenue »).
- **Constat** : la migration `20261028090000_product_units` (ADR-038) a été appliquée à la production dans sa première version, puis complétée dans le même fichier (étape 2) avant la fusion. Supabase la tenait pour appliquée : la production n'avait ni `sale_lines.price_basis`, ni `unit_templates`, ni `organizations.max_unit_templates`. `product_units.sale_price` y restait obligatoire, et `sale_lines_unit_check` était l'ancienne règle. Toutes les ventes, en ligne comme envoyées par les téléphones, échouaient sur `price_basis` depuis le déploiement du 2026-10-28. La caisse hors ligne présentait cette erreur comme une absence de réseau (ADR-042).
- **Décision** :
  - dès qu'un fichier de migration est appliqué à une base partagée (production, préproduction), il est figé, fusionné ou non : toute correction passe par une nouvelle migration ;
  - `20261029200000_product_units_catch_up` ajoute ce qui manque. Chaque instruction est protégée (`if not exists`, `drop … if exists`, bloc conditionnel) : elle ne change rien sur une base déjà conforme (tests, nouvelles bases) et amène la production à l'état final. Elle a été vérifiée sur une base construite comme la production ;
  - la colonne inutilisée `organizations.seller_max_discount_basis_points` a déjà été supprimée en production par la première version : la future migration qui la retire doit utiliser `drop column if exists`.
- **Conséquences** : après une migration, comparer le schéma de la production avec celui que construisent les migrations (colonnes, contraintes, index, déclencheurs, politiques, droits).

## ADR-044 — Refonte mobile, listes par pages, identité de la boutique sur ses documents

- **Statut** : **Acceptée** (demandes du propriétaire du 2026-10-30).
- **Décision** :
  - **application mobile** : on reste une PWA installée (ADR-020), rendue la plus proche possible d'une application native : barre système dans la couleur de l'en-tête, « Retour » dans l'en-tête des sous-pages, panneaux qui montent du bas et se ferment en les tirant, icône d'onglet allumée dès le toucher, retour visuel au toucher, fondu entre les pages (opacité seule : une transformation emporterait le bouton « Vendre »), raccourcis sur l'icône de l'application. Une publication sur Play Store ou App Store (TWA, Capacitor) serait une autre décision, à prendre par le propriétaire ;
  - **« Vendre » flottant** sur Accueil et Ventes, et plus de bouton dans l'en-tête de Ventes : une seule action principale par écran ;
  - **filtres du stock** dans un panneau ouvert par « Filtrer », à côté de la recherche ; le filtre choisi reste visible sur la page et se retire d'un toucher. **Exception à DESIGN.md** : le bouton de recherche est une loupe seule, le mot « Chercher » étant affiché dans le champ, faute de place sur 360 px ;
  - **chiffres dans leur tuile** : `Intl` joint montant et devise par des espaces insécables, donc rien ne pouvait passer à la ligne. `Figure` autorise la coupure avant la devise, jamais dans les chiffres, et réduit le texte selon sa longueur et la largeur de la tuile (unités de conteneur, sans JavaScript), jusqu'à 16 px. Le reste du texte suit `overflow-wrap: anywhere`, sauf dans les tableaux, qui défilent dans leur zone ;
  - **pagination** : `limit` et `offset`, facultatifs, sur ventes, produits, clients, factures, devis, dépenses et boutiques (administration). Sans eux, une liste répond comme avant : la caisse et les éditeurs ont besoin de la liste entière. Le tri finit sur l'identifiant pour qu'aucune ligne ne revienne d'une page à l'autre. Le web demande une ligne de plus pour savoir s'il existe une page suivante, sans compter. Les totaux affichés (« Reste à encaisser », « Total à récupérer », total des dépenses) restent calculés sur toute la liste, par une seconde requête ;
  - **« Toutes » les ventes** : `GET /sales?all=true`, limité par rôle comme le reste : un vendeur n'y voit que ses ventes. Pas de résumé dans cette vue : les totaux restent ceux d'un jour ;
  - **logo** : table `organization_logos` en base, sur le modèle des photos produits. PNG ou JPEG seulement, les deux formats qu'un PDF sait intégrer : le navigateur redimensionne à 512 px, et l'API essaie l'image dans un PDF avant de l'accepter. Modifiable avec `organization.update` ;
  - **couleur des documents** : `organizations.document_color`, en `#rrggbb`, appliquée aux PDF de factures et devis et au ticket de vente. `documentPalette` en déduit les teintes : le texte reste à 4,5:1, même sur une couleur très claire ;
  - **création de boutique** : nom complet et téléphone obligatoires dans le formulaire, facultatifs dans l'API pour ses clients existants. Le nom va sur le profil (`display_name`), le téléphone sur la boutique (`organizations.phone`), donc sur ses documents.
  - **logo devant le nom** : barre latérale, en-tête mobile et caisse affichent le logo, ou l'icône par défaut sans logo ou s'il ne se charge pas (caisse sans réseau) ;
- **Conséquences** :
  - appliquer `20261030090000_organization_logos` **avant** de déployer l'API : toute lecture d'une organisation renvoie `logo_sha256` et `document_color` (ADR-043) ;
  - les pages à totaux font une requête de plus ;
  - la pagination par `offset` peut décaler une ligne si une vente arrive entre deux pages, ce qui est acceptable pour consulter une liste.

## ADR-045 — Les services dans le catalogue

- **Statut** : **Acceptée** (demande du propriétaire du 2026-10-30 : « l'application gère des produits mais aussi des services pour les entreprises de services »).
- **Constat** : un service existait déjà de fait, sous la forme d'un produit dont le stock n'est pas suivi. La vente, la facturation, les statistiques et la comptabilité fonctionnaient, mais l'écran parlait de stock, de pièces et de code-barres.
- **Décision** :
  - `products.kind` vaut `product` ou `service`, dans la même table : une vente, une facture ou une statistique n'a pas à savoir ce qu'elle vend, et une boutique peut vendre les deux. Une table à part aurait dupliqué chaque ligne de vente et de document ;
  - un service n'a jamais de stock : formulaire, API et contrainte `products_service_without_stock` ;
  - un service n'a pas d'unités de vente (ADR-038) : elles convertissent des quantités de stock. L'API les refuse, et un produit qui en a ne devient un service qu'après les avoir retirées ;
  - quatre unités s'ajoutent : prestation, forfait, heure, jour (l'heure et le jour acceptent les décimales) ;
  - le formulaire demande d'abord « Un produit » ou « Un service », et n'affiche que ce qui s'y rapporte ;
  - le menu devient « Produits et services » (« Produits » sur la barre du bas), avec un filtre « Type » ;
  - les produits existants restent des produits : rien ne dit qu'un produit sans stock suivi est un service, le propriétaire change sa nature dans sa fiche ;
  - les limites de l'offre comptent produits et services ensemble (`max_products`).
- **Conséquences** :
  - la séparation entre marchandises (701) et services (706) fait l'objet d'ADR-046 ;
  - `20261030100000_product_kind` à appliquer avant de déployer l'API.

## ADR-046 — Comptes 701 et 706 : marchandises et services (modifie ADR-028)

- **Statut** : **Acceptée** (choix du propriétaire du 2026-10-30, à la suite d'ADR-045).
- **Contexte** : le système minimal de trésorerie enregistre l'argent reçu, pas ce qui est vendu. Un encaissement doit donc être rattaché à ce qui l'a provoqué pour être réparti.
- **Décision** :
  - les encaissements vont en **701 « Ventes de marchandises »** et **706 « Services vendus »**, en proportion de ce qui a été vendu ; le compte 70 ne garde que ce que rien ne permet de rattacher ;
  - **vente et annulation** : d'après les lignes de la vente ;
  - **paiement de facture** : d'après les lignes de la facture ; une **ligne libre compte comme un service**, puisque l'éditeur la propose pour cela (« ligne libre (service…) ») ;
  - **remboursement d'un crédit** : un remboursement n'est pas lié à une vente précise ; il suit la répartition de toutes les ventes à crédit non annulées du client. C'est exact quand le client n'a acheté qu'une seule nature, approché sinon ;
  - un paiement partiel se répartit de la même façon, et les parts redonnent le montant au franc près ;
  - une ligne du journal peut donc devenir deux lignes (même pièce, deux comptes) ; l'état de fin d'exercice est calculé à partir de ces mêmes lignes, pour qu'ils concordent toujours ;
  - la nature lue est celle d'aujourd'hui, pas celle du jour de la vente : passer en service un produit créé avant ADR-045 corrige aussi ses ventes passées.
- **Conséquences** :
  - les exercices passés se réaffichent en 701 et 706 : leur total ne change pas ;
  - corriger la nature d'un produit modifie la répartition d'un exercice déjà clôturé, jamais son total ;
  - à faire relire par le comptable du pilote : la règle des lignes libres et celle des remboursements.

## ADR-047 — La boutique dit ce qu'elle vend, ses écrans s'adaptent

- **Statut** : **Acceptée** (demande du propriétaire du 2026-10-30).
- **Décision** :
  - `organizations.offer` vaut `products`, `services` ou `both`. Il est demandé à la création d'une boutique, avec « Des produits » présélectionné (choix du propriétaire), et se change dans Paramètres. Les boutiques existantes valent `both` : rien ne disparaît de leurs écrans sans qu'elles l'aient choisi. Le défaut passe par une migration à part (ADR-043) ;
  - `services` : menu et titres « Services », sans Fournisseurs, Unités, filtre de stock, carte Stock ni « Ne se vendent pas » ;
  - `products` : menu et titres « Produits », sans choix de nature ni filtre de type ;
  - c'est un **réglage d'affichage, pas une règle** : l'API ne refuse aucune nature selon ce choix, et une boutique qui change d'avis retrouve tout ce qu'elle avait saisi. Ce qui existe déjà reste visible dans la liste ;
  - la nature d'un article (ADR-045) reste la vérité : la comptabilité (ADR-046) ne dépend pas de ce réglage.
- **Conséquences** : appliquer `20261030110000_shop_offer` et `20261030120000_shop_offer_default` avant de déployer l'API.

## ADR-048 — Factures et devis ont leur entrée de menu

- **Statut** : **Acceptée** (demande du propriétaire du 2026-10-30).
- **Décision** :
  - « Factures / Devis » quitte les onglets de Ventes et devient une entrée du menu, après « Produits et services », dans « Plus » sur téléphone (trois entrées au plus dans la barre du bas, DESIGN.md) ;
  - quatre onglets : **Résumé** (`/espace/factures`), **Factures** (`/liste`), **Devis** (`/devis`), **Nouveau** (`/nouveau`) ; `?type=devis` redirige vers la nouvelle adresse ;
  - les chiffres viennent de `GET /documents/stats`, calculés par la base sur tous les documents : les listes sont paginées et plafonnées, elles ne peuvent pas les fournir ;
  - ce sont les totaux de la boutique : ils demandent `stats.read`. Un vendeur (ADR-036) n'a pas le Résumé ni « Reste à encaisser » : il arrive sur la liste et prépare ses devis ;
  - les factures annulées, les avoirs et les brouillons ne comptent pas dans le facturé ; un devis envoyé dont la date est passée compte comme expiré, pas en attente.

## ADR-049 — Visionneuse de PDF dans l'application

- **Statut** : **Acceptée** (demande du propriétaire du 2026-10-30).
- **Décision** : factures et devis se lisent dans une page d'aperçu (`…/apercu`) qui dessine le PDF avec **pdf.js** (`pdfjs-dist`), avec Réduire, Agrandir et Télécharger. Un cadre (`iframe`) ou le lecteur du navigateur ne conviennent pas : les navigateurs Android n'affichent pas un PDF intégré à une page. La version _legacy_ de pdf.js sert les anciens navigateurs des téléphones d'entrée de gamme. Le module est chargé à la demande, sur cette page seulement.
- **Sécurité** : le fichier vient toujours de la route web `…/pdf`, qui transmet le jeton de l'utilisateur à l'API ; rien n'est public. L'aperçu d'un document d'une autre boutique répond « Introuvable ».
- **Conséquences** : une dépendance de plus, à maintenir à jour. Si le dessin échoue, la page le dit et propose le téléchargement.

## ADR-052 — Cachet et signature sur les factures

- **Statut** : **Acceptée** (demande du propriétaire du 2026-10-30).
- **Décision** :
  - le cachet et la signature se déposent dans Paramètres, dans « Factures et devis », sur le modèle du logo : PNG ou JPEG, 512 Ko au plus, essayés dans un PDF avant d'être acceptés ;
  - ils sont imprimés en bas à droite des **factures et des avoirs**, jamais sur un brouillon, qui n'a pas de valeur ; pas sur les devis, la demande portant sur les factures ;
  - les images d'origine ne se lisent qu'avec `organization.update` : un vendeur voit une facture imprimée, mais ne peut pas récupérer le fichier pour signer autre chose ;
  - leur image est lue au moment de produire le PDF : la changer change aussi le PDF des factures déjà émises.
- **Conséquences** :
  - appliquer `20261030130000_shop_marks` **avant** de déployer l'API ;
  - le document imprimé reste copiable : le cachet est une image, pas une signature électronique ayant valeur de preuve. Le propriétaire le signe sous sa responsabilité.

## ADR-051 — Changer de boutique depuis son nom

- **Statut** : **Acceptée** (demande du propriétaire du 2026-10-30). Remplace le choix du 2026-10-26, qui gardait ce changement dans Paramètres.
- **Décision** : avec plusieurs boutiques, le nom de la boutique, dans la barre latérale et l'en-tête mobile, ouvre un panneau : la liste des boutiques du compte avec le rôle dans chacune, et « Créer une boutique ». Un toucher ouvre la boutique. Le choix reste dans Paramètres. Il vaut pour tout compte de plusieurs boutiques, propriétaire ou non : un gérant ou un vendeur en a autant besoin. La vérification reste côté serveur : `selectOrganization` ne retient qu'une boutique listée par l'API pour ce compte, et le cookie n'est qu'une préférence, jamais une autorisation.
- **Limite** : seule la boutique ouverte montre son logo, celui des autres n'étant pas accessible depuis la boutique active.

## ADR-050 — Un seul « Retour », géré par l'application

- **Statut** : **Acceptée** (demande du propriétaire du 2026-10-30).
- **Décision** :
  - `BackLink` est le seul « Retour » : dans la barre du haut sur téléphone, au-dessus du contenu sur ordinateur et dans l'administration. Les liens posés page par page (« Toutes les factures », « Toutes les caisses »…) disparaissent ;
  - il revient à la page vue juste avant, avec ses filtres et sa position ; sans page précédente (lien direct, rechargement), il va à la page du dessus (`parentPath`) ;
  - il ne revient jamais sur un formulaire : après l'envoi, il va à la page du dessus ;
  - les pages du menu n'ont pas de « Retour » : elles s'atteignent depuis le menu, comme les onglets d'une application. La caisse garde son lien « Accueil ».

## ADR-053 — L'appareil est la référence : hors ligne d'abord, le serveur vérifie (remplace ADR-042, modifie ADR-020, ADR-024 et ADR-025)

- **Statut** : **Acceptée, vente sans internet suspendue par ADR-057** (2026-11-02). Décision du propriétaire du 2026-11-01 : « réactiver le hors-ligne en trouvant une meilleure alternative pour gérer la synchronisation : meilleure vérification, synchro des données en local, tout est sauvegardé en local ; l'appareil est le point de référence, pas le compte »).
- **Constat** : ADR-042 avait coupé le hors-ligne pour de bonnes raisons, mais les causes étaient précises :
  - toute réponse autre que 401, 403 ou 404 passait pour une absence de réseau : une opération que le serveur ne prendrait jamais bloquait la file, en silence ;
  - une erreur interne sur une opération faisait échouer tout le lot ;
  - une vente refusée perdait son contenu : seul son motif restait sur le téléphone ;
  - l'appareil appartenait à un compte : les ventes d'une personne restaient bloquées sur un téléphone partagé, et la déconnexion effaçait tout ;
  - une session expirée redirigeait vers la page de connexion, dont le HTML était lu comme une réponse ;
  - un réseau lent pouvait retenir la file sans limite.
- **Décision** :
  - **ce que dit l'appareil et ce que décide le serveur** : l'appareil fait foi sur ce qui s'est passé au comptoir (une vente faite reste faite, le téléphone n'en perd jamais la trace) ; le serveur reste seul juge des droits, de l'appartenance à la boutique et des numéros légaux de facture. Les règles non négociables de `CLAUDE.md` ne changent pas ;
  - **la caisse ouvre sur la copie du téléphone**, tout de suite, puis se rafraîchit en arrière-plan, avec un délai limité. Sans copie, il faut une première ouverture avec internet ;
  - **toute vente s'écrit d'abord sur le téléphone** (vente, client, correction de stock), puis part en arrière-plan. Le vendeur attend le serveur 3 secondes au plus. Un téléphone que le serveur n'a pas encore enregistré vend quand même, avec un préfixe de trois lettres tiré au hasard ;
  - **l'appareil appartient à la boutique** : nouvelle table `device_users`, personnes vues sur cet appareil. Tout membre ayant le droit de vendre livre ce que garde le téléphone, et un même téléphone reste un seul appareil quelle que soit la personne ;
  - **la vente reste à celui qui l'a faite** : l'opération porte `recordedBy`, retenu seulement si cette personne a été vue sur cet appareil ; sinon la vente revient à la personne qui livre. `recordedBy` ne donne **aucun droit** : les règles (limite de réduction, vente sous le prix d'achat, ancienneté) restent celles de la personne connectée. Une vente livrée par un gérant vaut donc validation par ce gérant ;
  - **se déconnecter n'efface plus rien** : la caisse se ferme sur ce téléphone jusqu'à la prochaine connexion, et ce qui attend part avec le prochain membre de la boutique connecté. Une session simplement expirée laisse la caisse ouverte, et le bandeau propose de se reconnecter. Seul **« Effacer ce téléphone »** (Paramètres) vide l'appareil, et il est refusé tant qu'une opération attend ;
  - **quatre issues, jamais confondues** : `accepted` et `duplicate` ; `rejected`, les règles refusent ; `deferred`, le serveur n'a pas pu traiter, l'opération reste en file. Une erreur 5xx sur une opération ne touche plus les autres du lot, et une vente ne dépasse jamais le client qu'elle attend. Une panne de ce type n'est plus comptée comme un refus ;
  - **la file ne se bloque plus** : un lot non accepté repart une opération à la fois ; celle qui pose problème est mise de côté avec son motif (4xx) ou attend de plus en plus longtemps, une heure au plus (5xx), et les autres passent. Chaque envoi a un délai ;
  - **rien n'est perdu sur un refus** : l'opération refusée garde son contenu et peut être **renvoyée**, par exemple par un gérant ;
  - **ancienneté** : au-delà de `max_offline_days`, un vendeur reste refusé, mais un gérant peut livrer ;
  - **preuve de réception** : `POST /sync/check`. À l'ouverture et au retour du réseau, le téléphone demande au serveur lesquelles de ses 200 dernières ventes envoyées il détient, et renvoie les autres (sauvegarde restaurée par exemple). Le téléphone peut ainsi reconstituer ce que le serveur a perdu ;
  - **message à l'ouverture** : une caisse ouverte sans réseau affiche d'abord « Vous êtes hors ligne », qui dit que l'on peut vendre et que les ventes partiront seules (demande du propriétaire du 2026-11-01). Il n'interrompt jamais une vente en cours, où le bandeau suffit, et se ferme si le réseau revient ;
  - **bouton « Synchroniser »** dans la caisse et **« Envoyer maintenant »** dans le bandeau (demande du propriétaire du 2026-11-01), au cas où l'envoi ne se déclenche pas seul : ils envoient tout de suite, sans respecter l'attente d'une opération reportée, chaque opération une fois par essai. « Synchroniser » met aussi à jour produits et prix, puis dit le résultat en clair. **Retiré de la caisse le 2026-11-08** à la demande du propriétaire, pour alléger l'écran : « Envoyer maintenant » dans le bandeau reste, et produits et prix se mettent à jour d'eux-mêmes ;
  - **journal du téléphone** : « Ventes de ce téléphone » dans la caisse (Envoyée, En attente, Refusée), lisible sans réseau, avec le ticket ;
  - **stockage durable** demandé au navigateur (`navigator.storage.persist`) pour limiter l'effacement automatique quand la place manque ;
  - **`/caisse` n'est plus préchargée** depuis les autres pages : le service worker la garde déjà, et cela économise des données à la première visite.
- **Écartée** : faire du téléphone l'arbitre des droits ou des stocks, ce qui aurait ouvert la falsification depuis un appareil et contredit ADR-005 ; répliquer Postgres vers le téléphone (ADR-020).
- **Limites** :
  - les données de la boutique restent sur le téléphone après une déconnexion, **sans chiffrement au repos** : prix d'achat et clients sont lisibles par qui ouvre le navigateur de ce téléphone. C'est le prix de « tout est sauvegardé en local » ;
  - un téléphone perdu avec des ventes jamais envoyées les perd ; retirer un appareil refuse ses envois ;
  - **téléphone retiré** (lot 5, 2026-11-01) : il ne se réenregistre plus comme nouvel appareil. Dès qu'il joint le serveur, sa caisse se ferme, les prix et les clients quittent le téléphone, et ses ventes, son appareil et son compteur de tickets restent. Un gérant peut le **remettre** (`POST /devices/:id/restore`, audité). Tant qu'il reste hors ligne, rien de cela ne s'applique ; « Effacer ce téléphone » suivi d'une reconnexion en fait un nouvel appareil, et un client modifié à la main peut aussi le faire, car le serveur ne peut pas reconnaître un téléphone sans son identifiant ;
  - un compte d'une autre boutique sur le même téléphone ne livre pas : le bandeau demande un compte de la boutique concernée. Il ne voit pas la copie de l'autre boutique dans la caisse, mais elle reste dans le navigateur ;
  - un compte en lecture seule ne peut pas livrer ;
  - les pertes, entrées et inventaires, les factures et les statistiques restent en ligne ;
  - le stockage durable dépend du navigateur, et vider les données du navigateur efface tout ;
  - **à vérifier sur de vrais Android d'entrée de gamme**, sur la production, pendant le pilote.
- **Conséquences** : appliquer `20261101090000_device_users` **avant** de déployer l'API. Les routes `/caisse/vente` et `/caisse/client` disparaissent.

## ADR-055 — Indicatif du pays et pages légales

- **Statut** : **Acceptée** (validation du lot 1 par le propriétaire, 2026-11-01).
- **Décision** :
  - **`organizations.phone_country_code`** (`221` par défaut, réglable dans Paramètres) : un lien `wa.me` exige un numéro international, et les commerçants saisissent des numéros locaux. `internationalPhone` (`packages/shared`) ajoute l'indicatif à un numéro local, garde ceux écrits avec `+`, `00` ou l'indicatif, et ne met aucun numéro dans le lien s'il compte moins de 8 chiffres. Les numéros restent stockés tels que saisis ;
  - **`/conditions` et `/confidentialite`**, publiques, liées depuis le pied de page et l'inscription. Éditeur : BNS Digital ; contact : +221 76 905 58 52, fournis par le propriétaire. Elles décrivent seulement ce que fait l'application, y compris les données non chiffrées gardées sur le téléphone (ADR-053). Les prix n'y sont pas écrits : elles renvoient aux tarifs (ADR-034).
- **Limites** : aucune case à cocher ni preuve d'acceptation enregistrée ; la démarche CDP est reportée par le propriétaire ; **ces textes n'ont pas été relus par un juriste**. Une suppression de compte reste traitée à la main (ADR-030).
- **Conséquences** : appliquer `20261101120000_phone_country_code` **avant** de déployer l'API.

## ADR-056 — Relance du crédit et paiement manuel de l'abonnement

- **Statut** : **Acceptée** (lot 3 lancé par le propriétaire, 2026-11-01 ; numéro Wave donné le même jour).
- **Décision** :
  - **relance** : sur la fiche d'un client qui doit de l'argent, « Relancer sur WhatsApp » ouvre WhatsApp avec un message courtois prêt, pour qui a `customers.manage`. C'est le commerçant qui envoie, depuis son WhatsApp : aucun prestataire, aucune donnée ne part vers un tiers à notre initiative. Rien n'est enregistré sur la relance ;
  - **paiement** : une demande d'offre payante affiche le prix du mois, le numéro et une **référence** `NGW-XXXXXX`, tirée de l'identifiant de la demande et visible dans **Administration → Demandes**. L'équipe accepte la demande à réception du paiement ;
  - **numéros en base** (`platform_settings.payment_wave_number`, `payment_orange_money_number`), modifiables sans déploiement, en SQL comme les autres réglages de la plateforme. Vide : ce moyen n'est pas proposé. Sans aucun numéro, l'écran dit que l'équipe contacte la boutique.
- **Limites** : **aucun renouvellement** : une offre acceptée reste active sans échéance, ni rappel mensuel, ni contrôle du paiement suivant. Aucun rapprochement automatique avec Wave : l'équipe vérifie à la main. La référence ne prouve pas le paiement.
- **Conséquences** : appliquer `20261101130000_subscription_payment` **avant** de déployer l'API : `GET /subscription` lit ces colonnes.

## ADR-057 — Vente sans internet suspendue (suspend en partie ADR-053)

- **Statut** : **Acceptée** (décision du propriétaire du 2026-11-02 : « bloquer offline jusqu'à ce que je trouve un moyen »), après un essai où les ventes gardées sur le téléphone ne partaient pas malgré « Synchroniser » et l'actualisation de la page.
- **Décision** :
  - la caisse **ne s'ouvre qu'après la réponse du serveur** (données fraîches). Sans réseau, elle dit que la vente demande internet pour l'instant, et s'ouvre seule au retour du réseau ;
  - une vente, une correction de stock ou un nouveau client est **refusé si le téléphone n'a pas de réseau** au moment de valider. Rien n'est enregistré, le panier est gardé ;
  - avec du réseau, la vente s'écrit d'abord sur le téléphone puis part aussitôt, et le vendeur **attend la réponse** (plus de ticket local au bout de 3 secondes). Une vente dont l'envoi échoue en route reste gardée et repart sous le même identifiant d'opération : jamais perdue, jamais comptée deux fois ;
  - le reste d'ADR-053 est gardé : file d'envoi, refus et reports distincts, preuve de réception, appareil de la boutique, « Effacer ce téléphone ». Ce que les téléphones gardent déjà part toujours ;
  - textes de l'application corrigés (caisse, ticket, page « Pas de connexion », installation, `llms.txt`).
- **Non fait** : la cause de l'essai raté n'est pas établie. En local, l'API n'était pas lancée et chaque envoi échouait, mais aucun essai n'a été mené en production. Le site public (accueil, référencement, données structurées, image de partage, guides dont « vendre sans internet ») promet encore la caisse sans internet : à corriger sur décision du propriétaire. **Mise à jour du 2027-01-01** : les guides sont corrigés, avec son accord. Les conditions d'utilisation et la politique de confidentialité parlent encore de « vendre sans internet » : à corriger avec son accord.
- **Retour** : réactiver la vente hors ligne demande de comprendre l'échec, puis de rouvrir la caisse sur la copie du téléphone et d'enlever le refus sans réseau dans `caisse-app.tsx`.

## ADR-054 — Limite de produits des offres : 10, 50, sans limite (modifie ADR-033)

- **Statut** : **Acceptée** (décision du propriétaire, 2026-11-01).
- **Décision** : **Gratuit** 10 produits, **Essentiel** 50, **Pro** sans limite. Les prix et les autres limites ne changent pas. Chaque boutique prend le plafond de son offre (`20261101091000_plan_product_limits_10_50`) : les plafonds ne font que monter, personne ne perd rien.

## ADR-058 — Connexion par numéro de téléphone et code secret (remplace l'e-mail et le mot de passe)

- **Statut** : **Acceptée** (demande du propriétaire du 2026-11-02 ; choix faits le même jour : code de 4 chiffres, téléphone natif de Supabase, code oublié rendu par l'administrateur, invitations liées au numéro).
- **Décision** :
  - **connexion** : pays (Sénégal par défaut) + numéro + **code secret de 4 chiffres**. L'inscription demande le code deux fois et refuse les codes que tout le monde essaie (`0000`, `1234`, `9876`…). Le numéro est rangé dans `auth.users.phone` (chiffres internationaux, `221771234567`), sans SMS de confirmation ;
  - **le code n'est jamais le mot de passe Supabase** : l'API calcule `Ng1-` + HMAC-SHA256(`PHONE_PIN_PEPPER`, numéro:code). Sans ce secret, personne ne peut essayer les 10 000 codes directement contre Supabase : tout passe par `POST /auth/phone/sign-in`, qui **compte chaque essai avant de le faire**. Après `pin_max_failures` codes faux (5 par défaut), le numéro est bloqué `pin_lock_minutes` (15 par défaut), réglables dans `platform_settings`. Le compteur est pris dans une seule instruction SQL, si bien que des essais lancés en même temps ne dépassent pas la limite. Un numéro inconnu répond comme un code faux ;
  - **l'API ouvre la session** avec la clé secrète Supabase (`SUPABASE_SECRET_KEY`, côté API uniquement) et la rend au site, qui la garde dans ses cookies (`setSession`). Le site ne lit toujours aucune clé privilégiée ;
  - **comptes existants** : « J'ai un ancien compte avec une adresse e-mail » mène à l'ancienne connexion. Après chaque connexion par e-mail, `/mon-numero` propose de choisir un numéro et un code (`POST /auth/phone/link`). On peut refuser (« Plus tard »), et la proposition revient à la connexion suivante. Après le passage, le mot de passe ne sert plus et l'adresse reste sur le compte ;
  - **code oublié** : pas de SMS. La personne appelle l'équipe, qui vérifie qu'elle appelle depuis le numéro du compte, puis lui donne un nouveau code depuis **Administration → boutique → Équipe et codes secrets** (`POST /admin/shops/:id/members/:userId/pin`). Ce geste lève aussi le blocage et s'inscrit dans l'historique de la boutique (`platform.pin_reset`). Il ne touche qu'un membre de la boutique nommée ;
  - **invitations** : liées à un numéro, acceptées seulement par le compte qui a ce numéro. Celles déjà envoyées à une adresse restent valables. Le lien se partage par WhatsApp, avec un bouton qui ouvre la conversation avec le numéro invité ;
  - **affichage** : `user_profiles.contact` (colonne calculée) vaut `+numéro`, ou l'e-mail d'un compte qui n'a pas encore de numéro. L'API l'envoie dans les champs `email` des personnes (vendeur, auteur, membres…), que le site écrit `+221 77 123 45 67`. **Ces champs gardent leur nom `email` pour ne pas casser les contrats** : à renommer dans un lot dédié.
- **Limites** :
  - **le numéro n'est pas vérifié** : sans SMS, rien ne prouve que la personne qui s'inscrit possède ce numéro. Quelqu'un peut prendre le numéro d'un autre avant lui ; l'équipe règle alors le cas à la main ;
  - un code de 4 chiffres reste faible : la protection tient au blocage. Bloquer un numéro en tapant des codes faux est possible et dure `pin_lock_minutes` ; l'équipe peut le lever ;
  - toutes les connexions partent des serveurs de l'API : la **limite de connexions par adresse IP de Supabase** (Auth → Rate Limits) doit être relevée avant le pilote, sinon des commerçants seront refusés aux heures chargées ;
  - changer `PHONE_PIN_PEPPER` rend tous les codes faux : chaque compte devra recevoir un nouveau code ;
  - **non vérifié contre le vrai Supabase** : le client (`GoTrueAuthAdmin`) est testé avec un faux `fetch` et l'API avec un faux Supabase Auth. La création de compte par la clé secrète, la connexion par téléphone et `setSession` restent à essayer sur une préversion.
- **Conséquences** :
  - appliquer `20261102090000_phone_sign_in` **avant** de déployer l'API ;
  - dans Supabase : activer le fournisseur **Phone**, désactiver la confirmation par SMS et relever la limite de connexions . Tant que Phone est désactivé, l'API refuse l'inscription et le passage au numéro (`PHONE_SIGN_IN_DISABLED`) **avant** de toucher au compte : sinon un compte passé au numéro perdrait son mot de passe sans pouvoir se connecter ;
  - sur le projet Vercel `nagaw-api` : `SUPABASE_SECRET_KEY` et `PHONE_PIN_PEPPER` (type Sensitive). Sans eux, la connexion par téléphone répond « non configurée » (503).

## ADR-059 — Numéro gardé sur le téléphone : seul le code secret est demandé

- **Statut** : **Acceptée** (demande du propriétaire du 2026-11-03 : « quand on est déjà connecté et que mon numéro est sauvegardé sur mon téléphone, il faut demander seulement le code secret, avec un pavé numérique comme Wave »).
- **Décision** :
  - après une connexion, une inscription ou un passage au numéro réussis, le site garde le numéro dans un cookie de l'appareil (`nagaw_phone`, `httpOnly`, un an). La déconnexion ne l'efface pas ;
  - `/connexion` lit ce cookie : s'il y a un numéro, la page l'affiche (`+221 77 123 45 67`) et ne demande que le code, sur un pavé de grosses touches (1 à 9, 0, « Effacer »). Le code part tout seul au quatrième chiffre, puis s'efface : un code faux se retape depuis le début. Le clavier d'un ordinateur tape aussi ;
  - « Ce n'est pas mon numéro » efface le cookie et rend le formulaire complet (pays, numéro, code) ;
  - le cookie n'est qu'une commodité : il n'ouvre rien. Le code est vérifié par l'API avec le même blocage qu'ADR-058.
- **Limites** :
  - sur un téléphone partagé, le numéro du dernier connecté s'affiche à la page de connexion. Chacun peut le retirer par « Ce n'est pas mon numéro » ;
  - le pavé demande JavaScript ; sans lui, rien ne s'envoie (le site entier en dépend déjà pour la caisse) ;
  - pas d'empreinte digitale ni de reconnaissance du visage : à décider plus tard (WebAuthn).

## ADR-060 — Clients et fournisseurs : contacts du téléphone, menu « ⋮ », suppression par archivage

- **Statut** : **Acceptée** (demandes du propriétaire du 2026-11-03 : ajouter un client dans les contacts du téléphone et depuis eux, un « + » flottant « Créer / Importer », un avatar rond et un menu « ⋮ » coloré, la même chose pour les fournisseurs).
- **Décision** :
  - **vers le téléphone** : « Ajouter à mes contacts » fabrique sur l'appareil une fiche vCard 3.0 (`.vcf`) avec le nom, le numéro en `+indicatif` de la boutique, l'e-mail et l'adresse. Android et iPhone proposent de l'ajouter une fois ouverte. Aucun appel au serveur : cela marche sans réseau ;
  - **depuis le téléphone** : sur Chrome Android, l'API Contact Picker ouvre la liste des contacts. Ailleurs (iPhone, ordinateur), le même bouton fait choisir une fiche `.vcf` (vCard 2.1, 3.0 ou 4.0, accents en quoted-printable). Le contact remplit seulement le formulaire : rien n'est enregistré avant « Ajouter », et le serveur valide comme pour une saisie à la main. Le fichier ne quitte pas le téléphone ;
  - **« ⋮ »** dans la carte de chaque client et fournisseur : une feuille du bas avec une couleur de module par action (appeler, WhatsApp, contacts, facture ou modification, fiche, suppression en rouge) ;
  - **« Supprimer » archive** (`status: archived`) : ventes, factures, stock reçu et écritures gardent le nom. Un client qui doit encore de l'argent ne peut pas être archivé (`409 CUSTOMER_STILL_OWES`) : sa dette disparaîtrait de « Ils me doivent ». Un fournisseur supprimé reste en bas de la liste, avec « Remettre dans la liste ».
- **Limites** :
  - l'import sur iPhone demande de partager la fiche depuis Contacts puis de la choisir dans Fichiers : moins direct que sur Android ;
  - un seul contact à la fois, pas d'import en masse ;
  - un client archivé n'a pas encore d'écran pour revenir : il réapparaîtra quand il faudra (à décider).

## ADR-061 — Numéro de version et clôture d'une version

- **Statut** : **Proposée** (demande du propriétaire du 2026-11-04 : « clôturer la version 1.0 de l'application »). À accepter avec la PR de clôture.
- **Décision** :
  - le numéro suit SemVer : majeur pour un changement qui casse les données, l'API ou les habitudes des commerçants, mineur pour une fonctionnalité, correctif sinon ;
  - un seul numéro pour tout le dépôt : `package.json` de la racine, de `apps/web`, `apps/api` et `packages/shared` portent la même valeur ;
  - chaque version a sa section dans `CHANGELOG.md` (contenu, ce qui en est exclu, réserves) et dans `IMPLEMENTATION_STATUS.md` ;
  - une version est close quand la PR de clôture est fusionnée dans `main` ; le propriétaire pose ensuite l'étiquette `vX.Y.Z` sur le commit de fusion et règle `APP_VERSION` sur le projet Vercel `nagaw-api`, lu par `GET /api/v1/health` ;
  - la version **1.0.0** regroupe tout ce qui est fusionné dans `main` au 2026-11-04 (commit `62eb009`).
- **Limites** :
  - clore une version ne vaut pas mise en production : les réserves de la version restent à lever par le propriétaire avant le pilote ;
  - `APP_VERSION` est réglé à la main sur Vercel et peut diverger du `package.json`.

## ADR-062 — Refonte de l'interface : trois actions pour un résultat

- **Statut** : **Proposée** (demande du propriétaire du 2026-11-16 : « repenser complètement le design, simple — trois actions pour un résultat —, plus doux, aux normes des grandes applications »). Choix confirmés par le propriétaire le même jour : tout en une fois, Nunito gardée, cinq entrées avec « Vendre » au centre, caisse selon la maquette. À accepter avec la PR de la branche `refont-ux-ui`.
- **Contexte** : l'audit du site et de l'application a montré que les deux promesses du produit (qui me doit, où est mon argent) étaient derrière « Plus », que l'Accueil alignait six chiffres de même poids, et qu'une relance de crédit demandait cinq touchers.
- **Décision** :
  - **teintes adoucies**, mêmes rôles et mêmes jetons : marque `#5746C9`, ventes `#0B7A5C`, attention `#8F5A00`, fonds `#EEEBFB`, `#E3F4EE`, `#FFF0D4`, encre `#1C1A27`, fond `#F5F4F9`. Contrastes recalculés dans `DESIGN.md`, tous ≥ 4,5:1. La police reste **Nunito**, les textes restent à 16 px au moins et les cibles à 48 px ;
  - **barre du bas** du téléphone : Accueil, Stock, **Vendre** (rond vert au centre), Crédit, Argent. Remplace « trois entrées au plus et Plus » (ADR-021) et le « Vendre » flottant sur téléphone (ADR-044, gardé sur ordinateur). Les autres pages sont dans « Menu », dans l'en-tête. La barre latérale de l'ordinateur ne change pas ;
  - **la réponse d'abord** : Accueil = « Vous avez gagné » (bénéfice estimé) en grand, l'argent disponible, ce qu'on doit, puis « À faire aujourd'hui », tiré des chiffres déjà chargés (crédit à relancer, produits à racheter, prix d'achat manquants, clôture) ; les six chiffres comparés sont sous « Tous les chiffres » ;
  - **trois actions** : vendre = toucher, encaisser, ticket (étapes annoncées sur téléphone) ; relancer = Crédit, « Relancer » sur la carte du client, envoyer sur WhatsApp ; clôturer = Argent, « Clôturer la caisse », compter ;
  - **caisse** : en-têtes sobres, sans bandes violettes (revient sur le choix du 2026-11-08) ; le violet clair reste la couleur de ce qui est choisi, le vert celle de l'argent ;
  - **site public** : page d'accueil raccourcie (promesse, « Trois gestes, et c'est fait », trois étapes, tarifs, questions, guides), un seul libellé d'inscription, captures refaites.
- **Limites** :
  - un seul changement d'API, sans migration : `GET /invoices?owing=true` ne garde que les factures émises qui restent à encaisser (vue « À encaisser ») ;
  - les écrans Produits, Ventes, Factures, Statistiques, Paramètres et la connexion ne changent que par les jetons ;
  - « À faire aujourd'hui » propose toujours de compter la caisse à qui en a le droit : l'API ne dit pas encore si la journée est déjà clôturée ;
  - les sections retirées de la page d'accueil (soucis du commerçant, six modules, galerie de captures, hors ligne, sécurité) portaient des mots-clés : effet sur le référencement à suivre ;
  - l'icône de l'application et l'image de partage gardent l'ancien violet `#6D28D9` ;
  - pas encore de test avec des commerçants : à faire pendant le pilote (Phase 18).

## ADR-063 — V3 « Teranga » : les gestes des applications que les commerçants utilisent déjà

- **Statut** : **Proposée** (demande du propriétaire du 2026-11-18 : « refonte V3 inspirée des applications qui ont fait leur preuve au Sénégal et en Afrique de l'Ouest — Wave, Djamo, WhatsApp — simple, facile, utile, efficace, claire, jolie », puis « épurer, moderne max »). Maquettes validées par le propriétaire sur le canevas V3 le même jour. À accepter avec la PR de la branche `refonte-v3`. Prolonge ADR-062 sans l'annuler.
- **Décision** :
  - **look** : page blanche, cartes gris très clair (`surface` `#F5F5F7`) sans bordure ni ombre, boutons principaux noirs (encre `#12101C`, texte blanc 18,8:1) en pilules, vert gardé pour l'argent (montants, « Vente enregistrée »), ambre pour ce qu'on vous doit. Nunito, 16 px au moins, cibles de 48 px, AA ;
  - **navigation** : barre du bas Accueil, Ventes, **Caisse** (carré noir au centre), Stock, Argent ; « Menu » en grille de tuiles rondes ; sur ordinateur, barre latérale blanche avec « Caisse » en haut, et plus de bouton flottant « Vendre ». Les clients et le crédit passent dans le Menu et sur l'Accueil ;
  - **Accueil** : carte sombre « Ventes · période » avec ce qui est gagné et dépensé, raccourcis ronds (Encaisser un crédit, Dépense, Produit, Facture / devis) selon le rôle, « Ils vous doivent » en visages ronds, dernières ventes ;
  - **« Masquer »** : floute les montants marqués sur l'Accueil et l'écran Argent, comme le solde d'une application de paiement ; le choix est gardé sur le téléphone (stockage local du navigateur), rien n'est envoyé ;
  - **crédit en discussion** : la fiche client montre achats à crédit (à gauche) et remboursements (à droite) en bulles, le rappel déjà écrit et modifiable, un toucher pour l'ouvrir dans WhatsApp, puis « Il a payé » ;
  - **deux coches** sur les ventes enregistrées (liste des ventes, Accueil) ;
  - **Argent** : total en grand, actions rondes (Clôturer la journée, Dépenses, Déplacer), une carte par compte, la première sombre ; « Clôturer la caisse » devient « Clôturer la journée » ;
  - **Stock** : vue rapide Tout, À racheter, Épuisés ;
  - **site public** : accroche « Votre boutique dans votre téléphone. Simple comme envoyer un message. », bande des moyens de paiement, gestes mis à jour.
- **Limites** :
  - un seul changement d'API, sans migration : `GET /invoices?owing=true` ne garde que les factures émises qui restent à encaisser (vue « À encaisser ») ;
  - les rappels envoyés ne sont pas enregistrés : le fil du client n'en montre donc pas ;
  - les ventes encore sur le téléphone (hors ligne) ne figurent pas dans la liste des Ventes : leur horloge reste dans l'onglet « Ventes » de la caisse ;
  - le filtre « Dorment » de la maquette n'existe pas encore dans l'API ;
  - pas encore de test avec des commerçants.
- **Mise en conformité avec les maquettes (2026-11-19)** — « la maquette fait loi » :
  - **Dépense** : écran à part (`/espace/tresorerie/depenses/nouvelle`), montant en grand, pavé numérique, « Pour quoi » et « Payé avec » en pastilles, détail et date repliés ;
  - **Clôturer la journée** : tous les comptes sur un écran, un seul bouton ; un compte laissé vide n'est pas clôturé ; chaque clôture reste idempotente et revérifiée par le serveur ;
  - **Paramètres** : menu en lignes (offre en haut, Boutique, Caisse, Compte), chaque ligne ouvre sa page (`?partie=`) ; plus d'onglets Boutique / Équipe / Historique / Abonnement ; une page que le rôle ne peut pas utiliser renvoie au menu ;
  - **Équipe** : liste avec visages et rôle en mots du quotidien ; invitation « Son numéro » + rôle en cartes (Vendeur, Gérant, Lecteur) + « Inviter par WhatsApp » ; les réglages d'une personne sont repliés sous « Modifier » ;
  - **Factures et devis** : s'ouvre sur « À encaisser », puis « Toutes » et « Devis » ; le résumé chiffré est retiré ;
  - **Produit** : photo, nom, prix de vente et d'achat, stock et unité ; code-barres, catégorie, seuil d'alerte et taxe repliés ;
  - **Création de la boutique** : « Étape 2 sur 2 », nom de la boutique et « Vous vendez surtout » ; le nom et le téléphone déjà connus ne sont plus redemandés ;
  - **Caisse** : en-tête « × Caisse » + bouton code-barres (il place le curseur dans la recherche, qui accepte les lecteurs) ; tuiles alignées à gauche, prix en vert, pastille « + » ou quantité ; barre noire « N articles · total · Encaisser » ; **Paiement** : « À payer » en grand en premier, moyens en ronds, « Le client vous donne », « Le compte », « Monnaie à rendre » ;
  - **Menu** : « Ils vous doivent » en premier, tuiles Historique et Équipe, profil avec visage, « Donner mon avis » et « Se déconnecter » côte à côte ;
  - **Ventes** : résumé compact (nombre de ventes, total, pastilles par moyen), lignes avec le moyen en premier.
- **Ajustements du propriétaire (2026-11-19)** :
  - **Nouvelle dépense en trois étapes** : Combien ? (pavé) → Pour quoi ? → Payé avec quoi ? (récapitulatif, détail et date repliés) ; « Continuer » vérifie l'étape, « Retour » garde ce qui est saisi ; un seul formulaire dessous, revérifié par le serveur ; sans catégorie, deux étapes ;
  - **ticket** : « Imprimer le ticket », « Envoyer en photo », « Envoyer en PDF » (et « Envoyer sur WhatsApp » sur la fiche d'une vente) en actions rondes côte à côte (`components/ui/ticket-action.tsx`) ;
  - **Accueil** : plus de titre avec le nom de la boutique (il est dans la barre du haut, et reste le titre caché de la page) ni de ligne de dates ; la période devient une pastille « Ce mois ▾ » dans la carte sombre, qui ouvre les autres périodes ; « Masquer » n'y montre que l'œil sur téléphone.
- **Images pour qui lit difficilement (2026-11-19)** : un seul pavé numérique (`components/ui/keypad.tsx`) pour le code secret de connexion et la dépense ; chaque compte montre son image (billets pour la caisse, logo de l'opérateur pour Wave, Orange Money, Mixx, banque) dans « Payé avec », « Déplacer de l'argent » (pastilles au lieu de listes), la clôture et les cartes de l'écran Argent ; chaque catégorie de dépense a une image choisie d'après son compte SYSCOHADA (`lib/treasury/category-icons.ts`) ; « Payé en » et « Opérateur » des paiements de facture et des remboursements deviennent des pastilles avec images ; images aussi sur la vue rapide du stock et la liste des dépenses. L'image répète toujours le nom, elle ne le remplace pas.
- **Envoi du ticket en photo et en PDF (vérifié le 2026-11-19)** : les deux fichiers sont préparés dès que le ticket s'affiche, pour que le toucher ouvre tout de suite le menu de partage du téléphone (Safari sur iPhone refuse un partage qui arrive trop longtemps après le toucher) ; image dessinée deux fois plus fine, pour rester nette dans WhatsApp ; nom de fichier lisible (« Ticket 000001 A-000001.png ») ; « Envoyer en photo » et « Envoyer en PDF » aussi sur la fiche d'une vente, à côté de « Envoyer sur WhatsApp ». Un test de bout en bout vérifie ce que reçoit le menu de partage (PNG et PDF valides, toucher encore actif) ; l'envoi dans WhatsApp lui-même ne peut se vérifier que sur un vrai téléphone.
- **Diagrammes (2026-11-19)** : selon la maquette « Rapports » : colonnes vertes arrondies (vert des ventes), petit trait gris pour les jours sans vente, total en grand à côté du titre, plus de lignes de grille ; infobulle sombre ; barres de classement fines et violettes sur fond blanc (rouge ou ambre seulement pour une alerte) ; « Par moyen de paiement » des statistiques devient des barres, avec l'image de chaque moyen, comme sur l'Accueil. Les chiffres restent dans le tableau sous chaque graphique.
- **Écarts assumés** : champs de saisie bordés (contraste AA des composants), cibles de 48 px là où la maquette en dessine 36 à 40, pas de montant sur la tuile « Ils vous doivent » du Menu (il faudrait une requête sur chaque page), bouton flottant « + » au lieu de « Nouvelle » en haut des factures, rôle « Lecteur » gardé à l'invitation, « Étape 2 sur 2 » au lieu de « 3 sur 3 » (l'inscription a deux écrans).

## ADR-064 — Numéro de téléphone : drapeaux et plans de numérotation avec `react-phone-number-input` et `libphonenumber-js`

- **Statut** : **Proposée** (demande du propriétaire du 2026-11-19 : « trouve une dépendance qui gère le code pays avec drapeau et valide les numéros » ; supprimer « J'ai un ancien compte avec une adresse e-mail » ; améliorer les pages de connexion et d'inscription).
- **Contexte** : jusqu'ici (ADR-058), le pays était une liste sans drapeau et le numéro n'était vérifié que par sa longueur : `12 345 67 89` passait pour un numéro du Sénégal.
- **Décision** :
  - **`libphonenumber-js`** (portage de la bibliothèque de Google, tenu à jour, sans dépendance) vérifie les numéros sur le serveur avec les plans de numérotation complets (`libphonenumber-js/max`) : `accountPhone` dans `@nagaw/shared/phone-check`, un point d'entrée à part pour que ces plans (environ 150 ko) n'aillent jamais dans une page ;
  - **un nouveau numéro** (inscription, invitation, passage au numéro) doit suivre le plan du pays ; **la connexion** ne vérifie que la longueur, pour qu'aucun compte ne soit bloqué si un plan ne connaît pas encore un nouveau préfixe ;
  - **`react-phone-number-input`** (même auteur, React 19) affiche le champ : drapeau du pays et indicatif (`+221`), numéro mis en forme pendant la frappe, pays retrouvé quand on tape `+225…`, « ✓ Numéro valide » dès que le numéro est juste ; la liste reste la liste native du téléphone (`Sénégal (+221)`), posée invisible sur le drapeau ; seuls les 17 drapeaux des pays servis sont embarqués (`country-flag-icons`), aucune image n'est chargée ailleurs ; la feuille de style de la bibliothèque n'est pas utilisée ;
  - le poids (environ 50 ko compressés) ne se charge que sur les pages qui ont le champ : connexion, inscription, équipe, passage au numéro ;
  - **comptes e-mail d'avant ADR-058** : le lien n'est plus sur la page de connexion ; `/connexion/email` reste ouvert pour les comptes que l'équipe y envoie ;
  - **pages de connexion et d'inscription** : page blanche sans boîte grise, grande image violette, titre centré et une phrase, étapes de l'inscription en barres, gros bouton noir, « Créer un compte » / « Se connecter » en bouton gris sous un trait ; mêmes grosses touches de 64 px pour le code secret que la maquette « Connexion ».
- **Conséquences** : 3 dépendances de plus (`libphonenumber-js` dans `packages/shared`, `react-phone-number-input` et `country-flag-icons` dans `apps/web`), à mettre à jour avec les autres ; les plans de numérotation changent avec les versions de `libphonenumber-js`.

## ADR-065 — Gros montants : k, M, Md seulement quand le montant ne tient pas

- **Statut** : **Proposée** (demande du propriétaire du 2026-11-19 : « gérer les gros montants en k mille, M million… utilisé uniquement quand le montant dépasse le cadre »).
- **Décision** :
  - **forme courte** comme on le dit : `12,5 k F CFA`, `2,42 M F CFA`, `9,99 Md F CFA`, trois chiffres significatifs (`formatCompactAmount`, `Intl` en notation compacte) ; jamais sous 10 000 ;
  - **seulement si nécessaire**, mesuré dans la page et revu à chaque changement de largeur (rotation, fenêtre) :
    - **grands chiffres** (`Figure` : Accueil, Ventes, Argent, clients, tuiles) : ils rapetissent d'abord comme avant ; la forme courte ne vient que si le montant entier deviendrait plus petit que 60 % de sa taille prévue (16 px au moins) ;
    - **montants dans une ligne** (`InlineAmount` : dernières ventes, liste des ventes) : forme courte si le montant entier laisserait au nom d'à côté moins de place que son mot le plus long, pour que « Ticket n° 000902 » ne se coupe jamais lettre par lettre ;
    - **petite case** (les clients qui doivent, sur l'Accueil) : forme courte si le montant entier est plus large que la case ;
  - **le montant entier reste** : dans l'infobulle (`title`) et pour les lecteurs d'écran ; les tickets, factures, exports et tableaux gardent toujours le montant exact ;
  - le premier affichage (serveur) montre le montant entier ; le navigateur le raccourcit avant de peindre s'il ne tient pas.

## ADR-066 — Densité native : tailles d'une application de téléphone

- **Statut** : **Acceptée** par le propriétaire le 2026-11-20 (« standard natif » : texte principal 16 px, secondaire 14 px, cibles de 44 px), à sa demande : « l'affichage d'une application native avec une gestion efficace des espaces, sans effet de zoom ».
- **Contexte** : le corps du texte était à 18 px sur téléphone, les cibles à 48 px, les titres et grands chiffres très grands : sur 360 px, quelques éléments remplissaient l'écran.
- **Décision** (dans `globals.css`, sans réécrire chaque écran) :
  - **un pas d'espacement** vaut 44/48 de celui de Tailwind (`--spacing: 0.22917rem`) : `min-h-12` fait 44 px, la cible de l'iPhone (WCAG 2.2 AA en demande 24) ; marges, espacements, icônes et images réduisent dans la même proportion ;
  - **texte** : corps à 16 px sur tous les écrans ; textes secondaires (dates, détails, descriptions en gris) à 14 px ; échelle des titres resserrée (`text-3xl` 26 px, `text-5xl` 36 px) ; jamais de texte sous 14 px ;
  - **grands chiffres** : plafonds réduits (36 px au plus pour le chiffre principal) ;
  - règles de `CLAUDE.md` et `docs/DESIGN.md` mises à jour ; les tests des cibles tactiles vérifient 44 px.
- **Conséquences** : densité d'une application installée ; les personnes qui voient mal gardent le zoom du téléphone, que l'application ne bloque pas.

## ADR-067 — Une application à la taille de chaque boutique : réglages d'affichage

- **Statut** : **Proposée**, phase 1 livrée sur la branche `profils-affichage` (demande du propriétaire du 2026-11-21 : « ne pas surcharger l'application pour certains clients qui ont une activité plus simple », maquettes « Profils » du canevas V3, alignées sur l'existant).
- **Contexte** : la boutique dit déjà ce qu'elle vend (ADR-047) et chaque article est un produit ou un service (ADR-045). Mais une étale de légumes voit encore Clients, Factures, Fournisseurs, Rapports et Équipe, et chaque nouveau produit lui demande son stock.
- **Décision** :
  - `organizations.hidden_sections` (parmi `credit`, `customers`, `documents`, `suppliers`, `expenses`, `reports`, `team`) et `organizations.counts_stock_by_default` (migration `20261121090000_shop_display`). Les boutiques existantes ne cachent rien et comptent leur stock : rien ne change pour elles ;
  - comme l'offre (ADR-047), c'est un **réglage d'affichage, pas une règle** : l'API ne refuse aucune opération selon ce réglage, rien n'est supprimé, une partie rallumée retrouve ses données. Caisse, Ventes, Produits et services et Argent ne se cachent jamais ;
  - à la création, « Comment travaillez-vous ? » : crédit, stock compté, factures ou devis, quelqu'un qui vend avec vous. Quatre oui au départ, pour que rien ne disparaisse sans le choix du propriétaire. `displayFromHabits` (`@nagaw/shared`) traduit les réponses : pas de crédit → « Ils vous doivent » caché ; pas de facture → Factures et Clients cachés ; personne d'autre → Équipe cachée ; produits non comptés → Fournisseurs cachés et stock éteint au départ ; ni stock compté ni facture → Rapports cachés ;
  - Paramètres › **Mon application** (propriétaire et gérants, permission `organization.update`) : ce que la boutique vend (déplacé de « Boutique »), un interrupteur par partie, « Compter le stock des nouveaux produits », et « Tout afficher » ;
  - le Menu, la barre latérale et les raccourcis de l'Accueil omettent les parties cachées ; la carte du stock ne s'affiche que si un produit est compté ;
  - la barre du bas garde quatre places autour de Caisse (ADR-063). Accueil et Argent ne bougent pas, les deux autres suivent ce que la boutique ouvre chaque jour (`barHrefs`, addendum du 2026-11-22, demande du propriétaire) :
    - 2ᵉ place : « Factures » pour une boutique de services qui fait des factures, « Ventes » sinon ;
    - 4ᵉ place : « Crédit » (Ils vous doivent) pour une boutique de produits qui ne compte rien mais vend à crédit ; sinon le catalogue, nommé « Stock » si la boutique compte, « Produits » sinon, « Services » pour une boutique de services ;
    - ce qui quitte la barre passe dans le Menu ; « Ils vous doivent » n'y figure pas deux fois ;
  - un nouveau produit compte son stock selon le réglage ; chaque produit garde ensuite son propre choix (ADR-045) ;
  - le rôle passe avant (ADR-036) : un vendeur ne voit pas plus, quel que soit le réglage.
- **Reporté (phases suivantes, à valider)** : vendre en tapant un montant, prix à taper à chaque vente, garder un article après une vente libre, suggestion de compter le stock d'un produit souvent vendu, rendez-vous du jour, chiffres soins / produits sur l'Accueil d'une boutique qui vend les deux. Elles touchent la vente, la synchronisation hors ligne et la comptabilité (ADR-046) : chacune aura sa décision.
- **Point ouvert** : pour une boutique qui vend les deux et compte ses produits, la barre affiche « Stock » (règle d'ADR-047) alors que ses services n'en ont pas.
- **Conséquences** : appliquer `20261121090000_shop_display` avant de déployer l'API.

## ADR-068 — Scanner un produit avec la caméra, droit dans le panier

- **Statut** : **Proposée**, livrée sur la branche `profils-affichage` (demande du propriétaire du 2026-11-23 : « scanner le code ou le QR code d'un produit pour l'ajouter directement au panier »).
- **Contexte** : le bouton « Scanner » de la caisse (ADR-063) plaçait seulement le curseur dans la recherche, pour un lecteur branché ; la recherche filtrait la liste sans rien ajouter. La plupart des boutiques n'ont pas de lecteur, mais toutes ont un téléphone avec une caméra.
- **Décision** :
  - « Scanner » ouvre un panneau avec la **caméra arrière**, qui lit les codes-barres (EAN-13, EAN-8, UPC-A, UPC-E, Code 128, Code 39, ITF) et les **QR codes** dont le texte est le code du produit ; chaque produit lu va **directement dans le panier**, dans l'unité que nomme le code (le code d'une unité de vente vend cette unité, ADR-038) ; le panneau reste ouvert pour le suivant ;
  - un code **compte une fois tant qu'il reste visible**, et de nouveau après 0,8 s hors de vue (la boîte suivante du même produit) ; le téléphone vibre à chaque ajout ; le message dit ce qui a été ajouté, ou « Code … inconnu », sans rien ajouter (`role="status"`) ;
  - un **lecteur branché** suit le même chemin : un code exact suivi d'« Entrée » dans la recherche ajoute son produit et vide la recherche ; un code inconnu reste un filtre ;
  - **lecture** : le lecteur du téléphone quand il en a un (`BarcodeDetector`, Chrome sur Android), sinon le même lecteur en WebAssembly (`barcode-detector`, `zxing-wasm`, licences MIT et Apache-2.0), chargé seulement à l'ouverture du panneau ; le fichier WebAssembly est **servi par l'application** (`/_next/static/media`, comme le lecteur de PDF), jamais par un site externe, et gardé par le service worker pour la vente hors ligne après une première ouverture avec réseau ;
  - caméra déjà permise par `Permissions-Policy: camera=(self)` (photos) ; refusée ou absente : le panneau le dit et rappelle le lecteur ou la recherche ;
  - la recherche du produit par code est une fonction pure testée (`lib/sales/barcode.ts`) ; le serveur revérifie la vente comme toute autre (ADR-024, ADR-025).
- **Conséquences** : environ 0,9 Mo (0,4 Mo compressé) chargés une fois sur un téléphone sans lecteur intégré ; aucun changement d'API ni de base.

## ADR-069 — Vendre en tapant un montant, et des prix tapés à chaque vente

- **Statut** : **Proposée**, livrée sur la branche `profils-affichage` (demande du propriétaire du 2026-11-23 : « implémenter les fonctions discutées dans profils-affichage », reportées par ADR-067).
- **Contexte** : une étale vend ce qu'elle n'a pas mis au catalogue (« du pain pour 1 500 F ») et des articles dont le prix change avec le client ou le tas (poisson, oignons). La caisse ne vendait qu'un produit du catalogue à son prix, que le vendeur pouvait seulement baisser (ADR-038), avec la limite de remise des vendeurs.
- **Décision** :
  - `products.open_price` : le prix d'un produit se **tape à chaque vente** ; `sale_price` n'est qu'un prix habituel, 0 quand il n'y en a pas. Ce qui est tapé est le prix de la ligne, jamais une négociation : ni prix barré, ni remise comptée, ni « prix à vérifier » d'une vente hors ligne ;
  - `products.system_role = 'open_sale'` : **un produit « Vente au montant » par boutique** (migration `20261123090000_open_price`, qui l'ajoute aux boutiques existantes ; l'API le crée avec chaque nouvelle boutique), produit ou service selon l'offre, prix tapé, stock non compté. Une vente au montant est donc une ligne comme les autres : ticket, statistiques, biens ou services dans la comptabilité (ADR-046), synchronisation hors ligne (ADR-020) ;
  - il n'est **pas un produit de la boutique** : absent du catalogue, des factures et du stock (la liste ne le donne qu'avec `system=include`, que seule la caisse demande), hors de la limite de produits de l'offre ; l'API refuse de l'archiver, de lui donner un prix fixe ou de compter son stock (`409 SYSTEM_PRODUCT`) ;
  - le **libellé** d'une ligne (`label`, 120 caractères) se tape seulement pour « Vente au montant » (« Pour quoi ? ») ; un autre produit garde son nom sur le ticket (400) ;
  - le serveur prend le prix tapé dans le montant de la ligne (`agreedTotal ÷ quantité`), à défaut dans le prix envoyé par le téléphone ; sans prix, la vente est refusée (« Tapez le prix de … ») ;
  - caisse : « Taper un montant » au-dessus des produits (montant, puis « Pour quoi ? » facultatif) ; chaque montant est une ligne à part ; un produit à prix tapé affiche « Prix à taper » et ouvre le pavé à chaque toucher, une ligne par prix ; « Valider la vente » rappelle un prix oublié ;
  - **garder l'article** : après une vente, le propriétaire et les gérants (`catalog.manage`) voient « Ajouter « Pain » à vos produits », qui ouvre le formulaire d'un nouveau produit avec le nom et le prix ; le formulaire propose « Toujours le même » ou « Tapé à chaque vente ».
- **Conséquences** : appliquer `20261123090000_open_price` avant de déployer l'API ; les téléphones qui n'ont pas encore la nouvelle caisse continuent de vendre comme avant.

## ADR-070 — Proposer de compter le stock d'un produit souvent vendu

- **Statut** : **Proposée**, livrée sur la branche `profils-affichage` (demande du propriétaire du 2026-11-23, reportée par ADR-067).
- **Contexte** : une boutique qui ne compte pas son stock (ADR-067) peut finir par vendre chaque jour un même article ; savoir quand le racheter devient alors utile, sans que la boutique ait à y penser.
- **Décision** :
  - un produit (pas un service), actif, dont le stock n'est pas compté et qui n'est pas « Vente au montant » (ADR-069), présent dans au moins `stock_suggestion_min_sales` ventes (5) sur les `stock_suggestion_window_days` derniers jours (14), est proposé sur l'Accueil : « Vous vendez souvent … Compter son stock ? » ; trois au plus, les plus vendus d'abord ;
  - **seuils en base**, par boutique (migration `20261123100000_stock_suggestions`), comme les autres seuils des alertes ;
  - « Compter son stock » ouvre la modification du produit avec « Suivre le stock » coché ; rien ne change sans « Enregistrer » ;
  - « Plus tard » : proposé de nouveau après `stock_suggestion_snooze_days` jours (7) ; « Ne plus proposer » : jamais plus pour ce produit. Le choix est gardé dans `app.stock_suggestion_dismissals` et inscrit au journal ;
  - réservé au propriétaire et aux gérants (`catalog.manage`), qui seuls peuvent compter un stock ; `GET /stock/suggestions` et `POST /stock/suggestions/:productId/dismiss`.
- **Conséquences** : appliquer `20261123100000_stock_suggestions` avant de déployer l'API.

## ADR-071 — Services et produits à part sur l'Accueil d'une boutique qui vend les deux

- **Statut** : **Proposée**, livrée sur la branche `profils-affichage` (demande du propriétaire du 2026-11-23, reportée par ADR-067).
- **Contexte** : un salon qui vend aussi des produits de soin veut savoir ce que rapportent ses prestations et ce que rapportent ses produits ; l'Accueil ne donnait qu'un chiffre d'affaires.
- **Décision** :
  - `StatsSummaryDto.byKind` : chiffre d'affaires des produits et des services de la période, chaque ligne après la remise de sa vente (même calcul que les produits les plus vendus) ; ventes de la caisse seulement, les factures restant dans la comptabilité (ADR-046) ; **modifié par ADR-080** : les factures payées y comptent aussi ;
  - la carte sombre de l'Accueil affiche « Services » et « Produits » sous le chiffre d'affaires, seulement pour une boutique qui vend les deux (ADR-047), masqués avec les autres montants.
- **Conséquences** : aucun changement de base ; un champ de plus dans la réponse de `/stats/summary`.

## ADR-072 — Commandes des clients, phase 1 : suivre et remettre

- **Statut** : **Proposée**, livrée sur la branche `profils-affichage` (note de conception « Commandes clients » du 2026-11-22, décisions du propriétaire des 22 et 23 novembre 2026 ; un rendez-vous est une commande avec une heure).
- **Contexte** : une commande est une vente promise : le client choisit aujourd'hui, paie tout, une partie ou rien, et reçoit plus tard (couture, produit à faire venir, livraison, traiteur, rendez-vous). L'application ne savait vendre que tout de suite.
- **Décision** :
  - **option éteinte au départ** pour toutes les boutiques : `organizations.orders_enabled` (migration `20261123110000_orders`), allumée seulement par le propriétaire ou un gérant dans Paramètres › Mon application, jamais par « Tout afficher » ni par les réponses à la création. L'API refuse d'en créer quand elle est éteinte (`403 ORDERS_DISABLED`) mais laisse suivre, remettre ou annuler celles qui existent ;
  - **allumée**, elle se voit à deux endroits : un rond « Commandes » dans les raccourcis de l'Accueil, avec le nombre à remettre aujourd'hui ou en retard, et l'entrée « Commandes » du Menu ; **jamais dans la barre du bas** (ADR-067) ;
  - `app.orders` : numéro `C-AAAA-NNNN` donné par le serveur (même séquence verrouillée que les documents), client obligatoire, articles du catalogue ou « sur mesure » avec leur prix, une note par article, date et heure facultative, retrait ou livraison (adresse, repère, téléphone), **frais de livraison à part**, note ; les prix sont figés à la prise de commande ;
  - étapes : Reçue, En préparation, Prête, **En livraison** (seulement pour une livraison), puis Remise ou Annulée ; une commande dont la date est passée est « En retard » sans changer d'étape ;
  - **avances** (`app.order_payments`, en ajout seul) : espèces, Mobile Money avec opérateur, carte ; jamais plus que ce qui reste ; elles entrent dans Argent le jour où elles sont reçues. Total, payé et reste sont calculés (`orderTotals`), jamais stockés ;
  - **remise** : une vraie vente (ticket, stock qui baisse, statistiques, comptes), dans la même transaction que la commande se ferme ; ses premiers paiements sont les avances, marqués `sale_payments.from_order` pour ne pas entrer deux fois dans Argent ; le reste se paie par n'importe quel moyen, ou à crédit (plafond vérifié, ADR-024). L'identifiant de la commande sert d'identifiant d'opération : une remise envoyée deux fois ne crée qu'une vente. Une ligne « sur mesure » est vendue comme « Vente au montant » avec son nom (ADR-069) ; les frais de livraison, comme le produit système `delivery_fee` « Frais de livraison » (un service, hors catalogue). Le ticket porte « Commande C-… » et « Avance, Espèces » ;
  - **annulation** par le propriétaire ou un gérant, avec un motif ; **l'avance est toujours rendue en entier** (sortie d'Argent par le moyen choisi) ; une commande remise ne s'annule pas : c'est sa vente qui s'annule ;
  - droits : `orders.read` (tous), `orders.manage` (propriétaire, gérant, vendeur : prendre, avance, étapes, remettre), `orders.cancel` (propriétaire, gérant) ;
  - **comptabilité** : le journal est un journal de recettes et de dépenses (ADR-046) : une avance y est une recette du jour où elle est reçue, répartie entre 701 et 706 comme les articles de la commande, une avance rendue la reprend ; la remise n'y ajoute que ce qui est payé ce jour-là. Le compte 4191 « Clients, avances et acomptes reçus » proposé par la note reste **à valider avec le comptable**, comme le compte des frais de livraison (706 pour l'instant).
- **Reporté (phase 2 et suivantes)** : modifier une commande après coup, réservation du stock, photo du modèle, mesures sur la fiche client, devis accepté → commande, commande et avance hors ligne, bouton « Commande » dans la caisse, « Annulée, avance à rendre plus tard », message « Votre commande est prête », ligne « Avances reçues, à livrer » des rapports, rappel des commandes prêtes non retirées sur l'Accueil (le seuil `order_ready_reminder_days`, 7 jours, est déjà en base et compté par `/orders/summary`).
- **Conséquences** : appliquer `20261123110000_orders` (après `20261123090000_open_price`) avant de déployer l'API. Un vendeur limité dans ses remises ne peut remettre une commande dont un prix convenu dépasse sa limite : le propriétaire ou un gérant la remet.

## ADR-073 — Abonnements d'un mois ou d'un an, renouvellement et factures, abonnement à vie

- **Statut** : **Proposée**, branche `admin-abonnements` (demande du propriétaire du 2026-11-23).
- **Contexte** : un abonnement payant n'avait pas de date de fin ; la plateforme changeait l'offre à la main après un paiement reçu (ADR-056), sans rien pour le renouveler ni pour réclamer un paiement.
- **Décision** :
  - une offre payante dure **1 mois**, ou **1 an** si la boutique le choisit (`subscriptions.period`, `current_period_end`) ; le prix d'un an est `plans.yearly_price`, ou douze mois quand il est vide ; une offre gratuite n'a pas de fin ;
  - **renouvellement manuel** : l'administrateur « prolonge » d'un mois ou d'un an depuis la fin de la période (paiement reçu), ce qui crée une facture payée ; accepter une demande ou changer l'offre démarre une période aujourd'hui, avec sa facture payée ;
  - **renouvellement automatique** (`auto_renew`, coché au départ ; le propriétaire ou l'administrateur l'arrête) : à la fin de la période, le passage quotidien crée une **facture à payer** et ouvre la période suivante, sans prélever d'argent ; la boutique voit la facture, le montant, la date limite, les numéros Wave et Orange Money et la référence `AB-…` ;
  - **suspension pour impayé** : si l'administrateur n'a pas marqué la facture payée après `platform_settings.subscription_grace_days` jours (15), la boutique est suspendue (`suspended_invoice_id`) ; marquer la facture payée, l'annuler ou accorder l'abonnement à vie la rouvre aussitôt, sauf autre facture en retard ;
  - sans renouvellement, la boutique repasse en **Gratuit** à la fin de la période ; rien n'est effacé ;
  - **abonnement à vie** : seul l'administrateur de la plateforme (ADR-039) l'accorde ou le retire, avec confirmation ; il n'a ni fin ni facture, et annule les factures en attente ; retiré, une période commence le jour même ;
  - chaque prolongation, facture émise, payée ou annulée, suspension et changement est inscrit au journal de la boutique (au nom de « Nagaw (plateforme) » ou du système) ;
  - admin : carte « Durée et factures » de la fiche boutique, page « Factures » (à encaisser, en retard d'abord), alerte du tableau de bord.
- **Conséquences** : migration `20261123130000_subscription_billing` ; les boutiques déjà payantes reçoivent une période d'un mois à compter de l'application. Le passage quotidien (`/cron/daily`) traite les abonnements avant les notifications. Aucun paiement en ligne : la plateforme confirme chaque paiement.

## ADR-074 — Archiver depuis l'administration : boutiques, comptes, données d'une boutique

- **Statut** : **Proposée**, branche `admin-abonnements` (demande du propriétaire du 2026-11-23).
- **Contexte** : l'administration pouvait suspendre une boutique, mais ni ranger une boutique fermée pour de bon, ni fermer un compte, ni faire le ménage dans les données d'une boutique sans y entrer et passer par chaque écran.
- **Décision** :
  - **archiver ne détruit rien** : ventes, factures et historique restent (comptabilité et loi) ; tout se restaure ; chaque action demande un motif et une confirmation, et s'inscrit au journal de la boutique au nom de « Nagaw (plateforme) » ;
  - **boutique archivée** (`organizations.status = 'archived'`, migration `20261123140000_archives`) : fermée à ses membres comme une boutique suspendue, absente des listes de l'administration sauf l'onglet « Archivées », plus de suspension ni de renouvellement ; l'archivage ferme l'accès ouvert de l'administrateur ; une boutique archivée se restaure avant d'être suspendue ;
  - **compte archivé** (`user_profiles.archived_at`) : l'API refuse toute requête de ce compte (`403 ACCOUNT_ARCHIVED`, vérifié par la garde d'authentification) et la connexion par numéro le dit ; ses boutiques et leurs données restent ; le compte de l'administration ne s'archive pas ; nouvelle page « Comptes » (recherche par numéro, e-mail ou nom, onglet « Archivés ») ;
  - **données d'une boutique** : produits, clients, fournisseurs, catégories (archiver, restaurer), ventes et factures émises (annuler), depuis la page « Données » de la fiche boutique. Elles ne s'ouvrent **qu'après être entré dans la boutique avec un motif** (ADR-040 : le contenu d'une boutique n'est jamais visible autrement, `403 SHOP_ACCESS_REQUIRED`). Chaque action passe par le service de la boutique, avec ses règles (stock rendu, avoir pour une facture), et ajoute au journal `platform.data_changed` avec le motif ;
  - « Vente au montant » et les frais de livraison (produits système) n'apparaissent pas.
- **Conséquences** : appliquer `20261123140000_archives` avant l'API. Une requête authentifiée lit désormais `user_profiles.archived_at` (clé primaire).

## ADR-075 — Ma vitrine : le catalogue en lien web, les commandes à confirmer, le paiement à la remise

- **Statut** : **Proposée**, livrée sur la branche `claude/ma-vitrine` (partie de `profils-affichage`) (demande du propriétaire du 2026-11-28 : « partager son catalogue sous forme de lien web sur statut, réseaux sociaux, où les clients peuvent consulter ses articles, services, faire une commande » ; choix du même jour : nom « Ma vitrine », paiement à la remise, pas de livraison). Dépend d'ADR-072 (Commandes, branche `profils-affichage`), à fusionner avant.
- **Contexte** : les commerçants montrent déjà leurs articles en photos sur leur statut WhatsApp, Instagram, Facebook ou TikTok, puis prennent les commandes à la main, dans les messages. Rien n'arrive dans Nagaw : pas de commande suivie, pas de stock qui baisse, pas de chiffre. Les Commandes (ADR-072) savent déjà suivre une vente promise et la remettre comme une vraie vente ; il leur manque une porte d'entrée pour le client.
- **Décision** :
  - **option éteinte au départ** pour toutes les boutiques : `organizations.storefront_enabled`, allumée seulement par le propriétaire ou un gérant dans Paramètres › Mon application › Ma vitrine, jamais par « Tout afficher » ni par les réponses à la création (comme ADR-072). Allumer Ma vitrine allume les Commandes, après un écran qui le dit. Éteinte, ou boutique suspendue ou archivée : la vitrine répond « Cette vitrine n'est pas disponible » (404), et les commandes déjà reçues restent à suivre dans l'application ;
  - **adresse** : `{domaine}/b/{adresse}`, l'adresse proposée d'après le nom de la boutique (`chez-aissatou`), modifiable : 3 à 40 caractères `a-z`, `0-9` et `-`, unique sur la plateforme, liste de mots réservés (`admin`, `api`, `naagaw`…). Les anciennes adresses restent dans `app.storefront_slugs` et redirigent vers la nouvelle, pour qu'un statut déjà publié ne mène jamais à une impasse. Un article a son lien `{domaine}/b/{adresse}/a/{article}`, d'après son nom, unique dans la boutique ;
  - **ce que la vitrine montre** : nom, logo, phrase de présentation (160 caractères), repère (« Marché Tilène, allée 4 »), horaires en texte libre, bouton WhatsApp (numéro de la boutique par défaut, modifiable). Puis les produits et services cochés « Sur ma vitrine » (`products.storefront_visible`, décoché au départ ; à l'allumage, l'écran propose « Tout montrer » ou « Choisir ») : photo, nom, catégorie, unité, prix de vente, courte description facultative (`products.storefront_description`, 300 caractères) ;
  - **disponibilité en mots, jamais en chiffres** : « Disponible », « Plus que quelques-uns » (stock compté au plus égal au seuil d'alerte du produit), « Épuisé » (non commandable). Un produit dont le stock n'est pas compté, et un service, sont « Disponible » ;
  - **prix** : affiché, ou « Prix sur demande » (`products.storefront_price_mode`). Un produit au prix tapé (ADR-069) est toujours « Prix sur demande » ; sa ligne arrive sans prix et le commerçant le fixe en acceptant ;
  - **jamais montré** : prix d'achat, marge, quantités en stock, code-barres, taux de taxe, membres, identifiants internes. La réponse publique est construite à partir d'une liste fermée de champs, et un test vérifie qu'aucun autre champ n'en sort ;
  - **commander sans compte, en trois étapes** : 1. « Ce que je veux » (panier, gardé dans le navigateur ; lecture et écriture protégées contre les erreurs, sans rien de vital) ; 2. « Quand je passe » : retrait à la boutique seulement, date (aujourd'hui à 30 jours, aujourd'hui par défaut) et heure facultative, une heure obligatoire pour un service (rendez-vous, ADR-072) ; 3. « Qui je suis » : prénom et nom, téléphone (drapeau et plan de numérotation, ADR-064), note facultative (300 caractères). « Envoyer ma commande » mène à « Commande envoyée ✓ — la boutique va la confirmer », avec le numéro `C-…`, « Prévenir la boutique sur WhatsApp » (message déjà écrit) et le lien de suivi ;
  - **paiement à la remise seulement** : la vitrine dit « Vous payez en venant chercher votre commande », avec les moyens que la boutique accepte (espèces, Wave, Orange Money…). Elle n'affiche aucun numéro de paiement et ne reçoit ni avance ni paiement. À la remise, tout se passe comme dans ADR-072 : vraie vente, ticket, stock qui baisse, tout moyen de paiement, ou crédit ;
  - **pas de livraison** : une commande de la vitrine est toujours `fulfilment = 'pickup'`, sans frais de livraison. La boutique peut toujours en convenir avec le client sur WhatsApp, hors de Nagaw ;
  - **le commerçant confirme** : nouvelle étape **« À confirmer »** (`to_confirm`), avant « Reçue ». Elle apparaît en tête de Commandes, sur le rond « Commandes » de l'Accueil (« 3 à confirmer ») et dans les notifications de l'application (ADR-036). Trois gestes :
    - « Accepter » (`orders.manage`) : la commande passe à « Reçue ». La personne est liée à un client existant (proposé si son téléphone est connu) ou devient un nouveau client ; un prix sur demande est fixé ici ;
    - « Autre jour » : nouvelle date proposée, puis « Accepter » ;
    - « Refuser » (`orders.cancel`), motif en pastilles : Épuisé, Fermé ce jour-là, Autre. C'est une annulation (ADR-072), sans avance à rendre.
  - Après chaque geste, « Prévenir sur WhatsApp » ouvre un message déjà écrit et modifiable vers le client. Rien n'est envoyé par Nagaw (ADR-015, ADR-017) ;
  - **suivi par le client** : `{domaine}/b/{adresse}/suivi/{jeton}`, un jeton aléatoire de 128 bits (seule son empreinte est en base). La page montre l'étape, le jour, les articles et le total, et le prénom seul. Pas de liste des commandes d'un téléphone ;
  - **partager** :
    - « Partager ma vitrine » ouvre le menu de partage du téléphone (lien et phrase) ;
    - « Image pour le statut » : une image verticale 1080 × 1920 (photo, nom, prix en grand, nom de la boutique, adresse courte), pour un article ou pour la vitrine (quatre articles), préparée à l'avance comme le ticket (ADR-063) pour que le partage s'ouvre tout de suite sur iPhone ;
    - un QR code à imprimer (PNG et PDF A6), dans une version suivante ;
    - chaque lien a son aperçu (image Open Graph : photo, nom, prix, boutique), dont l'adresse change avec la version de l'article, pour qu'un prix modifié ne reste pas figé dans le cache de WhatsApp ;
  - **chiffres pour le commerçant** : `app.storefront_daily_stats` (boutique, jour, visites, commandes envoyées, acceptées), sans cookie, sans adresse IP gardée. Une carte « Ma vitrine cette semaine » sur l'Accueil pour qui peut la gérer (`storefront.manage`) ;
  - **trouvable sur Google** : non au départ (`noindex`) ; « Être trouvée sur Google » dans les réglages ;
  - **droits** : `storefront.manage` (propriétaire, gérant : allumer, adresse, présentation, articles visibles, chiffres) ; accepter : `orders.manage` ; refuser : `orders.cancel`. Allumer, éteindre, changer d'adresse, accepter et refuser sont inscrits dans l'historique.
- **API** :
  - module `storefront` à part, **sans session ni `TenantGuard`** : la boutique est trouvée par le serveur d'après l'adresse, jamais d'après un identifiant envoyé par le client ;
  - `GET /api/v1/public/storefronts/{adresse}` (vitrine, articles, disponibilité), et la photo de chaque article visible et le logo ;
  - `POST /api/v1/public/storefronts/{adresse}/orders` `{ clientOperationId, lines[{ article, quantity, note }], dueOn, dueTime?, name, phone, note, website }` → `{ number, status: 'to_confirm', trackingUrl }`. Les prix et la disponibilité sont recalculés par le serveur (`packages/shared`), puis figés. Un article absent, caché ou épuisé refuse la commande avec un message par ligne. Au plus 30 lignes, avec des quantités bornées. Idempotent par `clientOperationId` ;
  - **contre les abus** : champ piège `website` (rempli : réponse identique, rien d'enregistré) ; limites par adresse IP et par téléphone sur une fenêtre glissante, comptées en base (`app.storefront_order_attempts`, purgée par le passage quotidien d'ADR-073, sans Redis ni processus permanent) ; au plus N commandes « À confirmer » par téléphone et par boutique. Les valeurs sont dans `platform_settings` (`storefront_max_orders_per_ip_hour` 10, `storefront_max_orders_per_phone_day` 5, `storefront_max_pending_per_phone` 3), jamais en dur ;
  - `GET /api/v1/public/storefronts/{adresse}/tracking/{jeton}` (suivi) et `POST …/visits` (compteur, sans corps) ;
  - côté boutique : `GET/PATCH /api/v1/storefront` (réglages) ; `POST /orders/{id}/accept`, `POST /orders/{id}/reschedule`, `POST /orders/{id}/decline`, tous idempotents.
- **Schéma** (nouvelle migration, après `20261123110000_orders`, rien de modifié dans les migrations existantes) :
  - `organizations` : `storefront_enabled`, `storefront_tagline`, `storefront_landmark`, `storefront_hours`, `storefront_whatsapp`, `storefront_indexable` ;
  - `app.storefront_slugs` (adresse unique, boutique, actuelle ou ancienne) ;
  - `products` : `storefront_visible`, `storefront_handle` (unique par boutique), `storefront_description`, `storefront_price_mode` ;
  - `orders` :
    - `source` (`counter` / `storefront`, `counter` par défaut) ;
    - statut `to_confirm` ajouté à la liste ;
    - `created_by` facultatif seulement pour `source = 'storefront'` ;
    - `customer_id` facultatif seulement en `to_confirm` ;
    - `requester_name` et `requester_phone`, toujours remplis pour `storefront` ;
    - `tracking_token_hash` ;
    - prix d'une ligne facultatif seulement en `to_confirm` ;
    - contrôle : `source = 'storefront'` ⇒ `fulfilment = 'pickup'`, et aucun paiement de commande tant qu'elle est `to_confirm` ;
  - `app.storefront_daily_stats`, `app.storefront_order_attempts` ; droits accordés au seul rôle `nagaw_api`, RLS active, comme ADR-072.
- **Web** : pages `/b/[adresse]`, `/b/[adresse]/a/[article]` et `/b/[adresse]/suivi/[jeton]`, rendues à l'avance et mises en cache (Cache Components, données dynamiques sous `<Suspense>`). Budget : premier écran utile en 3G, moins de 150 Ko avant les photos, photos redimensionnées. Charte V3 (ADR-063, ADR-066), en français seul (ADR-012), sans IA (ADR-007). Le pied de page « Vitrine créée avec Naagaw » mène au site public.
- **Données personnelles** : sous le formulaire, une phrase dit que le nom et le téléphone ne servent qu'à la boutique pour cette commande, avec un lien vers la page de confidentialité. Une commande refusée garde son motif, mais le nom et le téléphone sont effacés après `storefront_declined_retention_days` (90, en base), par le passage quotidien.
- **Tests** :
  - isolation : l'adresse d'une boutique ne rend jamais un article d'une autre ; un article caché, une boutique éteinte, suspendue ou archivée donnent 404 ; accepter ou refuser la commande d'une autre boutique donne 404 ;
  - fonctionnement : rejeu sans doublon, prix recalculés et écart refusé, champs interdits absents de la réponse publique, limites et champ piège ;
  - parcours de bout en bout à 360 px et 1280 px (voir, commander, accepter, remettre), axe-core sans violation sérieuse ni critique.
- **Non fait (versions suivantes)** : paiement en ligne et avance depuis la vitrine (prestataire à choisir par le propriétaire, ADR à part) ; livraison ; réservation du stock à l'acceptation (déjà reportée par ADR-072) ; compte client et historique de ses commandes ; vérification du téléphone par SMS ; catalogue WhatsApp Business ; codes promo ; avis ; vitrine commune à plusieurs boutiques.
- **Choix par défaut, à confirmer par le propriétaire** (questions restées ouvertes le 2026-11-28) :
  1. le pied de page « Vitrine créée avec Naagaw » est toujours présent, quelle que soit l'offre ;
  2. le domaine des liens est l'adresse du site (`SITE_URL`, `https://www.naagaw.com` en production) ;
  3. un vendeur accepte et propose un autre jour (`orders.manage`) ; seuls le propriétaire et le gérant refusent (`orders.cancel`).
- **Écarts à la mise en œuvre (2026-11-28)** :
  - la vitrine publique est gardée **une minute** par le site (`'use cache'`, `cacheLife`) au lieu d'être invalidée à chaque changement : l'API ne peut pas vider le cache du site ; un prix ou un stock changé se voit en moins d'une minute ;
  - les limites sont des compteurs à fenêtre glissante (`app.storefront_order_limits`, une ligne par clé, comme `phone_sign_in_failures`) : le rôle `nagaw_api` n'a le droit de supprimer dans aucune table ;
  - l'adresse du visiteur vient de `X-Forwarded-For` (réécrit par Vercel) ; le site la relaie à l'API derrière le secret partagé `STOREFRONT_RELAY_SECRET`, sans quoi toutes les commandes passées par le site compteraient pour une seule adresse ;
  - `GET /storefront` (chiffres et réglages) est lisible avec `orders.read` ; le changer et choisir les articles demandent `storefront.manage` ;
  - nouvelle catégorie de notifications « Commandes de la vitrine » (`orders`), reçue par défaut par le propriétaire, le gérant et le vendeur ;
  - **pas encore fait** : image pour le statut 1080 × 1920, QR code à imprimer, page par article (`/b/{adresse}/a/{article}`) et images Open Graph propres à chaque article (l'aperçu WhatsApp montre le nom et la présentation de la boutique) ; tests de bout en bout Playwright du parcours.
- **Conséquences** :
  - fusionner `profils-affichage` (ADR-072) avant ce lot, puis appliquer la nouvelle migration avant de déployer l'API ;
  - les pages `/b/…` sont publiques : vérifier les en-têtes de sécurité et que la vérification du bundle client (`check:bundle`) n'y trouve aucun secret ;
  - le site public et le guide peuvent présenter Ma vitrine **seulement une fois vérifiée en production** (règle « ne jamais annoncer une intégration non vérifiée »).

## ADR-076 — Nouvelle page de connexion, et connexion par empreinte (WebAuthn)

- **Statut** : **Proposée**, livrée sur la branche `claude/connexion-empreinte` (demandes du propriétaire du 2026-11-29 : « améliorer la présentation de la page de connexion, design d'abord », « tout tient sur l'écran, pas besoin de scroller », « splash screen à gauche sur ordinateur », « ajouter l'authentification par empreinte », « donner plus de valeur à Créer ma boutique » ; maquettes validées sur la toile « Connexion — maquettes »).
- **Décision — la page de connexion** :
  - **le code se tape au pavé partout** : sur un nouvel appareil, le numéro d'abord, seul (« Étape 1 sur 2 »), puis le code sur le pavé, qui part au quatrième chiffre (ADR-059). Rien n'est demandé à l'API entre les deux : on ne peut toujours pas savoir si un numéro a un compte (ADR-058) ;
  - **numéro connu** : « Bon retour », le numéro **à moitié masqué** (`+221 77 ••• •• 67`, `maskAccountPhone`), car le téléphone du comptoir peut être partagé ; « Code oublié ? » et « Autre numéro » sous le pavé ;
  - **tout tient sans défiler dans 360 × 640** (petit Android avec les barres du navigateur) : la page prend la hauteur visible (`min-h-dvh`), le pavé est collé en bas, ses touches font 54 px et 48 px sous 600 px de haut (jamais moins de 44 px, ADR-066). Le pavé de la caisse ne change pas ;
  - **code faux** : les points deviennent rouges et tremblent, le message de l'API (essais restants) s'affiche sous les points ; **trop d'essais** : un encadré « Trop d'essais » avec le message de l'API (durée du blocage, réglée dans `platform_settings`), à la place du pavé ;
  - **« Créer ma boutique »** devient une carte : « Gratuit pour commencer · prête en 3 étapes » (offre Gratuit d'ADR-054, création en trois étapes d'ADR-067). « Continuer » reste la seule action principale ;
  - **sur ordinateur** : l'écran est partagé, à gauche l'écran de démarrage de l'application (fond violet de la charte, icône du magasin, « Nagaw Business », l'accroche), à droite le formulaire. Toutes les pages du compte (inscription, code oublié…) prennent cette mise en page.
- **Décision — l'empreinte** :
  - **WebAuthn** (les « clés d'accès ») : le téléphone garde une clé débloquée par son capteur (empreinte, Face ID, Touch ID). **L'empreinte ne quitte jamais le téléphone** ; Nagaw ne garde que la partie publique de la clé et vérifie chaque signature avec `@simplewebauthn/server`. La clé est « résidente » (le téléphone la retrouve sans numéro) et la vérification de la personne est exigée (`userVerification: required`) ;
  - **activation** : proposée **une fois par appareil**, juste après une connexion par code (`/empreinte?suite=…`), ou depuis Paramètres › Compte › Empreinte. **Le code est retapé** et passe par le **même compteur et le même blocage** qu'une connexion (ADR-058) : l'empreinte ne permet jamais d'essayer des codes. Un téléphone sans capteur ne voit pas la proposition. « Plus tard » ne la refait pas sur cet appareil (cookie `nagaw_passkey_offer`) ;
  - **ouvrir la session** : l'API ouvre toujours la session Supabase avec le mot de passe du compte (ADR-058). Ce mot de passe dépend du code, que l'empreinte ne donne pas : à l'activation, l'API le garde **scellé** (AES-256-GCM, clé `PASSKEY_VAULT_KEY` connue de l'API seule) et ne l'ouvre qu'après une signature vérifiée ;
  - **défis** : un défi par cérémonie, utilisé **une seule fois** (marqué dans la même instruction), lié à la personne pour une activation, valable `passkey_challenge_seconds` (300 par défaut, en base). Un défi tenté par une autre personne n'est pas consommé ;
  - **compteur de signatures** : une clé dont le compteur recule est refusée (clé copiée) ;
  - **retrait** : la personne voit ses téléphones et en retire un (téléphone perdu) ; **un nouveau code donné par l'équipe (code oublié) retire toutes ses empreintes** ; une empreinte dont le mot de passe ne marche plus (code changé, clé du coffre changée, numéro changé) est retirée d'elle-même et la personne tape son code ;
  - **compte archivé** (ADR-074) : refusé aussi par empreinte ;
  - **sur la page de connexion** : la touche empreinte, à gauche du 0, n'apparaît que si cet appareil a une clé (cookie `nagaw_passkey`) ; sur l'écran du numéro, « Se connecter avec mon empreinte » sert à qui a changé de téléphone avec des clés synchronisées (Google, Apple). Les deux n'apparaissent que si le navigateur sait faire du WebAuthn et si l'API est configurée (`GET /auth/passkeys/config`) ;
  - **API** : `GET /auth/passkeys/config`, `POST /auth/passkeys/sign-in/options` et `POST /auth/passkeys/sign-in` (publics) ; `GET /auth/passkeys`, `POST /auth/passkeys/registration/options`, `POST /auth/passkeys/registration`, `POST /auth/passkeys/:id/remove` (session) ; historique `passkey.added`, `passkey.removed`.
- **Schéma** : `20261129100000_passkeys` : `app.passkeys` (clé publique, compteur, numéro, mot de passe scellé, retrait avec motif), `app.passkey_challenges`, `platform_settings.passkey_challenge_seconds` ; droits au seul rôle `nagaw_api`, RLS active, aucune suppression (les retraits sont datés).
- **Limites** :
  - **non vérifié sur de vrais téléphones ni contre le vrai Supabase** : les tests utilisent un faux téléphone (`test/support/webauthn.ts`) et le faux Supabase Auth d'ADR-058. À essayer sur une préversion, sur Android (Chrome) et iPhone (Safari), avant de l'annoncer ;
  - **la clé du coffre** : qui aurait à la fois la base et `PASSKEY_VAULT_KEY` pourrait ouvrir les comptes qui ont une empreinte. L'API a déjà la clé secrète Supabase, qui permet autant ; la clé du coffre est donc à traiter comme elle (Sensitive, jamais dans les logs). La changer retire toutes les empreintes à leur prochaine utilisation ;
  - **clés orphelines** : si le code est faux après que le téléphone a créé sa clé, le téléphone garde une clé que Nagaw ne connaît pas. Elle ne sert à rien ; la personne peut l'effacer dans les réglages du téléphone ;
  - Safari peut refuser la demande d'empreinte quand elle n'est pas lancée par un toucher : la touche empreinte lance la demande au toucher, l'activation au quatrième chiffre ;
  - l'icône de l'application (`icon.svg`, `#6d28d9`) n'a pas encore le violet de la charte (`#4F3FD1`) de l'écran de démarrage : à aligner dans un lot à part.
- **Conséquences** :
  - appliquer la migration **avant** de déployer l'API ;
  - sur le projet Vercel de l'API : `PASSKEY_VAULT_KEY` (32 octets en base64, `openssl rand -base64 32`, type Sensitive), `WEBAUTHN_RP_ID` (`www.naagaw.com`) et `WEBAUTHN_ORIGINS` (`https://www.naagaw.com`, plus l'adresse d'une préversion pour l'essayer). Sans les trois, l'empreinte reste éteinte et la connexion par code marche comme avant ;
  - une préversion a sa propre adresse : une clé faite sur une préversion ne sert pas en production.

## ADR-077 — Se reconnecter après 15 minutes hors de l'application, et l'empreinte qui s'ouvre seule

- **Statut** : **Proposée**, livrée sur la branche `claude/session-empreinte` (demande du propriétaire du 2026-11-30 : « quand on a déjà activé, afficher directement l'écran pour scanner l'empreinte. Si on sort de l'application pendant 15 mn, on doit nous demander de se logger encore »).
- **Contexte** : le téléphone du comptoir reste souvent posé dans la boutique. Une session ouverte pendant des jours laisse les ventes, la caisse et les chiffres à quiconque le prend. L'empreinte (ADR-076) rend la reconnexion rapide, à condition qu'elle s'ouvre sans détour : le navigateur montrait d'abord sa liste de clés d'accès et « Continuer ».
- **Décision — se reconnecter après un temps hors de l'application** :
  - **délai en base** : `platform_settings.session_idle_minutes`, 15 par défaut, entre 1 et 1 440 (migration `20261130090000_session_idle`), lu par `GET /api/v1/auth/session-policy` (public : un réglage, rien d'un compte) ;
  - **le dernier usage** est noté par le navigateur dans le cookie `nagaw_seen` : à chaque requête vers le site (le proxy), à chaque toucher ou touche (au plus toutes les 30 s), chaque minute tant que l'application est affichée, et quand on la quitte. Le délai est donné à la page par le cookie `nagaw_idle` ;
  - **au retour après le délai** : le proxy ferme la session (`signOut` local, jeton de rafraîchissement révoqué) et renvoie `/espace` et `/caisse` vers `/connexion?next=…` ; la page, restée en mémoire ou servie par le service worker, fait la même vérification et recharge vers la connexion. L'écran « Bon retour » demande alors le code, ou ouvre l'empreinte ;
  - **une session expirée, jamais une déconnexion** : la caisse garde ce qui attend et le renvoie après la reconnexion (ADR-020, ADR-061). **Hors ligne, rien n'est demandé** : la caisse continue de vendre et la vérification se fait à la prochaine connexion ;
  - **sans session**, le cookie `nagaw_seen` est effacé, pour qu'une nouvelle connexion n'hérite pas de l'heure de l'ancienne ;
  - **API injoignable** : le délai par défaut de la migration (15 min) s'applique, pour qu'un téléphone ne reste jamais ouvert plus longtemps ;
  - c'est un **verrou de commodité**, comme celui du téléphone : le cookie est lisible par la page, et l'API vérifie toujours chaque jeton.
- **Décision — l'empreinte s'ouvre seule** :
  - sur l'écran « Bon retour » d'un téléphone qui a une clé, le site nomme cette clé au navigateur (`allowCredentials`, d'après le cookie `nagaw_passkey`) : le capteur s'ouvre **directement**, sans la liste des clés ni « Continuer ». Rien ne change côté API, qui vérifie la signature d'après la clé enregistrée ;
  - le capteur est **lancé à l'affichage de l'écran**, une fois. Safari refuse de le lancer sans toucher : la touche empreinte du pavé reste alors là, sans message d'erreur ;
  - le défi de la touche empreinte est préparé **avant le toucher** (renouvelé toutes les 4 minutes et après chaque essai) : les téléphones n'ouvrent le capteur que juste après un toucher, et un aller-retour au serveur entre les deux les faisait refuser. Le bouton de l'écran du numéro, vu par tous, demande son défi au toucher, pour ne pas créer un défi en base à chaque visite.
- **Tests** : `phone-auth.integration-spec.ts` (délai en base, modifié, borné) ; `routes.integration-spec.ts` (route publique) ; `idle.test.ts` (délai dépassé ou non, moment absent ou illisible).
- **Conséquences** : appliquer la migration avant de déployer l'API. Les défis d'empreinte expirés ne sont pas encore effacés de `passkey_challenges` : un nettoyage par le passage quotidien est à prévoir.

## ADR-078 — Scanner pour ajouter un produit, ajouter un code inconnu depuis la caisse, créer un code et imprimer ses étiquettes

- **Statut** : **Proposée**, livrée sur la branche `feat/barcode-scan` (demande du propriétaire du 2026-12-01 : « en ajoutant un produit on peut scanner directement son code-barres ; en vendant on peut aussi scanner son code-barres pour l'ajouter au panier ; si pas de correspondance on ouvre le formulaire d'ajout et on génère un code »).
- **Contexte** : la caisse lit déjà les codes (ADR-068) mais un code inconnu ne menait nulle part ; le champ « Code-barres » du produit se tapait à la main ; un produit sans code (vrac, fait maison, produit local) ne pouvait pas être scanné.
- **Décision** :
  - **ajouter un produit** : le champ « Code-barres » (produit et unité de vente) a « Scanner » (la même caméra qu'à la caisse, fermée au premier code lu) et « Créer un code » ; un code déjà porté par un produit est refusé par l'API (`BARCODE_TAKEN`), comme avant ;
  - **code inconnu à la caisse** : pour le propriétaire et les gérants (`catalog.manage`), « Ajouter ce produit » ouvre « Nouveau produit » avec **le code lu** (jamais un autre), le nom, le prix et l'unité ; le produit est créé sur le serveur (`POST /caisse/produit` → `POST /api/v1/products`, la caisse demande déjà internet, ADR-057), gardé sur le téléphone et mis au panier. Son stock n'est pas suivi : il se compte ensuite depuis sa page. Un lecteur branché qui tape 8 à 14 chiffres inconnus suivis d'« Entrée » ouvre le même panneau. Pour un vendeur, le message demande d'appeler le gérant : les vendeurs ne gèrent pas le catalogue (ADR-036) ;
  - **code créé par la boutique** : un **EAN-13 au préfixe 20**, réservé par GS1 à l'usage interne d'un magasin (aucun fabricant ne l'emploie), suivi de 10 chiffres **aléatoires** et du chiffre de contrôle. Il ne contient **rien du produit** : un nouveau nom ou prix ne rend jamais une étiquette fausse. 10 milliards de codes par boutique : une collision est négligeable et l'index unique de la base la refuse (`BARCODE_TAKEN`), sans compteur ni migration ;
  - **un même produit, deux écritures** : un lecteur peut donner une boîte en UPC-A (12 chiffres) ou en EAN-13 (les mêmes après un 0) ; la caisse compare les deux sous la forme EAN-13 (`canonicalBarcode`), et un code scanné est enregistré sous cette forme ;
  - **étiquettes** : « Imprimer des étiquettes » sur la page d'un produit qui a un code : planche A4 de 24 étiquettes de 70 × 37 mm (le code seul, sans nom ni prix : un changement ne rend aucune étiquette fausse), par l'impression du système ou « Enregistrer en PDF ». Un EAN-13 valide est dessiné en EAN-13, tout autre code (lettres, tirets) en Code 128 ; dessin en SVG par l'application, sans dépendance ;
  - **écarté pour l'instant** : une table `product_barcodes` (le code du produit et ceux de ses unités de vente, ADR-038, couvrent déjà plusieurs codes et le carton) ; un produit créé par un vendeur « à valider » par le gérant (nouveau statut, droits et écran de validation : décision à part) ; l'impression directe sur imprimante Bluetooth (ADR-022) ; les codes à poids variable des balances.
- **Tests** : `barcodes.spec.ts` (chiffre de contrôle sur des codes publiés, UPC-A et EAN-13, codes créés valides au préfixe 20, tirage sans biais) ; `barcode-bars.test.ts` (barres EAN-13 et Code 128 comparées à un encodeur indépendant, python-barcode) ; `barcode.test.ts` (UPC-A lu, EAN-13 gardé, et l'inverse).
- **Conséquences** : aucune migration ni changement d'API ; nouvelle route web `POST /caisse/produit`, qui passe par l'API (droits, offre, unicité vérifiés par le serveur).

## ADR-079 — Un code lu n'entre qu'une fois au panier, au prix actuel

- **Date** : 2026-12-01
- **Statut** : accepté (propriétaire)
- **Contexte** : la caméra voit une boîte plusieurs fois et un vendeur peut viser deux fois le même article : le panier recevait des doublons. Un produit à prix tapé (ADR-069) ouvrait la saisie du prix à chaque scan, ce qui casse l'enchaînement des scans. Et le vendeur ne voyait pas clairement que le code avait été lu.
- **Décision** :
  - un code lu (caméra ou lecteur branché) dont le produit, dans la même unité, est **déjà au panier n'ajoute rien** : « … est déjà dans le panier. Changez la quantité dans le panier. ». La quantité se change dans le panier (+ / −). Remplace, pour le scan, le « deux lectures, deux bouteilles » d'ADR-068 ; le toucher d'un produit dans la liste ajoute toujours 1 ;
  - un produit à prix tapé scanné entre au panier **au prix actuel de sa fiche**, sans ouvrir la saisie ; le vendeur le change dans le panier s'il le souhaite. Sans prix sur la fiche, le panier affiche « Prix à taper » ;
  - code pris : le **cadre de visée passe au vert avec une coche** pendant 1,5 s, avec le message (vert, avec une coche), **un bip aigu et une courte vibration** ; code inconnu : deux bips graves et une vibration plus longue. Le son est fait par le téléphone (Web Audio), sans fichier à charger, et marche hors ligne ; il démarre au toucher qui ouvre le scanner (les téléphones l’exigent), sinon seule la vibration reste.
- **Conséquences** : aucune migration ni changement d'API ; scanner 3 articles identiques demande de mettre la quantité à 3 dans le panier.

## ADR-080 — Les factures payées comptent dans le chiffre d'affaires

- **Date** : 2026-12-01
- **Statut** : accepté (propriétaire). Modifie ADR-071 (« ventes de la caisse seulement »).
- **Contexte** : une boutique qui facture (traiteur, décoration, prestations) enregistre une facture payée et ne la voit ni à l'Accueil ni dans les Statistiques : le chiffre d'affaires ne comptait que les ventes de la caisse, alors que la trésorerie et la comptabilité comptaient déjà le paiement.
- **Décision** :
  - le **chiffre d'affaires** (Accueil, Statistiques, comparaison des boutiques) ajoute aux ventes les **paiements de factures**, **au jour de chaque paiement** (`paid_on`), comme la trésorerie ; un paiement partiel compte pour son montant ;
  - les paiements **recopiés d'une vente** (`from_sale`) ne comptent pas : la vente est déjà là, jamais deux fois ;
  - la part produits / services d'un paiement suit les lignes de sa facture, une ligne libre comptant comme un service (ADR-046) ;
  - restent aux **ventes de la caisse seules** : le nombre de ventes, le panier moyen, les ventes par moyen de paiement, les produits les plus vendus et les produits sans vente ; la marge dit la part du chiffre d'affaires qu'elle couvre (les factures n'ont pas de prix d'achat figé) ;
  - `StatsSummaryDto` gagne `salesRevenue` (ventes seules) et `invoices { count, amount }` ; l'Accueil affiche « · N facture(s) payée(s) » à côté du nombre de ventes, les Statistiques « Dont factures payées (N) ».
- **Conséquences** : aucune migration ; le chiffre d'affaires d'une période passée augmente des factures payées dans cette période ; un avoir n'annule pas un paiement déjà reçu (même règle que la trésorerie).

## ADR-081 — Annonces de la plateforme sur la page de connexion (ordinateur)

- **Date** : 2026-12-04
- **Statut** : demandé par le propriétaire, **à valider** sur une préversion.
- **Contexte** : le propriétaire veut afficher des publicités à gauche de l'écran de connexion sur ordinateur, là où s'affiche la présentation Nagaw en violet (ADR-064, ADR-076).
- **Décision** :
  - ce sont les **annonces de la plateforme** (offres, partenaires, nouveautés), écrites dans l'administration (`/admin/annonces`) : **aucune régie ni script tiers** sur la page où l'on tape son code (pas de risque de capture du code, CSP inchangée, pas de bandeau de consentement) ;
  - elles **remplacent la présentation Nagaw dans le panneau violet**, une à la fois, **sans étiquette ni bouton pause** (demande du propriétaire, 2026-12-04) ; sans annonce affichée aujourd'hui (ou si l'API ne répond pas), la présentation revient ; le formulaire n'attend jamais les annonces (`Suspense`, cache d'une minute) ;
  - une annonce : titre (80), texte (200), image facultative (redimensionnée sur l'appareil, 512 Ko au plus, même contrôle que les photos de produits), bouton facultatif vers une adresse **https uniquement**, ouvert dans un nouvel onglet (`noopener noreferrer sponsored`), premier et dernier jour (inclus, UTC, l'heure de Dakar), en ligne ou non, ordre ;
  - défilement selon `platform_settings.login_ad_rotation_seconds` (8 s), au plus `login_ad_max_shown` (5) annonces ; points pour choisir, arrêt au survol et au focus (WCAG 2.2.2), la présentation Nagaw aussi, aucun défilement automatique si l'appareil demande moins de mouvement ;
  - tables `app.login_ads` et `app.login_ad_images`, rien n'est supprimé : une annonce s'**archive**, une image se détache (comme les logos, ADR-044) ; chaque changement est inscrit au journal d'audit (`login_ad.*`, sans boutique) ;
  - routes publiques `GET /public/login-ads` (seulement ce qu'un visiteur voit) et `GET /public/login-ads/:id/image` (seulement pour une annonce affichée) ; routes `admin/login-ads` réservées à l'administration de la plateforme ;
  - rien sur téléphone : le panneau y reste caché et ses images, en chargement différé, ne sont pas téléchargées.
- **Conséquences** : une migration ; une annonce ajoutée apparaît à la connexion dans la minute (cache) ; pas de statistiques de vues ni de clics (à décider : compter les clics demanderait une route de redirection et une politique de données).

## ADR-082 — Ventes d'un mois et rapport PDF du mois à partager

- **Date** : 2026-12-05
- **Statut** : demandé par le propriétaire, **à valider** sur une préversion.
- **Contexte** : le propriétaire veut filtrer les ventes par mois et partager le rapport PDF des ventes de chaque mois par WhatsApp, e-mail, etc. Il n'existait que les PDF des factures et devis (ADR-026) et les exports CSV de la comptabilité (ADR-028).
- **Décision** :
  - **Ventes** : « Ce mois » à côté de « Aujourd'hui », « Hier » et « Toutes », et « Autre mois » (les 24 derniers mois) ; `?mois=AAAA-MM` ; le mois est celui du fuseau de la boutique ; la vue du mois montre le total, les moyens de paiement et la liste (date et heure de chaque ticket). Un vendeur ne voit que ses ventes du mois, comme pour un jour (ADR-036). API : `month` sur `GET /sales` et `GET /sales/summary`, exclusif de `day` et `all` ; `SalesDaySummaryDto.month`.
  - **Rapport du mois** : `GET /stats/report/pdf?month=AAAA-MM` (`stats.read`, jamais pour un vendeur), PDF A4 fait par l'API avec `pdf-lib`, aux couleurs et avec le logo de la boutique : l'essentiel (chiffre d'affaires, nombre de ventes, factures payées, panier moyen, marge brute, dépenses, taxes, remises), les moyens de paiement, les plus vendus, les ventes jour par jour. Mêmes chiffres que la page Statistiques (`StatsService.summary`, ADR-027, ADR-080) : aucun calcul à part.
  - **Partage** : bouton « Envoyer le rapport du mois » dans la vue du mois des Ventes et dans Statistiques pour « Ce mois » et « Mois dernier » ; il passe le fichier à la **feuille de partage du téléphone** (WhatsApp, e-mail, Bluetooth…) comme « Envoyer le PDF » des factures ; sans partage de fichiers (ordinateur), le PDF s'ouvre pour être enregistré ou joint. Route web `/espace/ventes/rapport?mois=` (jeton de l'utilisateur, boutique ouverte).
  - **Pas d'envoi par le serveur** (ni e-mail ni WhatsApp Business) : il faudrait un prestataire, des secrets et une politique de données à décider par le propriétaire.
- **Conséquences** : aucune migration ; le rapport du mois en cours est provisoire (« Édité le … ») ; `pdf.ts` expose ses outils de dessin (`Writer`, `wrap`, `drawFooters`) au rapport.
- **Problèmes connus / non fait** : pas d'envoi automatique en fin de mois ; police standard (les caractères hors alphabet latin s'impriment « ? », comme les factures) ; non essayé sur un vrai téléphone depuis le poste de développement.

## ADR-083 — Site public en noir et or

- **Date** : 2026-12-22
- **Statut** : demandé par le propriétaire, **à valider** sur une préversion.
- **Contexte** : Nagaw devient un outil par métier, avec une identité noir et or choisie par le propriétaire. La refonte commence par le site public ; l'application suivra écran par écran.
- **Décision** :
  - **La nouvelle identité est limitée au site** : la classe `.site` (`globals.css`) redéfinit les couleurs et la police (Figtree) dans son contenu seulement. L'application garde Nunito et ses couleurs jusqu'à sa propre refonte.
  - **L'or ne porte que du texte noir** (10:1) ; jamais de texte or sur blanc (1,9:1). Sur blanc, la fin d'un titre est en noir sur un trait d'or ; sur noir, elle est en or.
  - **Figtree est dans le dépôt** (`src/assets/fonts`, licence OFL, 20 Ko) : aucun appel à Google pour elle.
  - **La vente sans internet n'est plus promise** (suspendue, ADR-057) : retirée de l'accueil, des descriptions pour les moteurs, de l'image de partage, du manifeste et du panneau de connexion.
  - **Métiers** : Commerce, Couture, Beauté, Quincaillerie et Téléphonie sont présentés avec ce que l'application fait déjà ; Restaurant, École et Pharmacie sont « En préparation ».
- **Conséquences** : aucune migration ; l'accueil, les guides, les conditions et la confidentialité partagent l'en-tête et le pied noirs ; deux identités cohabitent (site, application) jusqu'à la refonte de l'application.

## ADR-084 — La vision par métier sur le site, avec un exemple pour chacun

- **Date** : 2026-12-22
- **Statut** : demandé par le propriétaire, **à valider** sur une préversion.
- **Contexte** : le site doit présenter la nouvelle vision (une base commune, des outils par métier) et montrer l'application dans chaque métier, avec des illustrations. Les écrans par métier sont dessinés, pas développés.
- **Décision** :
  - une section « Une seule application, tous les métiers » et huit cartes sur l'accueil ; une page par métier, `/metiers/<métier>` : illustration, exemple d'une journée en quatre écrans, « Dès aujourd'hui », « En préparation » ;
  - **ce qui est livré et ce qui est dessiné ne se mélangent jamais** (`content/trades.ts` : `today`, `next`, `example`) ; les écrans portent « Aperçu de la nouvelle application, en préparation » et les noms et montants sont dits exemples ;
  - un métier pas encore ouvert (Restaurant, École, Pharmacie) ne propose pas de créer une boutique, mais d'écrire à l'équipe ;
  - illustrations dessinées pour Nagaw (`public/illustrations/metiers`, SVG de 5 à 10 Ko) : aucun droit à payer, aucune personne réelle ;
  - **une photo libre par métier** (Unsplash, usage commercial permis), dans l'hexagone du logo : des gestes et des objets, **aucun visage reconnaissable, aucun enfant**, puisque la licence ne garantit pas l'accord des personnes. Lue par le serveur (`images.remotePatterns`) : le visiteur ne contacte pas Unsplash.
- **Conséquences** : quand une fonction est livrée, la passer de `next` à `today` ; quand un écran change, remplacer son image dans `public/screens/2026-12-22/apercu`.

## ADR-085 — La nouvelle application, métier par métier, au choix de la boutique

- **Date** : 2026-12-23
- **Statut** : demandé par le propriétaire (« maquettes au pixel près, composants customisés, domaine par domaine »), **à valider** sur une préversion.
- **Contexte** : les écrans par métier sont dessinés (ADR-084). Il faut les livrer un par un, sans changer d'un coup l'outil de travail des boutiques qui vendent déjà.
- **Décision** :
  - la boutique porte un **métier** (`organizations.trade`, vide au départ) et **ce qu'elle fait** (`activity`, 40 lettres, sous son nom). **Sans métier, rien ne change** ; le propriétaire ou un gérant choisit dans Paramètres, « Mon application », et peut revenir en arrière. Les données sont les mêmes ;
  - le serveur n'accepte que les métiers **livrés** (`OPEN_TRADES`, « Commerce » pour commencer) : jamais une application vide ;
  - **un seul moteur de caisse** : `Checkout` garde le panier, les prix, les droits, le stock et les paiements ; `TradeCheckout` n'est qu'une présentation. Aucune règle de vente n'existe en double ;
  - l'accueil devient un **lanceur d'outils** : chaque outil en un toucher, une recherche (outils, produits, clients), et deux lignes de ce qui presse. Le tableau de bord d'avant reste dans « Rapports » ;
  - un cadre propre au métier (barre noire, « Retour », les neuf points vers les outils) remplace la barre du bas et la colonne. Les autres pages gardent leur contenu et prennent les couleurs par les jetons (`.metier`) ;
  - thème clair seulement, comme la maquette.
- **Écarts voulus avec la maquette** : « Taper un montant », « Modifier » le panier, « Plusieurs moyens », « Ventes de ce téléphone » et « Envoyer en photo ou en PDF » sont ajoutés, car la caisse les offre déjà ; « Ajouté à votre liste de courses » n'est pas écrit, car cette liste n'existe pas ; la recherche de la caisse sur ordinateur cherche un produit, pas « partout » ; les produits et les rayons restent par ordre alphabétique.
- **Conséquences** : la migration `20261223124425_shop_trade.sql` passe **avant** l'API. Un nouveau métier : ses couleurs dans `globals.css`, ses outils dans `components/trade/tools.ts`, ses écrans, puis son nom dans `OPEN_TRADES`.

## ADR-086 — `legacy` en production, `main` pour la nouvelle version

- **Date** : 2026-12-23
- **Statut** : décidé par le propriétaire.
- **Contexte** : la nouvelle application se construit métier par métier (ADR-085), pendant que des boutiques travaillent avec l'actuelle.
- **Décision** : `legacy` part de l'application actuelle et sert la production ; elle ne reçoit que des corrections. Chaque incrément de la nouvelle version passe par une PR, **fusionnée dans `main` une fois la CI verte** : le propriétaire l'autorise d'avance, et un automate s'en charge (`auto-merge.yml`). Vercel ne déploie jamais `main` (`apps/*/vercel.json`). La mise en production de la nouvelle version, elle, reste soumise à son accord.
- **Conséquences** : la surveillance (`smoke.yml`) suit `legacy` ; une correction de `legacy` est reportée dans `main` ; les migrations restent additives, la base étant commune ; le jour du lancement, la production revient sur `main`.

## ADR-087 — Couture : l'atelier par-dessus les commandes

- **Statut** : **Proposée**, branche `claude/metier-couture` (demande du propriétaire du 2026-12-24, maquettes « Couture 1 » à « Couture 4 », commandes sur ordinateur et planche de composants).
- **Contexte** : un atelier vit de commandes, avec une avance, une date et un reste à payer. Les commandes (ADR-072) font déjà tout cela, avec l'argent, le ticket et la comptabilité justes. Il manque les mesures, l'avancement de la couture, l'essayage et le tissu.
- **Options** : (a) des tables propres à la couture, avec leurs paiements : deux façons de compter le même argent, à tenir justes toutes les deux ; (b) **enrichir les commandes** ; (c) tout écrire dans la note de l'article : rien à construire, rien à retrouver.
- **Décision** : (b).
  - **Mesures** (`app.customer_measurements`) : une ligne à chaque prise, jamais modifiée. Une commande garde (`orders.measurement_id`) celles avec lesquelles elle est cousue ; une clé étrangère garantit que ce sont celles de son client. En centimètres, au demi près, dix mesures connues (`MEASURES`). Le journal dit que quelqu'un a été mesuré, jamais les chiffres : ce sont des données personnelles.
  - **Étapes** Mesures, Coupe, Couture, Prêt : elles se lisent du statut existant (`received`, `in_preparation`, `ready`) et de `orders.workshop_step` (`cutting` ou `sewing`), lu seulement « En préparation ». Pas de second état à tenir d'accord, et l'API déjà en production peut écrire ces commandes sans le savoir. Chaque passage est noté avec son auteur (`app.order_events`, en ajout seul).
  - **Essayage** : `fitting_on`, `fitting_time`, facultatifs. **Tissu** : dans la ligne de commande (`fabric` : nom, couleur parmi dix, mètres, apporté par le client ou de l'atelier).
  - **Une tenue par commande** dans le formulaire : chaque tenue a sa propre étape.
  - Un atelier prend toujours des commandes (`alwaysTakesOrders`) : l'option de l'ADR-072 ne s'affiche pas pour lui.
  - Droits : lire les mesures `customers.read` ; mesurer, changer d'étape et fixer un essayage `orders.manage`.
- **Conséquences** : appliquer `20261224092311_workshop` (uniquement des ajouts) **avant** de déployer l'API. Le tissu de l'atelier n'est pas encore sorti du stock : le noter ne change pas les quantités.
- **Reporté** : photos du modèle, lien de suivi pour le client (aujourd'hui un message WhatsApp prêt à envoyer), tissu pris dans le stock, couturier attribué à une tenue, prix par couturier.

## ADR-088 — Couture complète : tissu du stock, photos, lien de suivi

- **Statut** : **Proposée**, branche `claude/couture-complete` (demande du propriétaire du 2026-12-24, « finis couture »).
- **Contexte** : l'ADR-087 reportait quatre points visibles sur la maquette ou attendus d'un atelier : le tissu de l'atelier restait dans le stock une fois cousu, les photos du modèle, la page où le client suit sa tenue, et « Imprimer ».
- **Décision** :
  - **Tissu** : la ligne de commande peut désigner un produit de la boutique et un nombre de mètres. Il sort du stock **à la coupe** (ou à la remise si la coupe a été sautée), une seule fois, par un mouvement « correction » qui porte le numéro de commande ; revenir à « Mesures » le remet. Une commande annulée après la coupe ne le rend pas : un tissu coupé n'est plus un métrage, la boutique corrige s'il reste utilisable. Pas de nouvelle sorte de mouvement, donc rien à changer dans la base ni dans les rapports. Manquer de tissu avertit, sans empêcher : on rachète souvent après la commande.
  - **Photos** (`app.order_photos`) : quatre par commande, réduites sur le téléphone, 512 Ko au plus, lues seulement par les membres. Une photo retirée perd son image et garde sa ligne : l'API ne supprime rien nulle part.
  - **Suivi** (`/suivi/<jeton>`, `GET /public/orders/:token`) : sans compte, trouvé par un jeton de 160 bits dont seule l'empreinte est en base, comme pour la vitrine (ADR-075). La page dit le prénom, la tenue, l'étape, l'essayage, la date et le reste à payer ; jamais le nom complet, le téléphone, les notes, les photos ni le motif d'annulation. Le lien part avec le message « Prévenir ». Il s'ouvre pour quiconque le possède : c'est écrit dans le contrat, et c'est pourquoi la page dit si peu.
  - **Imprimer** : les quatre colonnes, par l'impression du navigateur.
- **Conséquences** : appliquer `20261224110000_order_photos` avant de déployer l'API. Les commandes prises avant n'ont pas de lien.
- **Reporté** : couturier attribué à une tenue et prix par couturier, à voir avec les commissions de Beauté.

## ADR-089 — Beauté : l'agenda par-dessus les commandes

- **Statut** : **Proposée**, branche `claude/metier-beaute` (demande du propriétaire du 2026-12-24, maquettes « Beauté 1 » à « Beauté 4 » et planche de composants).
- **Contexte** : un salon vit d'heures prises, de coiffeuses payées en partie à la prestation, et de clientes à faire revenir. Les commandes (ADR-072) portent déjà une cliente, une date, une heure, une avance et un ticket.
- **Options** : (a) des tables de rendez-vous avec leurs paiements : le même argent compté à deux endroits ; (b) **un rendez-vous est une commande** avec une heure, une durée et une personne ; (c) un agenda externe : ni argent, ni parts, ni habitudes.
- **Décision** : (b).
  - **Étapes** Prévu, Arrivée, En cours, Payé : lues du statut existant et de `orders.arrived_at`. « Payé » vient de l'encaissement, jamais d'un toucher.
  - **Équipe** (`app.staff`) : celles qui servent, sans compte ni téléphone. Quelqu'un qui part est archivé, ses rendez-vous gardent son nom. Les comptes de l'application s'appellent « Accès » dans ce métier.
  - **Une personne ne sert pas deux clientes à la même heure** : vérifié par l'API sous verrou de la personne (`SLOT_TAKEN`). Sans coiffeuse choisie, rien n'est bloqué. L'écran grise les heures prises, l'API a le dernier mot.
  - **Part** : en points de base sur les prestations, jamais sur les produits vendus ; figée à l'encaissement (`commission_*`). La lire demande `treasury.read` ; un vendeur ne la voit nulle part. Une vente annulée ne rapporte rien.
  - **Visites** : les jours d'achat déjà enregistrés, à la caisse ou sur rendez-vous. Aucun compteur à tenir. Après trois visites, le rythme propre à la cliente remplace celui du salon ; dépassé et sans rendez-vous à venir, elle apparaît dans « Rappels ». La carte de fidélité se lit des mêmes visites.
  - **Prochain passage** : proposé dans un message WhatsApp que la boutique envoie elle-même ; rien n'est réservé avant l'accord de la cliente.
  - Horaires, semaines avant rappel et carte : réglés par le salon (`app.salon_settings`). Durée d'une prestation dans sa fiche (`products.duration_minutes`), teinte dans la ligne de commande.
- **Conséquences** : appliquer `20261224120000_salon` (uniquement des ajouts) **avant** de déployer l'API. L'outil « Forfaits » de la maquette est remplacé par « Fidélité ».
- **Reporté** : forfaits payés d'avance (de l'argent dû en prestations, donc une dette à comptabiliser), rendez-vous pris par la cliente depuis la vitrine, jours de repos de chacune, versement d'une part en un toucher (aujourd'hui, une dépense).

## ADR-090 — Quincaillerie : un chantier va du devis au camion

- **Statut** : **Proposée**, branche `claude/metier-quincaillerie` (demande du propriétaire du 2026-12-24, maquettes « Quincaillerie » et planche de composants).
- **Contexte** : une quincaillerie vend des chantiers : on calcule des quantités, on fait un devis, on livre en plusieurs camions, on est payé à la fin ou en avances. Les devis (ADR-023) menaient seulement à une facture ; les commandes (ADR-072) sortaient tout le stock d'un coup, à la remise.
- **Options** : (a) une table « chantier » avec ses lignes et ses paiements : le même argent et le même stock à deux endroits ; (b) **un chantier est un devis, puis une commande, livrée en plusieurs fois** ; (c) des ventes séparées par camion : plus de total ni de reste à livrer.
- **Décision** : (b).
  - **Étapes** Devis, Accepté, Livré, Payé : lues du devis et du statut de la commande. « Payé » vient de l'encaissement, jamais d'un toucher.
  - **Un devis ne donne qu'une commande** (`orders.quote_id` unique). Il ne se facture alors plus directement (`QUOTE_ORDERED`) : la facture se fait depuis le ticket de la vente, une seule fois.
  - **Livraisons** (`app.order_deliveries`) : le jour, le chargement, qui a reçu, la signature en traits (jamais une image). On ne charge pas plus que le reste, vérifié par l'API sous verrou de la commande.
  - **Le stock sort à chaque livraison**, par un mouvement `adjustment` lié à la livraison. À l'encaissement, ce qui a été livré est repris puis la vente sort tout, dans la même transaction : le stock est juste avant, pendant et après, et annuler la vente rend tout.
  - **Arrêter à ce qui est livré** (propriétaire, gérant) : la commande est ramenée aux quantités livrées. Refusé si les avances dépassent (`PAID_MORE`).
  - **Calcul** (mur, dalle, carrelage, toit) : des dosages courants proposés, que la boutique remplace par les siens (`app.worksite_settings`). L'écran dit toujours de vérifier avec le maçon : c'est une aide au devis, pas un calcul de structure.
  - **Prix de gros** : un second prix par produit et une case par client, mis tout seul sur le devis. À la caisse, le prix se change dans le panier.
  - **Unités** m², m³ et tonne, proposées dans ce métier seulement.
- **Conséquences** : appliquer `20261224130000_hardware` (colonnes et tables ajoutées, contrôles d'unité élargis) **avant** de déployer l'API. L'application en production (`legacy`) ne connaît pas les trois nouvelles unités : une boutique qui les utilise ne doit pas y revenir. L'outil « Je dois » de la maquette est remplacé par « Crédit ».
- **Aussi corrigé** : les formulaires d'étape et de paiement des commandes portaient un identifiant fixe. Next.js garde la page quittée dans le document : le bouton or pouvait viser la commande vue juste avant. L'identifiant dépend maintenant de la commande.
- **Reporté** : dettes aux fournisseurs, prix par palier de quantité, prix de gros automatique à la caisse, poids du camion.

## ADR-091 — Téléphonie : chaque téléphone par son IMEI, chaque réparation est une commande

- **Statut** : **Proposée**, branche `claude/metier-telephonie` (demande du propriétaire du 2026-12-29, maquettes « Téléphonie » et planche de composants).
- **Contexte** : une boutique de téléphones vend des appareils tous différents (numéro, état, garantie), répare ceux de ses clients et fait souvent payer en plusieurs fois. Le catalogue ne connaît que des quantités ; les commandes (ADR-072) ne connaissent pas l'appareil confié.
- **Options** : (a) un produit par téléphone : un catalogue illisible et un stock toujours à 1 ; (b) **une fiche par IMEI, reliée à un produit** qui garde le prix et le stock ; (c) l'IMEI dans une note de la vente : ni recherche, ni garantie. Pour les réparations : une table à part avec son argent, ou **une commande avec son appareil**.
- **Décision** : (b), et une réparation est une commande.
  - **Téléphones** (`app.handsets`) : IMEI de 15 chiffres, clé vérifiée, un seul par boutique. La provenance reste privée. Ajouter un téléphone demande s'il est déjà compté dans le stock.
  - **Vente** : une vente ordinaire d'un produit, qui dit aussi quel téléphone part (`app.handset_sales`), sa garantie et ses versements. Le téléphone est verrouillé : deux comptoirs ne vendent pas le même. Annuler la vente le remet en boutique. Un téléphone déjà vendu se **reprend** : sa garantie s'arrête, son histoire continue.
  - **Plusieurs fois** : des mensualités rondes, le reste le premier jour. Le crédit est porté par la boutique et suit les règles du crédit client (plafond, remboursements) ; aucun financement par un tiers. Un versement est en retard quand le client doit plus que ses versements à venir.
  - **Réparation** (`app.order_repairs`) : Reçu, Diagnostic, Réparation, Prêt. Sans prix connu, la commande attend le diagnostic et ne peut ni s'accepter ni se rendre.
  - **Accord sur le prix** : noté au comptoir, ou donné par le client sur sa page. Il vaut pour ce montant seulement ; un autre prix le redemande.
  - **Sous garantie** : les lignes passent à zéro (propriétaire, gérant), les pièces sortent quand même du stock.
  - **Code du téléphone** : refusé dans les notes quand il se reconnaît (« code 4521 »), et rappelé à l'écran.
  - **Passeport** : une page publique derrière un QR, trouvée par 160 bits dont seul le hachage est gardé. Elle montre le modèle, la fin de l'IMEI, la garantie et l'histoire ; jamais le client, le prix, la provenance ni l'IMEI entier. Le QR est dessiné par l'application (`uqr`), aucun service extérieur ne voit le lien.
  - **Tarifs** : aucun prix n'est proposé ; la boutique donne les siens (`app.telephony_settings`).
- **Conséquences** : appliquer `20261229140000_telephony` (cinq tables, rien de changé aux tables existantes) **avant** de déployer l'API. Une vente peut n'avoir aucun paiement quand son total est nul. Qui a le lien d'une réparation peut accepter son prix : c'est noté « par son lien », ce n'est pas une signature.
- **Reporté** : vérifier un IMEI volé auprès d'un registre, prix de reprise déduit de la vente, IMEI sur le ticket, plusieurs articles avec le téléphone dans une même vente, garantie des réparations, numéros R-0087.

## ADR-092 — Restaurant : un repas est une commande, la cuisine reçoit des bons

- **Statut** : **Proposée**, branche `claude/metier-restaurant` (demande du propriétaire du 2026-12-29, maquettes « Restaurant » et planche de composants).
- **Contexte** : à table, les clients ne donnent pas leur nom, commandent en plusieurs fois et paient à la fin, souvent chacun sa part. La cuisine doit savoir quoi faire et depuis quand. Les commandes (ADR-072) demandent un client et des articles connus d'avance.
- **Options** : (a) des repas à part, avec leur propre argent : deux caisses à tenir d'accord ; (b) **un repas est une commande**, avec sa table et ses bons de cuisine ; (c) la caisse seule, avec la table en note : ni cuisine, ni plan de salle.
- **Décision** : (b).
  - **Repas** (`orders.service`, `app.order_meals`) : à table, à emporter ou livré. Le client n'est obligatoire que pour une livraison. Une table n'a qu'un repas à la fois, garanti par la base ; elle se libère au paiement ou à l'annulation. La table est prise à l'envoi du premier bon, pas avant.
  - **Bons de cuisine** (`app.kitchen_tickets`) : chaque envoi est un bon, En cuisine, Prêt puis Servi. Les lignes de la commande sont la somme de ses bons. Un plat retiré reste sur le bon, barré, avec qui et quand ; une fois prêt, seuls le propriétaire et les gérants le retirent. Un repas payé d'avance reste en cuisine jusqu'à « Servi ».
  - **Minuteur** : le temps du plat le plus long du bon, figé à l'envoi. Vert, or quand il reste peu, rouge en retard. 20 et 5 minutes au départ, réglables par la boutique (`app.restaurant_settings`) et par plat.
  - **Carte** (`app.dishes`) : un plat est un produit du catalogue, avec son temps, sa dose de piment, ce qui va à côté. « Fini » et les parts prévues ne valent que pour le jour. Le serveur compte les parts sous verrou : la dernière ne se vend pas deux fois.
  - **Recette et coût** : les ingrédients sont des produits, comptés dans l'unité de leur stock. Le coût suit le prix d'achat du jour, comparé à celui du jour où la recette a été écrite. À la vente, d'une table ou de la caisse, les ingrédients suivis sortent du stock et le coût du plat devient celui de sa recette ; annuler la vente les remet.
  - **Addition partagée** : chaque part est une avance de la commande, arrondie à 25 F au-dessus ; la dernière paie le reste et clôt le repas.
  - **Plusieurs téléphones** : la salle, la cuisine et le repas ouvert se relisent toutes les 20 secondes, seulement quand l'écran est regardé.
- **Conséquences** : appliquer `20261229190000_restaurant` **avant** de déployer l'API : cinq tables, une colonne vide et une contrainte assouplie sur `app.orders`. L'API en production n'écrit rien de tout cela, mais elle ne saurait pas encaisser un repas sans client : une boutique Restaurant s'utilise avec la nouvelle version. Les étapes communes et le changement d'articles sont refusés sur un repas.
- **Reporté** : réservation, partage plat par plat, impression en cuisine, alerte sonore, pourboire, envoi hors connexion.

## ADR-093 — École : ce qu'une famille doit se déduit, le reçu est une vente

- **Statut** : **Proposée**, branche `claude/metier-ecole` (demande du propriétaire du 2026-12-30, maquettes « École » et planche de composants).
- **Contexte** : une école encaisse une mensualité par enfant, pendant neuf mois environ. Une famille a souvent plusieurs enfants et paie en une fois, parfois en deux. Le directeur veut savoir qui est en retard sans tenir de cahier, et le maître veut faire l'appel vite.
- **Options** : (a) une facture par enfant et par mois, créée d'avance : 1 440 factures par an pour 160 élèves, à corriger à chaque départ ou changement de prix ; (b) **ce qui est dû se déduit** de l'inscription, des mois passés et des paiements ; (c) des ventes à crédit : la dette du client mélangerait scolarité et boutique, sans les mois.
- **Décision** : (b).
  - **Année** (`app.school_settings`) : premier mois, nombre de mois et jour limite, réglables ; octobre, 9 mois et le 5 au départ.
  - **Classes, élèves, inscriptions** (`school.service`) : la famille est un client, le parent qui paie. Une inscription vaut pour une année et garde sa mensualité ; un nouveau prix de la classe ne touche que les prochains inscrits. Un enfant part après un mois choisi. Une inscription « À valider » ne demande rien.
  - **Encaisser** : un seul montant pour la famille, réparti du mois le plus ancien au plus récent. C'est une **vente ordinaire** avec une ligne par enfant et par mois ; caisse, comptabilité, reçu et annulation ne changent pas. Annuler la vente rouvre les mois. Un mois payé le reste au prix de ce jour-là.
  - **Le reste** : la famille donne un jour ; jusque-là, elle n'est pas « en retard » et n'est pas à rappeler.
  - **Appel** : seuls les absents sont enregistrés, par classe et par jour ; il se corrige dans la journée.
  - **Messages** : l'application prépare le message, une personne l'envoie depuis WhatsApp. La date du rappel est gardée, pour ne pas écrire deux fois.
- **Données des enfants** : prénom, nom, classe et absences, rien d'autre (ni date de naissance, ni photo, ni santé). Le journal ne contient aucun nom d'enfant. Rien n'est public.
- **Conséquences** : appliquer `20261230160000_school` **avant** de déployer l'API : huit tables nouvelles, aucune table existante modifiée. Si « Vente au montant » est retirée de la caisse, l'encaissement le dit et demande de la remettre.
- **Reporté** : envoi automatique des rappels, bulletins et notes, cantine et transport, paiement en ligne par la famille, dette d'une année sur l'autre, appel hors connexion.

## ADR-094 — Pharmacie : les lots suivent le stock, l'assurance est un client à crédit

- **Statut** : **Proposée**, branche `claude/metier-pharmacie` (demande du propriétaire du 2026-12-31, maquettes « Pharmacie » et planche de composants).
- **Contexte** : une boîte a un lot et une date ; il faut vendre d'abord ce qui périme en premier. La caisse est faite pour vendre hors ligne (ADR-020, suspendu par ADR-057) et ne connaît pas les lots. Une ordonnance se sert après l'accord d'un pharmacien, et l'assurance (IPM) en paie souvent une part, plus tard.
- **Options pour les lots** : (a) choisir le lot à chaque vente : trop long au comptoir et faux hors ligne ; (b) un déclencheur de base à chaque mouvement : il toucherait une table utilisée par la production ; (c) **déduire** ce qui reste.
- **Décision** :
  - **Lots** (`lots.service`, `lotsAfter` partagé) : quand une personne range, recompte ou retire un lot, l'état de tous les lots du produit est noté (`app.lot_counts`, jamais modifié). Ensuite, les ventes sortent du lot qui périme en premier, puis de ce qui n'a pas de lot ; un lot périmé n'est jamais supposé vendu avant les autres. Le total est toujours celui du stock. Une vente n'écrit rien de plus.
  - **Conséquence assumée** : le lot d'une vente est **conseillé**, pas prouvé. Pour rappeler un lot, on sait ce qui reste en rayon, pas qui l'a reçu.
  - **Casier** : une case par lot (« B2 ») ou la réserve ; étagères, cases et jours d'alerte réglables.
  - **Ordonnances** (`prescriptions.service`) : table à part, pas une commande, car ce sont des données de santé. Rien n'est servi sans vérification ; changer les médicaments, le docteur ou une photo la redemande. Les pharmaciens sont choisis par le propriétaire ; par défaut, c'est lui.
  - **Assurance** : elle est un client ; sa part est son crédit (ADR-023). La vente est à son nom, le patient paie le reste. Annuler la vente annule le dossier.
  - **Santé** : le comptable ne voit ni ordonnance ni dossier. Photos jamais publiques ni gardées en cache. Le journal ne nomme ni patient, ni médicament, ni docteur.
  - **« Boîte »** n'est qu'un mot d'affichage pour l'unité « pièce » : une nouvelle unité aurait changé une table de la production.
- **Conséquences** : appliquer `20261231170000_pharmacy` **avant** de déployer l'API : sept tables nouvelles, aucune table existante modifiée.
- **Reporté** : preuve du lot servi à chaque patient, médicaments « sur ordonnance seulement » bloqués à la caisse, interactions entre médicaments, télétransmission aux assurances, code DataMatrix des boîtes.
