# État d'implémentation

Ce fichier reflète **l'état réel du code**. Il est mis à jour à la fin de chaque phase.

## Phase 0 — Audit du dépôt et plan d'exécution

- **Statut** : **validée** par le propriétaire le 2026-10-20, avec les ajustements suivants : IA reportée, API sur Vercel, interface en français uniquement.
- **Constat** : le dépôt était vide. Les livrables sont dans `docs/AUDIT_PHASE_0.md` et les ADR dans `docs/DECISIONS.md`.

## Phase 1 — Socle technique

- **Objectif** : disposer d'un projet stable, outillé et vérifiable automatiquement.
- **Statut** : **validée** par le propriétaire le 2026-10-20.
- **Fonctionnalités terminées** :
  - monorepo pnpm : `apps/web`, `apps/api`, `packages/shared` ;
  - API NestJS 12 :
    - préfixe `/api/v1` ;
    - configuration validée par zod au démarrage, qui échoue immédiatement si elle est invalide ;
    - logs JSON pino avec identifiant de requête et masquage de `Authorization` et des cookies ;
    - filtre d'erreurs global au format documenté, sans fuite de détails internes ;
    - en-têtes de sécurité (helmet) et CORS limité à une liste d'origines ;
    - Swagger sur `/api/v1/docs`, hors production ;
    - `GET /api/v1/health` ;
  - web Next.js 16 : page d'accueil en français, qui annonce honnêtement que la plateforme est en construction et affiche l'état **réel** de l'API ;
  - contrats partagés (`@nagaw/shared`) : schémas zod de l'enveloppe d'erreur et de la réponse de santé ;
  - CI GitHub Actions : format, lint, types, tests unitaires et d'intégration, build et scan de secrets (gitleaks) ;
  - projets Vercel `nagaw-web` et `nagaw-api` créés et reliés au dépôt.
- **Tests exécutés** :

  | Commande                | Résultat                                 |
  | ----------------------- | ---------------------------------------- |
  | `pnpm format:check`     | OK                                       |
  | `pnpm lint`             | OK                                       |
  | `pnpm typecheck`        | OK                                       |
  | `pnpm test`             | 15 tests OK (shared 2, api 7, web 6)     |
  | `pnpm test:integration` | 5 tests OK (pipeline HTTP réel de l'API) |
  | `pnpm build`            | OK                                       |

  Tests manuels : API démarrée, `health` → 200, route inconnue → 404 au format documenté, Swagger → 200. Page web rendue avec l'API démarrée (« API opérationnelle ») puis arrêtée (« API indisponible »).

  La CI GitHub Actions ne s'exécutera qu'à l'ouverture d'une PR ou sur `main`.

- **Problèmes connus** :
  - Node local 22.22.0 : `@nestjs/schematics` déclare `^22.22.3`. Ce n'est qu'un avertissement, la CI et Vercel utilisant Node 24.
  - La branche par défaut GitHub reste `claude/beautiful-cerf-cbbkzm` tant que le propriétaire n'a pas sélectionné `main` (réglage GitHub non accessible par les connecteurs).
- **Déploiements Vercel vérifiés (2026-10-20)** :
  - `GET https://nagaw-api-petalia.vercel.app/api/v1/health` répond 200, avec les en-têtes helmet, `X-Request-Id` et une exécution dans la région `cdg1` ;
  - la page `https://nagaw-web-petalia.vercel.app/` affiche « API opérationnelle — version dev, environnement production » ;
  - trois défauts, visibles uniquement sur Vercel, ont été corrigés :
    1. import de `helmet` sous le vérificateur TypeScript de Vercel (`interopDefault`, testé) ;
    2. _top-level await_ dans `main.ts`, qui bloquait la fonction NestJS ;
    3. réponse HTML d'une protection d'accès qui faisait planter la page (test de régression ajouté).
- **Infrastructure** :
  - projet Supabase `nagaw-business` (`zvswytzuukogmdqyhufn`, `eu-west-3`) créé, après mise en pause de `petalia-soil-api` à la demande du propriétaire ;
  - production de l'API publique, préversions protégées ;
  - branche `main` créée.
- **Configuration encore nécessaire** : définir `main` comme branche par défaut sur GitHub (puis comme _Production Branch_ dans les deux projets Vercel si besoin) et protéger `main`.
- **Prochaine action recommandée** : Phase 2 (base de données, Auth, multi-tenant). Le projet Supabase est prêt.

## Phase 2 — Base de données, authentification et multi-tenant

- **Objectif** : un utilisateur authentifié n'accède qu'aux ressources autorisées.
- **Statut** : **validée** par le propriétaire le 2026-10-23, après vérification de bout en bout en production.
- **Fonctionnalités terminées** :
  - Migration `20261020194209_tenancy_foundation`, **appliquée** au projet Supabase `nagaw-business` (analyse de sécurité Supabase : 0 alerte) :
    - schéma privé `app` : `user_profiles`, synchronisé depuis `auth.users` par trigger ; `organizations` ; `organization_memberships` ; `audit_logs`, en ajout seul ;
    - rôle `nagaw_api` aux droits minimaux, RLS, aucun accès `anon`/`authenticated`.
  - API :
    - vérification des JWT Supabase par JWKS ;
    - `AuthGuard` global et `TenantGuard` (appartenance vérifiée en base, 404 pour les étrangers, 403 pour un rôle insuffisant) ;
    - rôles `owner`, `admin`, `member`, `viewer` et permissions partagées ;
    - endpoints `GET /me`, `POST /organizations`, `GET|PATCH /organizations/current`, `GET /organizations/current/members`, `GET /audit-logs`, `GET /health/ready` (base et clés de signature) ;
    - audit transactionnel.
  - Web :
    - inscription, connexion, déconnexion, mot de passe oublié et réinitialisation (Server Actions, validation côté serveur, messages en français) ;
    - callback PKCE protégé contre les redirections externes, page « lien invalide » ;
    - espace connecté : création d'une première organisation et liste des organisations avec le rôle.
  - CI : service Postgres 17, tests end-to-end Playwright.
- **Tests exécutés** :

  | Commande                       | Résultat                                                            |
  | ------------------------------ | ------------------------------------------------------------------- |
  | `pnpm test`                    | 48 tests OK (shared 8, api 21, web 19)                              |
  | `pnpm test:integration`        | 29 tests OK sur un vrai Postgres 16 construit depuis les migrations |
  | `pnpm test:e2e`                | 12 tests OK (6 scénarios × bureau et mobile)                        |
  | lint, typecheck, build, format | OK                                                                  |

  Test de mutation : retirer le filtre d'appartenance du `TenantGuard` fait échouer 7 tests d'isolation.

- **Vérifié en production** (2026-10-20) :
  - pages d'authentification servies ;
  - `GET /api/v1/health/ready` répond **200** avec `{ "status": "ready", "database": "ok", "auth": "ok" }` : l'API se connecte à Postgres avec le rôle `nagaw_api` via le pooler, et le projet publie des clés asymétriques.
- **Parcours réel vérifié en production** (2026-10-20, par le propriétaire et contrôlé en base) :
  - inscription, puis confirmation de l'adresse e-mail ;
  - connexion par mot de passe : session ouverte ;
  - création de l'organisation via l'API : le créateur en est `owner` actif ;
  - entrée `organization.created` dans le journal d'audit, avec l'acteur et l'identifiant de requête.
- **Incident constaté puis corrigé** : un lien de confirmation ouvert dans un autre navigateur confirme bien l'adresse, mais ne peut pas ouvrir de session (cookie PKCE absent). La page affichait alors « lien invalide ». Le callback journalise désormais la raison de l'échec, et la page invite à se connecter (commit `2d32acc`).
- **Problèmes connus** : pas de limitation de débit côté API ; SMTP Supabase par défaut ; TLS Postgres non vérifié (`require`).
- **Correctif après fusion** : les logs HTTP enregistraient tous les en-têtes, y compris le jeton OIDC Vercel (`x-vercel-oidc-token`) et la signature du proxy. Ils ne gardent plus que l'identifiant, la méthode et le chemin (liste blanche testée dans `apps/api/src/common/logging.spec.ts`).
- **Reste à faire, phases suivantes** : navigation et tableau de bord (Phase 3, livrée) ; invitations et gestion des membres (Phase 4).

## Phase 3 — Interface générale et navigation

- **Objectif** : un cadre applicatif navigable, sans lien mort ni donnée fictive.
- **Statut** : **validée** par le propriétaire le 2026-10-23, après test de la prévisualisation ; fusionnée dans `main` et déployée en production avec son autorisation.
- **Fonctionnalités terminées** :
  - mise en page connectée (`/espace`) :
    - barre latérale sur ordinateur ;
    - barre supérieure et menu sur mobile (dialogue accessible, fermeture par Échap, gestion du focus, fermeture à la navigation) ;
    - lien d'évitement « Aller au contenu » ;
  - navigation limitée aux pages existantes (Vue d'ensemble, Équipe, Journal d'audit, Paramètres), avec `aria-current` sur la page courante ;
  - sélecteur d'organisation active :
    - préférence enregistrée dans un cookie `httpOnly` ;
    - organisation revérifiée contre la liste renvoyée par l'API à chaque rendu (un cookie forgé retombe sur une organisation de l'utilisateur), l'API restant l'autorité ;
    - création d'une organisation supplémentaire possible ;
  - vue d'ensemble alimentée uniquement par des données réelles :
    - membres actifs, rôle, fuseau horaire et devise, 5 dernières entrées d'audit avec leur auteur ;
    - modules à venir annoncés sans lien ;
  - Équipe : tableau des membres (rôle, statut, date d'arrivée dans le fuseau de l'organisation) ;
  - Journal d'audit : pagination par curseur ; accès refusé proprement aux rôles sans `audit.read` ;
  - Paramètres :
    - formulaire organisation (nom, fuseau IANA, devise) réservé à `owner`/`admin`, affiché en lecture seule pour les autres rôles ;
    - section profil ;
    - la vue est rafraîchie après l'enregistrement ;
  - états de chargement (Suspense), d'erreur (`error.tsx`, API indisponible) et d'absence d'organisation (création guidée) ;
  - composants réutilisables : `PageHeader`, `Card`/`Stat`, `EmptyState`, `Alert`, `Badge`, `Table` (défilement horizontal sur petit écran), `ButtonLink`, `PageFallback`.
- **Défauts trouvés et corrigés pendant la phase** :
  1. `loadWorkspace` lisait l'heure courante pendant le pré-rendu partiel, ce qui faisait échouer les pages : le rendu à la requête est désormais explicite (`connection()`) ;
  2. React ajoute aux formulaires des champs cachés `$ACTION_*`, que les schémas stricts rejetaient, ce qui empêchait d'enregistrer les paramètres : `parseForm` les ignore désormais, avec un test de régression ; les champs inconnus envoyés par l'utilisateur restent refusés.
- **Tests exécutés** :

  | Commande                       | Résultat                                                               |
  | ------------------------------ | ---------------------------------------------------------------------- |
  | `pnpm test`                    | 62 tests OK (shared 8, api 23, web 31)                                 |
  | `pnpm test:integration`        | 29 tests OK                                                            |
  | Playwright                     | 33 tests OK, 1 ignoré volontairement (test du menu mobile, sur bureau) |
  | lint, typecheck, build, format | OK                                                                     |

  Les tests end-to-end de l'espace connecté tournent sur ordinateur et sur mobile, contre un faux Supabase Auth et une fausse API (`apps/web/e2e/support/fake-backend.mjs`) qui émettent de vrais jetons ES256. Le code applicatif ne contient aucun contournement d'authentification. Ils couvrent :

  - la redirection sans session ;
  - les données réelles de la vue d'ensemble ;
  - la navigation complète ;
  - la pagination du journal ;
  - la modification des paramètres par le propriétaire et la validation du formulaire ;
  - le changement d'organisation avec les permissions associées ;
  - le cookie d'organisation forgé ;
  - l'utilisateur sans organisation ;
  - l'erreur d'API affichée ;
  - le menu mobile au clavier ;
  - l'absence de débordement horizontal.

- **Limites** :
  - pas de thème sombre spécifique au-delà des préférences système ;
  - la sélection du fuseau horaire est une liste IANA brute (environ 400 entrées).
- **Suite** : Phase 4 autorisée par le propriétaire le 2026-10-23.

## Phase 4 — Organisations, équipe et permissions

- **Objectif** : inviter des collaborateurs, gérer les rôles et désactiver des membres, avec les mêmes garanties d'isolation et d'audit que la Phase 2.
- **Statut** : **validée** par le propriétaire le 2026-10-23, après test de la prévisualisation. Migration appliquée sur Supabase le 2026-10-23 (version `20261023191420`, avec l'autorisation du propriétaire) ; prévisualisation configurée pour appeler l'API de la même branche. Rien n'est en production.
- **Fonctionnalités terminées** :
  - migration `20261023191420_members_invitations.sql` :
    - table `organization_invitations` (jeton stocké en SHA-256, une seule invitation en attente par adresse) ;
    - seuils configurables en base : `invitation_ttl_hours` (défaut 168 h) et `max_pending_invitations` (défaut 50) ;
    - trigger garantissant au moins un propriétaire actif par organisation ;
  - API :
    - création, liste et annulation d'invitations (`members.invite`) ;
    - aperçu et acceptation par l'invité, liée à son adresse e-mail, à usage unique, avec expiration ;
    - changement de rôle, désactivation et réactivation d'un membre (`members.manage`) ;
    - règles partagées (`memberChangeRefusal`) : personne ne modifie sa propre appartenance, seul un propriétaire modifie un propriétaire ou en nomme un ;
    - chaque action est auditée dans la même transaction (`invitation.created`, `invitation.revoked`, `invitation.accepted`, `member.role_changed`, `member.disabled`, `member.reactivated`) ;
  - web :
    - page Équipe : actions par membre pour les propriétaires et administrateurs, formulaire d'invitation, liste des invitations en attente avec annulation ;
    - lien d'invitation affiché une seule fois, avec un bouton de copie ;
    - page `/invitation` : invité non connecté renvoyé vers la connexion ou l'inscription puis ramené au lien, adresse différente signalée, acceptation puis ouverture de l'organisation ;
    - paramètre « Durée de validité des invitations » ;
    - libellés français des nouvelles actions dans le journal.
- **Décision à valider** : ADR-015. Aucun fournisseur d'e-mail n'est configuré : l'administrateur transmet lui-même le lien, et l'interface l'indique.
- **Défauts trouvés et corrigés pendant la phase** :
  1. Sur mobile, les libellés masqués (`sr-only`) des tableaux étaient positionnés par rapport à la page et l'élargissaient. Le test de débordement ne le voyait pas, car il comparait à `innerWidth`, qui grandit avec le contenu sur mobile. Le tableau est maintenant un conteneur positionné, et les deux tests comparent à `clientWidth`.
  2. Les invitations en attente s'affichent en liste plutôt qu'en tableau à six colonnes, plus lisible sur mobile.
- **Tests exécutés** :

  | Commande                       | Résultat                                                                                                                       |
  | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
  | `pnpm test`                    | 76 tests OK (shared 17, api 25, web 34)                                                                                        |
  | `pnpm test:integration`        | 45 tests OK, dont 16 nouveaux (invitations, membres, isolation, privilèges de toutes les tables `app`)                         |
  | Playwright                     | 49 tests OK, 1 ignoré volontairement (test du menu mobile, sur bureau)                                                         |
  | Tests de mutation              | Filtre d'organisation retiré dans l'annulation d'invitation et dans la modification de membre : les tests d'isolation échouent |
  | lint, typecheck, build, format | OK                                                                                                                             |

- **Limites** :
  - pas d'envoi d'e-mail (ADR-015) ;
  - pas de transfert de propriété en une seule action : un propriétaire en nomme un autre, qui peut ensuite le rétrograder ;
  - toujours pas de limitation de débit côté API.
- **Suite** : fusion dans `main` avec la Phase 5, autorisée le 2026-10-23. ADR-015 (invitations par lien) est conservée telle quelle pour l'instant, sur décision du propriétaire.

## Phase 5 — Agents numériques (retirée)

- **Retrait (ADR-017, décision du propriétaire du 2026-10-23)** : l'application est 100 % manuelle, sans agent. La section Agents (API, interface, règles partagées, tests) a été **supprimée du code**. Les tables `agents` et `agent_versions` restent en base, inutilisées : aucune donnée n'est supprimée et la migration fusionnée n'est pas modifiée. L'historique ci-dessous décrit ce qui avait été livré.

- **Objectif** : créer et administrer des agents dont la configuration est persistée, versionnée, validée et réellement exploitable par le futur moteur (Phase 7).
- **Statut** : **validée** par le propriétaire le 2026-10-23 ; fusion dans `main` avec la Phase 4 autorisée. Migration appliquée sur Supabase le 2026-10-23 (version `20261023193645`, avec l'autorisation du propriétaire). ADR-016 validée.
- **Fonctionnalités terminées** :
  - migration `20261023193645_agents.sql` :
    - `agents` (identité, domaine, statut) et `agent_versions` (configuration immuable, ajout seul) ;
    - clés étrangères composites : une version appartient à un agent de la même organisation, et la version actuelle est une version de l'agent ;
    - plafonds configurables en base sur `organizations` : `max_agents` (10), `agent_max_steps` (20), `agent_max_duration_seconds` (300) ;
  - API : liste, création, lecture, modification de l'identité, nouvelle version de configuration, historique, changement de statut, test contrôlé, plafonds ;
  - règles partagées (`packages/shared/src/agents.ts`) : cycle de vie, vérifications de préparation, consignes assemblées, registre d'outils ;
  - web : page Agents (liste, archivés à la demande, usage du plafond), création, fiche agent (résumé, statut, test contrôlé, configuration, identité, historique des versions dépliable), statistique « Agents actifs » sur la vue d'ensemble, lien « Agents » dans la navigation ;
  - modèle d'IA affiché « non configuré » partout ; `email.send` affiché « bientôt disponible » et refusé par l'API.
- **Décision** : ADR-016, validée par le propriétaire le 2026-10-23.
- **Tests exécutés** :

  | Commande                       | Résultat                                                                                                       |
  | ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
  | `pnpm test`                    | 86 tests OK (shared 26, api 25, web 35)                                                                        |
  | `pnpm test:integration`        | 61 tests OK, dont 16 nouveaux sur les agents (cycle de vie, versions, plafonds, isolation inter-organisations) |
  | Playwright                     | 61 tests OK, 1 ignoré volontairement (test du menu mobile, sur bureau)                                         |
  | Test de mutation               | Filtre d'organisation retiré dans la recherche d'agent : le test d'isolation échoue                            |
  | lint, typecheck, build, format | OK                                                                                                             |

- **Limites** :
  - aucun agent n'exécute encore de tâche : le moteur arrive en Phase 7, les outils réels en Phase 9, le modèle d'IA est reporté ;
  - les plafonds ne sont modifiables que par SQL (quotas par offre en Phase 12).
- **Prochaine action recommandée** : Phase 6 (responsabilités), autorisée par le propriétaire le 2026-10-23.

## Phase 6 — Responsabilités

- **Objectif** : définir des délégations durables confiées à un **membre de l'équipe**, identifiables, configurables, activables et historisées.
- **Statut** : **validée** par le propriétaire le 2026-10-23. Migration `20261023210320` appliquée sur Supabase le 2026-10-23 ; migration `20261023211917` appliquée le 2026-10-23 avec l'autorisation du propriétaire.
- **Décisions du propriétaire en cours de phase (ADR-017)** : l'application reste **100 % manuelle**, sans automatisation, sans IA et sans agent. La planification a été retirée, puis les agents : une responsabilité est confiée à une personne et ne se déclenche qu'à la main.
- **Fonctionnalités terminées** :
  - migration `20261023210320_responsibilities.sql` : objectif, périmètre, règles métier, critères de réussite, limite de tâches par jour, personne à prévenir, période facultative, statut ; plafonds configurables en base `max_responsibilities` (50) et `responsibility_max_runs_per_day` (24) ;
  - migration `20261023211917_responsibility_assignee.sql` (non destructive) : colonne `assignee_user_id` avec clé étrangère composite vers les appartenances de la même organisation ; responsabilités existantes confiées à leur auteur ; `agent_id` devient facultatif et obsolète ;
  - API : liste (filtrable par personne responsable), création, lecture, modification, changement de statut, historique (entrées d'audit), plafonds ;
  - création et activation possibles seulement avec un membre actif comme responsable ; activation exigeant aussi un objectif, des critères de réussite, une limite sous le plafond et une période non terminée ; une responsabilité active ne peut pas devenir incomplète ;
  - web : page Responsabilités (liste « Confiée à … », archivées à la demande), création (responsable présélectionnable par `?responsable=`), fiche (résumé, statut, modification, historique lisible), statistique « Responsabilités actives », entrée de navigation ; plus aucune mention d'agent ni d'IA dans l'interface.
- **Défaut trouvé et corrigé pendant la phase** : le formulaire de modification se réinitialisait après l'enregistrement (clé liée à la date de mise à jour), ce qui effaçait le message de confirmation.
- **Tests exécutés** :

  | Commande                       | Résultat                                                                                      |
  | ------------------------------ | --------------------------------------------------------------------------------------------- |
  | `pnpm test`                    | 83 tests OK (shared 23, api 25, web 35)                                                       |
  | `pnpm test:integration`        | 57 tests OK, dont ceux des responsabilités (isolation inter-organisations, clé étrangère SQL) |
  | Playwright                     | 65 tests OK, 1 ignoré volontairement (test du menu mobile, sur bureau)                        |
  | Test de mutation               | Filtre d'organisation retiré dans la lecture des responsabilités : le test d'isolation échoue |
  | lint, typecheck, build, format | OK                                                                                            |

- **Limites** : rien n'est exécuté (ADR-017) ; les plafonds ne sont modifiables que par SQL ; la production affiche encore la section Agents jusqu'à la prochaine fusion dans `main`.
- **Prochaine action recommandée** : fusion dans `main` (sur autorisation explicite), puis plan détaillé de la Phase 7 (**suivi manuel des tâches**) à valider avant de coder.

## Phase 7 — Suivi manuel des tâches

- **Objectif** : suivre le travail concret de l'équipe ; une personne lance chaque tâche, la renseigne et la clôt, sans aucune automatisation (ADR-017).
- **Statut** : **validée** par le propriétaire le 2026-10-23 et fusionnée dans `main` (PR #6). Migration appliquée sur Supabase le 2026-10-23 (version `20261023214116`, avec l'autorisation du propriétaire).
- **Choix appliqués** (recommandations, faute de réponse explicite sur ces deux points) : les tâches ponctuelles, sans responsabilité, sont autorisées ; un membre peut lancer lui-même une tâche pour lui, sur une responsabilité qui lui est confiée. Décision : ADR-018.
- **Fonctionnalités terminées** :
  - migration `20261023214116_tasks.sql` :
    - `tasks` : responsabilité facultative, titre, description, personne en charge, échéance, statut, résultat, compte rendu, motif de blocage, dates de démarrage et de clôture ;
    - clés étrangères composites vers la responsabilité et l'appartenance de la même organisation ; contraintes SQL sur la clôture (résultat et compte rendu) et le blocage (motif) ;
    - `task_notes` : journal de la tâche, en ajout seul (trigger) ;
    - plafond configurable en base `max_open_tasks` (500) ;
  - API : liste filtrable (personne, responsabilité, statut, ouvertes ou clôturées), compteurs, lancement, lecture, modification, changement de statut, notes, historique ;
  - règles : responsabilité active et dans sa période, limite de tâches par jour de la responsabilité (fuseau de l'organisation), droits du membre limités à ses propres tâches, tâche clôturée non modifiable ;
  - web :
    - page **Tâches** (« Mes tâches » / « Toute l'équipe », « À traiter » / « Clôturées », badge « En retard »), entrée de navigation ;
    - page **Lancer une tâche** (responsabilité présélectionnable par `?responsabilite=`) ;
    - fiche tâche : résumé, avancement (Démarrer, Signaler un blocage, Reprendre, Terminer avec résultat et compte rendu, Annuler avec confirmation), notes, modification (propriétaires et administrateurs), historique ;
    - section « Tâches » sur la fiche d'une responsabilité (tâches lancées aujourd'hui / limite, bouton « Lancer une tâche ») ;
    - vue d'ensemble : mes tâches à traiter, en cours, bloquées, en retard ; la carte « Prochainement » est retirée.
- **Tests exécutés** :

  | Commande                       | Résultat                                                                                     |
  | ------------------------------ | -------------------------------------------------------------------------------------------- |
  | `pnpm test`                    | 92 tests OK (shared 32, api 25, web 35)                                                      |
  | `pnpm test:integration`        | 73 tests OK, dont 16 nouveaux sur les tâches (droits, limites, cycle de vie, isolation, SQL) |
  | Playwright                     | 75 tests OK, 1 ignoré volontairement (test du menu mobile, sur bureau)                       |
  | Test de mutation               | Filtre d'organisation retiré dans la lecture des tâches : le test d'isolation échoue         |
  | lint, typecheck, build, format | OK                                                                                           |

- **Limites** :
  - aucune notification : la personne à prévenir est affichée, pas avertie (pas de fournisseur d'e-mail, ADR-015) ;
  - la liste affiche 200 tâches au plus, sans pagination ;
  - les plafonds ne sont modifiables que par SQL.
- **Suite** : module retiré en Phase 8 avec le repositionnement boutique (ADR-019) ; tables conservées, inutilisées.

## Repositionnement en application de gestion de boutique (2026-10-24)

- **Demande du propriétaire** : application SaaS moderne, mobile first, responsive ordinateur, hors ligne, de gestion de boutique (produits et stock, ventes, statistiques et trésorerie, comptabilité, factures et devis), jolie, colorée, accessible et facile pour les personnes peu à l'aise avec le numérique.
- **Statut** : **validé** par le propriétaire le 2026-10-24 (ADR-019 à ADR-022 acceptés). Documentation seulement ; la mise en œuvre commence en Phase 8.
- **Documents mis à jour** : `docs/PRODUCT_SPEC.md` (vision, personas, modules), `docs/DESIGN.md` (nouveau : palette aux contrastes calculés, typographie, accessibilité), `docs/DECISIONS.md` (ADR-019 repositionnement, ADR-020 hors ligne, ADR-021 design, tous proposés), `docs/ROADMAP.md` (phases 8 à 18), `docs/DATA_MODEL.md` (tables boutique proposées), `docs/ARCHITECTURE.md` (PWA, synchronisation, permissions boutique), `docs/SECURITY.md`, `docs/TESTING.md`, `docs/OPERATIONS.md`, `README.md`, `CLAUDE.md`.
- **Décisions du propriétaire (2026-10-24)** : Responsabilités et Tâches retirées (en Phase 8, tables conservées) ; comptabilité au MVP limitée au système minimal de trésorerie ; impression de tickets Bluetooth au MVP (ADR-022, proposé) ; police Nunito.
- **Imprimantes** : compatibilité visée avec les modèles les plus répandus, en priorité les petites imprimantes portables 58 mm (ADR-022).

## Phase 8 — Design system, application installable (PWA), retrait de Responsabilités et Tâches

- **Objectif** : donner à l'application son visage de boutique (coloré, accessible, mobile d'abord), la rendre installable et utilisable sans réseau au niveau de la coquille, et retirer les modules hors périmètre (ADR-019 à ADR-021, validés le 2026-10-24).
- **Statut** : **validée** par le propriétaire le 2026-10-24 (fusionnée sur `main`, PR #7). Aucune migration : les tables `responsibilities`, `tasks` et `task_notes` restent en base, inutilisées, sans suppression de données.
- **Fonctionnalités terminées** :
  - retrait de Responsabilités et Tâches : pages web, endpoints et modules de l'API, contrats et permissions partagés, types Kysely, faux backend et tests correspondants. Les libellés des anciennes entrées du journal restent lisibles ;
  - jetons de design (`apps/web/src/app/globals.css`) : palette de `DESIGN.md` (vive, foncée, claire, encre par module), mode sombre aux contrastes vérifiés, focus visible de 3 px, mouvements réduits respectés ; aucune couleur en dur dans les composants ;
  - police **Nunito** (`next/font`), texte de 16 px minimum (18 px sur mobile), chiffres tabulaires ;
  - composants repris : boutons et champs de 48 px, alertes avec icône, badges, cartes avec pictogramme, états vides, tableaux défilables au clavier ; icônes Lucide (`lucide-react`) toujours accompagnées d'un libellé ;
  - navigation : barre latérale violette sur tablette et ordinateur ; sur téléphone, barre en bas (Accueil, Équipe, Historique) et panneau « Plus » (Paramètres, choix de la boutique, création d'une boutique, compte, déconnexion), fermable au clavier ;
  - vocabulaire boutique : « boutique » au lieu d'« organisation », rôles affichés Propriétaire, Gérant, Vendeur, Lecteur, « Historique » pour le journal d'audit ; route `/espace/nouvelle-boutique` ;
  - page d'accueil publique : présente le produit et annonce honnêtement les modules à venir comme « Bientôt disponible » ;
  - PWA : manifeste (`/manifest.webmanifest`), icônes 192, 512 (dont masquable), Apple et SVG générées par `apps/web/scripts/generate-icons.mjs`, service worker `/sw.js` (ADR-020, mise en œuvre), page `/hors-ligne`, bandeau « Pas de connexion internet », `experimental.useOffline`.
- **Tests exécutés** :

  | Commande                       | Résultat                                                                                                                                                                                               |
  | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | `pnpm test`                    | 84 tests OK (shared 17, api 25, web 42, dont 6 nouveaux sur le service worker exécuté dans un bac à sable)                                                                                             |
  | `pnpm test:integration`        | 45 tests OK (les 28 tests de Responsabilités et Tâches sont retirés avec ces modules)                                                                                                                  |
  | Playwright                     | 65 tests OK, 1 ignoré volontairement (test réservé au mobile, sur ordinateur) : navigation mobile et ordinateur, hors ligne, manifeste, accessibilité axe-core, cibles de 48 px, pages retirées en 404 |
  | lint, typecheck, build, format | OK                                                                                                                                                                                                     |

- **Limites** :
  - hors ligne, seules les pages déjà affichées restent visibles ; une page non chargée affiche « Pas de connexion ». Les données hors ligne (catalogue, ventes) arrivent en Phase 11 ;
  - la page hors ligne est mise en cache à l'installation du service worker, donc après une première visite en ligne ;
  - l'installation sur iPhone passe par « Partager → Sur l'écran d'accueil » : aucune invite d'installation n'est encore affichée dans l'application ;
  - le mode sombre suit le réglage du téléphone ; il n'est pas réglable dans l'application.
- **Point d'attention (environnement local)** : un fichier `apps/web/.env.local` pointant vers un vrai projet Supabase est apparu pendant la phase. `next build` fige les variables `NEXT_PUBLIC_*` : un build fait avec ce fichier ne convient pas aux tests end-to-end, qui supposent un build sans configuration (comme en CI). Lors d'un premier lancement, des inscriptions de test (`awa@example.sn`) ont ainsi été envoyées à ce projet, jusqu'à sa limite d'envoi d'e-mails. Les tests ont ensuite été lancés sur un build fait sans ce fichier, mis de côté puis restauré à l'identique.
- **Prochaine action recommandée** : tester la prévisualisation sur un téléphone (installation, mode avion), valider la Phase 8, puis lancer la Phase 9 (produits et stock).

## Phase 9 — Produits et stock

- **Objectif** : tenir le catalogue de la boutique et savoir à tout moment ce qui reste, sans jamais écraser le stock (ADR-023).
- **Statut** : **validée** par le propriétaire le 2026-10-24 (ADR-023 acceptée), fusionnée sur `main` (PR #8). Migration `20261024150000_catalog_stock.sql` appliquée sur Supabase par le propriétaire le 2026-10-24.
- **Fonctionnalités terminées** :
  - migration : taxes, catégories, fournisseurs, produits, photos, journal des mouvements en ajout seul ; clés étrangères composites (même boutique) ; noms et codes-barres uniques parmi les actifs ; plafonds configurables en base ; RLS et droits minimaux de `nagaw_api` ;
  - contrats partagés : montants en unités mineures (`money.ts` : lecture de « 12 500 », affichage `12 500 F CFA`), quantités à 3 décimales, unités, niveaux de stock, schémas de validation ; permissions `catalog.read`, `catalog.manage`, `stock.move` ;
  - API : 19 endpoints (taxes, catégories, fournisseurs, produits, photo, mouvements, résumé du stock) ; créations et mouvements idempotents (`clientOperationId`), verrou de version sur les produits, perte supérieure au stock refusée, inventaire avec écart, photo vérifiée par signature ;
  - web :
    - **Produits** dans la barre du bas (Historique passe dans « Plus ») : recherche par nom ou code-barres, filtres par stock et par catégorie, cartes avec photo ou initiale colorée, prix en grand ;
    - **Ajouter / modifier un produit** : nom, prix, unité, catégorie, photo prise ou choisie (réduite sur le téléphone), stock de départ, seuil d'alerte ; prix d'achat, taxe et code-barres repliés dans « Plus de détails » ;
    - **fiche produit** : ce qui reste en grand, « J'ai reçu de la marchandise », « Perte, casse ou produit abîmé », « J'ai compté ce qui reste (inventaire) », mouvements, gain par unité, archivage et remise en vente ;
    - catégories, fournisseurs (appel en un geste), produits archivés ; taxes dans Paramètres ;
    - accueil : carte **Stock** (épuisés, bientôt épuisés, valeur du stock, produits à racheter) ;
    - pages « Introuvable » en français ;
  - correction transversale : un formulaire **ne s'efface plus** quand le serveur signale une erreur (`ActionForm`), y compris connexion, inscription, invitation et paramètres ; les champs répétés sur une page ont des identifiants uniques.
- **Tests exécutés** :

  | Commande                       | Résultat                                                                                                                   |
  | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
  | `pnpm test`                    | 103 tests OK (shared 32, api 25, web 46)                                                                                   |
  | `pnpm test:integration`        | 71 tests OK, dont 26 nouveaux sur le catalogue et le stock (droits, plafonds, idempotence, version, photo, isolation, SQL) |
  | Playwright                     | 81 tests OK, 1 ignoré volontairement (test réservé au mobile, sur ordinateur)                                              |
  | Test de mutation               | Filtre de boutique retiré dans la lecture des produits : 2 tests d'isolation échouent                                      |
  | lint, typecheck, build, format | OK                                                                                                                         |

- **Limites** :
  - pas encore de lecture du code-barres par la caméra : il se tape ou se recherche ;
  - la fiche affiche les 100 derniers mouvements, la liste 500 produits au plus, sans pagination ;
  - une photo retirée reste stockée (masquée) jusqu'à la photo suivante (ADR-023) ;
  - un produit dont la page est introuvable s'affiche en « Introuvable » avec un code HTTP 200 (rendu en streaming) ;
  - catalogue et stock nécessitent encore le réseau : le hors ligne arrive en Phase 11.
- **Prochaine action recommandée** : Phase 10 (ventes).

## Phase 10 — Ventes

- **Objectif** : encaisser vite et sans erreur au comptoir, suivre les ventes du jour et ce que doivent les clients (ADR-024).
- **Statut** : **validée** par le propriétaire le 2026-10-24 (ADR-024 acceptée). Migration `20261024190000_sales.sql` appliquée sur Supabase par le propriétaire le 2026-10-24. Impression Bluetooth reportée à la mise à disposition d'une imprimante réelle (décision du propriétaire).
- **Fonctionnalités terminées** :
  - migration : clients, ventes, lignes, paiements, remboursements, lien entre mouvement de stock et vente ; une vente ne peut qu'être annulée (trigger) ; remise maximale des vendeurs, plafond de clients et numéro de ticket en base ;
  - contrats partagés : calcul des totaux (taxes incluses, remise répartie) et règles de paiement utilisés à l'identique par l'appareil et le serveur ; permissions `sales.*` et `customers.*` ;
  - API : 10 endpoints (ventes, résumé du jour, annulation, clients, remboursements) ; prix relus dans le catalogue, totaux recalculés, remise plafonnée, crédit dans le plafond du client, ventes et remboursements idempotents ;
  - web :
    - **Vendre** dans la barre du bas : grandes tuiles produits, panier (− / + / quantité), remise, total en grand ; paiement en espèces avec « À rendre », Mobile Money (opérateur, n° de transaction), carte, crédit, ou plusieurs moyens ; client choisi ou créé sur place ;
    - **ticket** : affichage, impression au format 58 mm par l'imprimante du système, envoi sur WhatsApp (au numéro du client s'il est connu), annulation par un gérant avec motif ;
    - **Ventes** : jour choisi (aujourd'hui, hier, une date), total par moyen de paiement, liste des tickets ; un vendeur ne voit que les siennes ;
    - **Clients** : recherche, « Ils me doivent » avec le total à récupérer, fiche avec solde, remboursement, historique, modification ;
    - accueil : carte **Aujourd'hui** (ventes, montant, bouton Vendre) ;
    - nouvelle variante de bouton « vente » (vert) aux contrastes conformes.
- **Tests exécutés** :

  | Commande                       | Résultat                                                                                                                                               |
  | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | `pnpm test`                    | 118 tests OK (shared 42, api 28, web 48)                                                                                                               |
  | `pnpm test:integration`        | 84 tests OK, dont 13 nouveaux (prix serveur, remise, paiements, crédit, annulation, visibilité, isolation, garanties SQL)                              |
  | Playwright                     | 143 tests OK, 5 ignorés volontairement (scénarios couverts une seule fois, tests réservés au mobile) ; accessibilité et débordement : un test par page |
  | Test de mutation               | Filtre de boutique retiré dans la lecture d'une vente : le test d'isolation échoue                                                                     |
  | lint, typecheck, build, format | OK                                                                                                                                                     |

- **Limites** :
  - **impression Bluetooth directe non livrée** (ADR-022) : il faut au moins une imprimante réelle pour la développer et la vérifier ; en attendant, impression système et partage WhatsApp ;
  - pas de retour partiel : une vente s'annule en entier ;
  - pas encore de caisses ni de clôture de caisse (Phase 13) ;
  - la caisse a besoin du réseau : le hors ligne arrive en Phase 11 ;
  - sur un poste chargé, les tests end-to-end parcourant plusieurs pages dépassaient 30 s : ils sont découpés par page ou ont un délai explicite.
- **Prochaine action recommandée** : Phase 11 (hors ligne et synchronisation).

## Phase 11 — Vendre sans connexion

- **Objectif** : qu'un vendeur ne soit jamais bloqué par le réseau (ADR-020, ADR-025).
- **Statut** : **validée** par le propriétaire le 2026-10-24 (ADR-025 acceptée). Migration `20261024210000_offline_devices.sql` appliquée sur Supabase par le propriétaire le 2026-10-24.
- **Fonctionnalités terminées** :
  - migration : appareils de vente (préfixe de ticket, retrait), colonnes d'appareil des ventes (`device_ticket`, `price_review`, `synced_at`), ancienneté maximale et plafond d'appareils en base ;
  - API : appareils (enregistrement, liste, retrait) et `POST /sync` (lots ordonnés, idempotents, refus motivés, vente au prix payé marquée « Prix à vérifier » si le catalogue diffère) ; le cœur d'enregistrement d'une vente est commun aux ventes en ligne et aux ventes d'appareil ;
  - web :
    - **caisse `/caisse`** : page statique gardée par le service worker, qui s'ouvre sans réseau ; catalogue, clients et appareil dans IndexedDB ; chaque vente est enregistrée sur le téléphone avec un ticket `B-000012`, puis envoyée aussitôt si possible ;
    - ticket du téléphone imprimable et partageable sur WhatsApp, même hors ligne ; client créé hors ligne, envoyé avant sa vente ;
    - **bandeau** : « 2 ventes gardées sur ce téléphone », « 1 vente en attente d'envoi… », « Une opération refusée — Voir pourquoi » ; envoi automatique à l'ouverture, au retour du réseau et toutes les 30 s ;
    - opérations refusées listées dans la caisse avec leur motif ;
    - **déconnexion** : efface les données du téléphone, avec un avertissement s'il reste des ventes non envoyées ;
    - **Paramètres** : appareils de vente, dernier envoi, retrait d'un appareil perdu ;
    - ventes : numéro d'appareil sur les tickets, badge « Prix à vérifier » ; page « Pas de connexion » avec « Ouvrir la caisse ».
- **Tests exécutés** :

  | Commande                       | Résultat                                                                                                                                                                               |
  | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `pnpm test`                    | 123 tests OK (shared 46, api 28, web 49)                                                                                                                                               |
  | `pnpm test:integration`        | 92 tests OK, dont 8 nouveaux sur la synchronisation (doublons, refus motivés, prix, ancienneté, appareils, client créé hors ligne, règles des vendeurs)                                |
  | Playwright                     | 150 tests OK, 6 ignorés volontairement ; vente hors ligne de bout en bout sur ordinateur et mobile (coupure, rechargement sans réseau, envoi automatique, effacement à la déconnexion) |
  | lint, typecheck, build, format | OK                                                                                                                                                                                     |

- **Limites** :
  - seule la caisse fonctionne hors ligne : entrées et pertes de stock, fiches et listes demandent le réseau ;
  - une session expirée doit être renouvelée pour envoyer (les ventes attendent sans risque sur le téléphone) ;
  - le stock affiché par la caisse hors ligne est celui du dernier rafraîchissement.
- **Prochaine action recommandée** : Phase 12 (factures et devis).

## Phase 12 — Factures et devis

- **Objectif** : remettre aux clients des devis et des factures propres, numérotés sans trou, impossibles à réécrire une fois émis (ADR-026).
- **Statut** : **validée** par le propriétaire le 2026-10-25 (ADR-026 acceptée). Migration `20261025090000_invoices_quotes.sql` appliquée sur Supabase par le propriétaire le 2026-10-25.
- **Fonctionnalités terminées** :
  - migration : identité légale de la boutique (raison sociale, adresse, téléphone, e-mail, NINEA, RCCM, mention de bas de page), délai de paiement et validité des devis en base ; e-mail, adresse et NINEA des clients ; compteurs de numérotation ; devis ; factures et avoirs (trigger : une facture émise ne change plus, sauf son annulation) ; paiements de factures en ajout seul ; RLS et droits minimaux de `nagaw_api` ;
  - contrats partagés : lignes de document, `computeDocumentTotals` (HT, TVA par taux, TTC, sur le calcul de la caisse), schémas de devis, factures, paiements et annulation, `formatDocumentNumber` ; permissions `documents.read` et `documents.manage` ;
  - API : 17 endpoints (devis, factures, facture d'un devis ou d'une vente, émission, paiements, avoir, PDF, identité de la boutique) ; numéros `D-`, `F-`, `A-AAAA-NNNN` attribués sous verrou ; créations et paiements idempotents ; **PDF A4** généré par l'API (`pdf-lib`) avec identité de la boutique, client, HT / TVA / TTC, paiements et reste à payer ;
  - web :
    - **Factures** dans le menu (masqué pour les vendeurs) : onglets Factures / Devis, badges « À payer », « Payée en partie », « Payée », « En retard », « Annulée », « Expiré », reste à encaisser ;
    - **éditeur** de facture ou de devis : client, lignes du catalogue (prix et TVA repris) ou libres (services), quantité, unité, prix TTC, TVA, remise, date, remarque, totaux en direct ; les saisies restent en cas d'erreur ;
    - **fiche facture** : brouillon modifiable puis « Émettre la facture », paiements (espèces, Mobile Money, carte, virement, chèque), annulation par un avoir, « Ouvrir le PDF », « Envoyer le PDF » (feuille de partage du téléphone : WhatsApp, e-mail) ;
    - **fiche devis** : envoyé, accepté, refusé, « Faire la facture de ce devis » ;
    - **vente** : « Faire une facture » pour une vente payée en caisse (client choisi si la vente n'en a pas), marquée payée à l'émission ;
    - **client** : e-mail, adresse et NINEA ; « Faire une facture » et « Faire un devis » depuis sa fiche ;
    - **Paramètres** : carte « Factures et devis » (identité légale, délai de paiement, validité des devis, mention de bas de page).
- **Tests exécutés** :

  | Commande                       | Résultat                                                                             |
  | ------------------------------ | ------------------------------------------------------------------------------------ |
  | `pnpm test`                    | **UNIT**                                                                             |
  | `pnpm test:integration`        | **INTEGRATION**                                                                      |
  | Playwright                     | **E2E**                                                                              |
  | Test de mutation               | Filtre de boutique retiré dans la lecture d'une facture : le test d'isolation échoue |
  | lint, typecheck, build, format | OK                                                                                   |

- **Limites** :
  - pas de logo sur le PDF ; police standard (les caractères hors alphabet latin s'impriment « ? ») ;
  - pas d'envoi d'e-mail par le serveur : le PDF se partage depuis le téléphone ; sur un ordinateur sans partage de fichiers, le PDF s'ouvre pour être enregistré ;
  - avoir uniquement total, pas d'avoir partiel ni de facture d'acompte ; une facture payée doit être remboursée hors application avant d'être annulée ;
  - factures et devis demandent le réseau (pas de création hors ligne) ;
  - les paiements de factures n'alimentent pas encore la trésorerie (Phase 13) ; ceux recopiés d'une vente sont marqués pour ne pas être comptés deux fois.
- **Prochaine action recommandée** : Phase 13 (statistiques et trésorerie).

## Phase 13 — Statistiques et trésorerie

- **Objectif** : savoir combien la boutique gagne et où est son argent, sans double saisie (ADR-027).
- **Statut** : **validée** par le propriétaire le 2026-10-25 (ADR-027 acceptée). Migration `20261025130000_treasury.sql` appliquée sur Supabase par le propriétaire le 2026-10-25.
- **Fonctionnalités terminées** :
  - migration : caisses (Caisse, Wave, Orange Money, Free Money, autre Mobile Money, Banque) créées pour chaque boutique, catégories de dépenses avec leur compte SYSCOHADA, dépenses (annulation seulement, par trigger), transferts et clôtures en ajout seul, prix d'achat figé sur chaque ligne de vente, plafond de catégories en base ; RLS et droits minimaux de `nagaw_api` ;
  - contrats partagés : caisse d'un paiement (`accountOfPayment`), périodes (un an au plus), dépenses, transferts, clôtures, statistiques ; permissions `stats.read`, `treasury.read`, `treasury.manage` ;
  - API : 15 endpoints ; soldes **calculés** à partir des paiements des ventes, des remboursements, des paiements de factures, des dépenses, des transferts et des écarts de clôture ; montant attendu d'une clôture calculé par le serveur ; journée clôturée figée ; statistiques par période avec marge sur les lignes dont le coût est connu ; comparaison entre boutiques ;
  - web :
    - **Statistiques** (menu, masqué pour les vendeurs) : période (aujourd'hui, hier, 7 jours, ce mois, mois dernier, dates au choix), chiffre d'affaires, ventes, panier moyen, marge brute (et la part qu'elle couvre), dépenses, taxes ; graphique des ventes par jour (par mois au-delà de deux mois) avec ses chiffres en tableau ; moyens de paiement ; produits les plus vendus et ceux qui ne se vendent pas ; « Vos boutiques » pour qui en a plusieurs ;
    - **Trésorerie** : total, entrées et sorties du jour, caisses et leur solde (les caisses vides sont repliées), créances (crédit des clients, factures à encaisser), « Déplacer de l'argent » ;
    - **fiche d'une caisse** : relevé de la période (solde au début et à la fin, entrées et sorties), clôtures, nom et argent de départ ;
    - **Clôturer la caisse** : entré, sorti, ce qui devrait y avoir ; la personne saisit ce qu'elle a compté et voit tout de suite « Il manque… » ou « Le compte est juste » ;
    - **Dépenses** : saisie (quoi, montant, catégorie, caisse, date), liste de la période avec total, annulation avec motif, catégories (ajout, rangement) ;
    - accueil : carte **Trésorerie** (total des caisses, ce qu'on vous doit).
- **Tests exécutés** :

  | Commande                       | Résultat                                                                            |
  | ------------------------------ | ----------------------------------------------------------------------------------- |
  | `pnpm test`                    | **UNIT**                                                                            |
  | `pnpm test:integration`        | **INTEGRATION**                                                                     |
  | Playwright                     | **E2E**                                                                             |
  | Test de mutation               | Filtre de boutique retiré dans la lecture d'une caisse : le test d'isolation échoue |
  | lint, typecheck, build, format | OK                                                                                  |

- **Limites** :
  - une vente faite hors ligne et envoyée après la clôture de son jour ressort en écart à la clôture suivante : la page conseille d'envoyer les ventes avant de clôturer ;
  - une seule caisse espèces par boutique ; achats de marchandises (entrées de stock) non reliés à la trésorerie : les saisir en dépense « Achat de marchandises » ;
  - les ventes d'avant cette phase n'ont pas de prix d'achat figé : elles sont hors marge ;
  - pas de justificatif photo des dépenses (Phase 14) ; dépenses et clôtures en ligne uniquement ;
  - soldes et statistiques calculés à chaque lecture : à remplacer par des agrégats si une boutique accumule un très grand nombre d'opérations.
- **Prochaine action recommandée** : Phase 14 (comptabilité).

## Phase 14 — Comptabilité (système minimal de trésorerie SYSCOHADA)

- **Objectif** : que le comptable retrouve un journal des recettes et dépenses et un état de fin d'exercice conformes au SYSCOHADA révisé, sans aucune saisie de plus pour le commerçant (ADR-028).
- **Statut** : **validée** par le propriétaire le 2026-10-25 (ADR-028 acceptée). Migration `20261025150000_accounting.sql` appliquée sur Supabase par le propriétaire le 2026-10-25.
- **Fonctionnalités terminées** :
  - migration : numéro de pièce des dépenses (`DEP-AAAA-NNNN`, rattrapage des dépenses existantes), justificatifs photo (une par dépense, jamais supprimée) ;
  - contrats partagés : comptes SYSCOHADA du système minimal (70, 585, 658, 758 ; 571, 55, 521), classement d'un mouvement (`accountOfMovement`), journal, état de fin d'exercice ; permission `accounting.read` ;
  - API : 6 endpoints (journal, état, exports CSV, envoi et lecture du justificatif) ; journal **calculé** à partir des mouvements de trésorerie, état cohérent par construction (variation de la trésorerie = résultat) ; numérotation des pièces partagée avec les factures ;
  - web :
    - **Comptabilité** (menu, masqué pour les vendeurs) : **Journal** de la période (date, pièce, libellé, compte, caisse, recette ou dépense, totaux) et **État de fin d'exercice** (année en cours provisoire, deux années précédentes) : recettes et dépenses par compte, résultat, trésorerie au début et à la fin, créances, stock au prix d'achat ;
    - **exports CSV** du journal et de l'état, prêts pour un tableur en français ;
    - **Dépenses** : numéro de pièce affiché, photo du justificatif (prise ou choisie, réduite sur le téléphone), « Voir le justificatif ».
- **Tests exécutés** :

  | Commande                       | Résultat                                                                                 |
  | ------------------------------ | ---------------------------------------------------------------------------------------- |
  | `pnpm test`                    | **UNIT**                                                                                 |
  | `pnpm test:integration`        | **INTEGRATION**                                                                          |
  | Playwright                     | **E2E**                                                                                  |
  | Test de mutation               | Filtre de boutique retiré dans la lecture d'un justificatif : le test d'isolation échoue |
  | Migration                      | Rattrapage des numéros vérifié sur une base jetable (dépenses sur deux années)           |
  | lint, typecheck, build, format | OK                                                                                       |

- **Limites** :
  - comptabilité de trésorerie uniquement : pas de partie double, de dettes fournisseurs, d'achats à crédit ni d'immobilisations ;
  - l'exercice ne se clôture pas encore définitivement : une dépense peut être saisie sur l'année précédente tant que ses caisses ne sont pas clôturées à cette date ;
  - stock de fin d'exercice estimé au prix d'achat **actuel** des produits ;
  - export PDF non livré (CSV seulement).
- **Prochaine action recommandée** : faire relire un export par le comptable ; Phase 15 (abonnements et quotas, sans prestataire de paiement tant que le propriétaire ne l’a pas choisi).

## Phase 15 — Offres et quotas (sans paiement en ligne)

- **Objectif** : donner à chaque boutique une offre et appliquer ses limites, sans prestataire de paiement tant que le propriétaire ne l'a pas choisi (ADR-029).
- **Statut** : **validée** par le propriétaire le 2026-10-25 (ADR-029 acceptée). Migration `20261025170000_plans.sql` appliquée sur Supabase par le propriétaire le 2026-10-25. Pas de prestataire de paiement pour l’instant (décision du propriétaire).
- **Fonctionnalités terminées** :
  - migration : offres (Gratuit, Essentiel 5 000 F, Pro 15 000 F, grille choisie par le propriétaire), abonnement par boutique (Gratuit à la création, Pro pour les boutiques existantes), limites de l'offre recopiées dans les plafonds de la boutique par trigger, nouveau plafond de personnes, demandes de changement d'offre jamais supprimées ;
  - contrats partagés : offres, abonnement, demande ; permissions `subscription.read` et `subscription.manage` ;
  - API : 4 endpoints (offres, abonnement, demande, annulation) ; plafond de personnes vérifié à l'invitation, à l'acceptation et à la réactivation ; messages de limite qui renvoient vers « Abonnement » ;
  - web : page **Abonnement** (menu, propriétaire et gérants) : offre actuelle, jauges d'utilisation (produits, personnes, téléphones), comparaison des offres, « Demander cette offre » pour le propriétaire, demande en cours et annulation.
- **Tests exécutés** :

  | Commande                       | Résultat                                                                                                       |
  | ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
  | `pnpm test`                    | **UNIT**                                                                                                       |
  | `pnpm test:integration`        | **INTEGRATION**                                                                                                |
  | Playwright                     | **E2E**                                                                                                        |
  | Migration                      | Boutique existante passée en Pro avec ses limites, nouvelle boutique en Gratuit : vérifié sur une base jetable |
  | lint, typecheck, build, format | OK                                                                                                             |

- **Limites** :
  - **pas de paiement en ligne** : une demande de changement d'offre est traitée à la main par la plateforme (mise à jour de `subscriptions`) jusqu'au choix du prestataire et à l'administration de la plateforme (Phase 16) ;
  - pas de facturation de l'abonnement, d'essai gratuit ni d'offre annuelle ;
  - une boutique existante qui avait plus de 10 téléphones de caisse les garde mais ne peut plus en ajouter.
- **Prochaine action recommandée** : Phase 16 (administration de la plateforme, dont le traitement des demandes de changement d’offre).

## Phase 16 — Administration de la plateforme et observabilité

- **Objectif** : traiter les demandes d'offre, voir la santé de la plateforme et agir sur une boutique, sans jamais lire son contenu (ADR-030).
- **Statut** : **validée** par le propriétaire le 2026-10-25 (ADR-030 acceptée). Migration `20261025190000_platform_admin.sql` appliquée sur Supabase par le propriétaire le 2026-10-25 ; le premier administrateur s’ajoute en SQL (`insert into app.platform_admins …`).
- **Fonctionnalités terminées** :
  - migration : administrateurs de la plateforme et seuils des alertes en base, suspension datée et motivée d'une boutique, demandes d'offre refusables, lots et refus de synchronisation enregistrés (ajout seul) ;
  - API : 10 endpoints `/admin/*` derrière une garde relue en base ; tableau de bord, boutiques, fiche, changement d'offre, suspension et réactivation, demandes (acceptation, refus), synchronisation ; `/me` indique si la personne administre la plateforme ; la synchronisation enregistre chaque lot et chaque refus ;
  - web : espace **Administration** (`/admin`, lien réservé aux administrateurs) : tableau de bord avec alertes, boutiques (recherche, fiche, offre, suspension), demandes d'offre (accepter, refuser), synchronisation (envois par jour, motifs de refus, téléphones silencieux) ;
  - historique des boutiques : actions de la plateforme affichées « Nagaw (plateforme) » ; **toutes les actions** des phases 9 à 16 ont maintenant un libellé en français (elles s'affichaient avec leur clé technique), vérifié par un test.
- **Tests exécutés** :

  | Commande                       | Résultat                                                    |
  | ------------------------------ | ----------------------------------------------------------- |
  | `pnpm test`                    | **UNIT**                                                    |
  | `pnpm test:integration`        | **INTEGRATION**                                             |
  | Playwright                     | **E2E**                                                     |
  | Test de mutation               | Garde d'administration neutralisée : le test d'accès échoue |
  | lint, typecheck, build, format | OK                                                          |

- **Limites** :
  - les alertes s'affichent dans le tableau de bord ; aucun envoi (e-mail, SMS, WhatsApp) tant qu'un prestataire n'est pas choisi ;
  - les administrateurs s'ajoutent et se retirent en SQL ;
  - une boutique suspendue disparaît de la liste de ses membres, sans message qui l'explique dans leur espace ;
  - métriques HTTP (erreurs, latence par route) : celles de Vercel, pas dans l'application.
- **Prochaine action recommandée** : Phase 17 (sécurité, tests, stabilisation).

## Phase 17 — Sécurité, tests, stabilisation

- **Objectif** : vérifier automatiquement chaque règle de sécurité avant le pilote, pour qu'aucune phase future ne puisse la casser sans que la CI le voie (ADR-031).
- **Statut** : **validée** par le propriétaire le 2026-10-25 (ADR-031 acceptée). Aucune migration.
- **Fonctionnalités terminées** :
  - **inventaire des routes de l'API** : un test énumère les **ROUTES** routes et vérifie 401 sans session, 404 pour un non-membre sur toute route de boutique, 403 pour l'administration ; exceptions listées une à une ;
  - **aucun secret dans le navigateur** : build CI avec des valeurs leurres, puis recherche des leurres et des formes de clés privilégiées (`service_role`, clé secrète Supabase, URL Postgres) dans le JavaScript client et les pages pré-rendues ; exception gitleaks limitée aux leurres ;
  - **dépendances** : 2 vulnérabilités « high » corrigées (`body-parser`, `multer`, dépendances de NestJS) ; audit en CI ;
  - **en-têtes de sécurité** sur toutes les pages du site (cadre interdit, `nosniff`, HSTS, référent, caméra seule autorisée, `base-uri`, `form-action`, `object-src`) ;
  - **performance** : budget de poids des pages clés vérifié en end-to-end ; mesure sur téléphone simulé lent (processeur ÷ 4, « Fast 3G ») : caisse utilisable en 4,2 s au premier chargement, 1,1 s ensuite ;
  - **robustesse** : sous forte charge, des connexions à la base dépassaient leur délai et répondaient 500 (découvert par des tests d'intégration instables) ; une base injoignable répond désormais **503 « réessayez »** (`DATABASE_UNAVAILABLE`), que la caisse hors ligne reporte ; délai de connexion réglable (`DATABASE_CONNECT_TIMEOUT_MS`, 5 s par défaut) ;
  - **exploitation** : `docs/OPERATIONS.md` réécrit (ce qui est en place, procédures : administrateurs, téléphone perdu ou volé, suspension, changement d'offre, rotation d'un secret, dépendance vulnérable).
- **Tests exécutés** :

  | Commande                       | Résultat                                                                                                                |
  | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
  | `pnpm test`                    | **UNIT**                                                                                                                |
  | `pnpm test:integration`        | **INTEGRATION**                                                                                                         |
  | Playwright                     | **E2E**                                                                                                                 |
  | `pnpm check:bundle`            | Aucun secret dans 625 fichiers servis (build avec leurres) ; contrôle négatif : leurre et jeton `service_role` détectés |
  | `pnpm audit`                   | Aucune vulnérabilité connue                                                                                             |
  | Tests de mutation              | Permission retirée d'une route : l'inventaire échoue                                                                    |
  | lint, typecheck, build, format | OK                                                                                                                      |

- **Limites** :
  - pas encore de CSP sur les scripts (Next.js demanderait des nonces) ;
  - pas de limitation de débit dans l'application (API sans état sur Vercel) ;
  - performance mesurée sur téléphone simulé, pas encore sur un appareil réel d'entrée de gamme (à faire pendant le pilote).
- **Prochaine action recommandée** : Phase 18 (déploiement et pilote).

## Phase 18 — Déploiement et pilote

- **Objectif** : préparer le pilote avec des boutiques réelles : faire remonter chaque difficulté, vérifier chaque déploiement, donner un plan et un protocole de test (ADR-032).
- **Statut** : outillage **validé** par le propriétaire le 2026-10-25 (ADR-032 acceptée) ; migration `20261025210000_feedback.sql` appliquée sur Supabase, fusion dans `main` (PR #17). **Le pilote lui-même reste à mener** (boutiques, sauvegardes, séances avec des commerçants : voir `docs/PILOT.md`).
- **Fonctionnalités terminées** :
  - **« Donner mon avis »** dans le menu de toute personne d'une boutique : problème, idée ou question, avec la page d'où elle écrit ; ses messages et les réponses de l'équipe ; **Administration → Avis** pour lire, répondre et clore ; messages jamais modifiés ni supprimés ;
  - **test de fumée de la production** (`pnpm smoke`), en lecture seule : 10 vérifications, toutes réussies sur la production le 2026-10-25 ; workflow GitHub `smoke.yml` déclenché par le statut « Vercel – nagaw-web » réussi sur `main` (vérifié le 2026-10-25 : lancé seul au premier déploiement de production après la fusion, 10 vérifications réussies) ;
  - **`docs/PILOT.md`** : organisation proposée, préparatifs du propriétaire (sauvegardes, restauration testée, parcours complet sur vrais téléphones), accueil d'une boutique, suivi quotidien, protocole de test utilisateur avec grille d'observation, critères de réussite, état de chaque critère d'acceptation du MVP.
  - **tableau de bord** (`/espace`, demande du propriétaire du 2026-10-25) : les six chiffres clés en premier (chiffre d'affaires, nombre de ventes, panier moyen, marge brute, dépenses, bénéfice estimé), chacun dans une couleur foncée de module et comparé à la période d'avant ; période au choix (ce mois par défaut) ; ventes du jour, chiffre d'affaires par jour, produits qui rapportent le plus et qui ne se vendent pas, moyens de paiement, trésorerie, état du stock ; bouton flottant « Vendre » ; un vendeur ne voit ni l'argent ni les statistiques. Aucun nouvel endpoint : `/stats/summary`, `/stock/summary`, `/treasury` ;
- **Tests exécutés** :

  | Commande                       | Résultat                  |
  | ------------------------------ | ------------------------- |
  | `pnpm test`                    | **UNIT**                  |
  | `pnpm test:integration`        | **INTEGRATION**           |
  | Playwright                     | **E2E**                   |
  | `pnpm smoke` (production)      | 10 vérifications réussies |
  | lint, typecheck, build, format | OK                        |

- **Limites** :
  - l'équipe n'est pas prévenue d'un nouvel avis (aucun prestataire d'envoi) : consulter **Administration → Avis** chaque jour ;
  - le parcours complet du MVP sur le **backend réel** se fait à la main (étape 5 des préparatifs), les tests de bout en bout automatisés tournant contre un faux backend ;
  - sauvegardes et restauration dépendent du plan Supabase (à activer par le propriétaire).
- **Prochaine action recommandée** : suivre les préparatifs de `docs/PILOT.md` (sauvegardes, restauration testée, parcours complet sur vrais téléphones) avant d'accueillir la première boutique. Les anciennes phases 8 (approbations), 9 (outils), 10 (documents) et 11 (notifications, planification) sont remplacées par les phases boutique de `docs/ROADMAP.md`.

## Après la Phase 18 — Limites de produits des offres

- **Objectif** : appliquer la nouvelle grille du propriétaire (2026-10-26, ADR-033) : Gratuit 3 produits, Essentiel 10, Pro sans limite.
- **Statut** : livré sur la branche `claude/offres-limites-produits`, **en attente de validation**. La migration `20261026090000_plan_product_limits.sql` doit être appliquée sur Supabase avant la fusion.
- **Fonctionnalités terminées** : plafond vide (`null`) pour « sans limite », dans l'offre et dans la boutique ; « Produits sans limite » dans « Abonnement » et l'administration ; pas d'alerte de quota sans plafond ; produits existants gardés.
- **Tests** : intégration (grille, refus du 4ᵉ produit en Gratuit, 11 produits en Pro), bout en bout (page « Abonnement »).

## Après la Phase 18 — Référencement et guides

- **Objectif** : rendre le site trouvable sur Google et cité par les assistants IA (demande du propriétaire du 2026-10-26, ADR-035).
- **Statut** : livré sur la branche `claude/seo-blog`, **en attente de validation**. Aucune migration.
- **Fonctionnalités terminées** :
  - **20 guides** sous `/blog` (gestion, ventes et caisse, stock, argent, factures et comptabilité, par type de boutique), chacun avec « En bref », sommaire, tableaux, questions fréquentes, liens vers les guides voisins et appel à créer sa boutique ; index par thème ; section « Guides » et lien dans le menu de l'accueil ;
  - **SEO technique** : `metadataBase`, canoniques, Open Graph, images de partage générées, `robots.txt`, `sitemap.xml`, prévisualisations non indexables, guides servis sans passer par le proxy Supabase ;
  - **GEO** : `llms.txt`, robots des assistants IA admis sur les pages publiques, données structurées JSON-LD (organisation, site, application et ses offres, FAQ, articles, fil d'Ariane), question « Qu'est-ce que Nagaw Business ? » sur l'accueil.
- **Tests** : unitaires (analyse du Markdown, cohérence des 20 articles : liens internes, slugs, longueurs, structure ; politique d'indexation, échappement du JSON-LD) ; bout en bout sur ordinateur et mobile (accueil → guides, liste, article, 404, robots, plan du site, `llms.txt`, axe sur `/blog` et un article).
- **Limites** :
  - le contenu fiscal et comptable (mentions de facture, TVA, SYSCOHADA) est général et le dit : à faire relire par un comptable avant une large diffusion ;
  - l'image de partage utilise la police par défaut de `next/og`, pas Nunito ;
  - le référencement réel dépend aussi d'actions hors du code : déclarer le site et le plan du site dans Google Search Console et Bing Webmaster Tools, choisir un nom de domaine définitif (`SITE_URL`).

## Après la Phase 18 — Audit d'accessibilité (WCAG 2.2 AA)

- **Objectif** : corriger les défauts trouvés par l'audit d'accessibilité du 2026-10-26 (relecture du code et contrastes de tous les jetons ; pas encore de test avec TalkBack ou NVDA).
- **Statut** : livré sur la branche `claude/accessibilite-audit`, **en attente de validation**. Aucune migration, aucun endpoint.
- **Corrections** :
  - **caisse** : les tuiles produit n'ont plus d'`aria-label` qui masquait la rupture, le stock restant et la quantité déjà dans le panier ; chaque ajout ou retrait est annoncé (« Riz ajouté. 3 dans le panier. ») par une zone `role="status"` toujours présente ; le focus suit les étapes (titre « Panier » après « Encaisser », recherche au retour, confirmation après la vente, titre « Vendre » après « Nouvelle vente ») ; message sous une quantité ou une remise refusée ; libellés visibles pour le paiement en plusieurs fois ; « À rendre » annoncé de façon fiable, le total n'est plus relu à chaque touche ; marge basse pour que « Encaisser » ne cache plus la dernière rangée (2.4.3, 3.3.1, 3.3.2, 4.1.2, 4.1.3) ;
  - **menu « Plus »** : `<dialog>` natif modal, le focus ne peut plus en sortir (2.4.3) ;
  - **choix de la boutique** : le bouton « Ouvrir » l'applique, choisir dans la liste ne recharge plus la page (3.2.2) ; _remplacé le 2026-10-26 à la demande du propriétaire : le choix de la boutique quitte le menu pour Paramètres → « Mes boutiques » (la barre latérale affiche seulement le nom de la boutique ouverte) ; la boutique choisie s'ouvre aussitôt, ce qu'annonce une phrase liée à la liste (3.2.2) ; le bouton ne reste que sans JavaScript_ ;
  - **focus visible** : anneau blanc sur les fonds colorés (bande verte de l'accueil, boutons sur tuiles foncées, liste de la barre latérale) ; `scroll-padding` pour qu'un élément ne passe plus sous les barres fixes (2.4.7, 2.4.11) ;
  - **formulaires** : après une réponse en erreur, le focus va au premier champ en erreur (`ActionForm`) ; textes d'exemple à 7,5:1 (1.4.3).
- **Tests** : bout en bout (annonce et nom accessible des tuiles, focus après « Encaisser », Tab qui reste dans le menu « Plus », bouton « Ouvrir ») ; suite complète Playwright, unitaires, intégration, lint, typecheck et build réussis.
- **Limites** : un test avec un lecteur d'écran réel sur un Android d'entrée de gamme reste à faire (parcours de vente complet), ainsi qu'un zoom à 200 % sur la caisse et les factures.

## Après la Phase 18 — Notifications, accès des vendeurs et contrôle du stock à la vente

- **Objectif** : demande du propriétaire du 2026-10-26 ; choix faits le même jour (voir ADR-036, acceptée).
- **Statut** : **validé** par le propriétaire le 2026-10-26, fusion dans `main` autorisée. La migration `20261026120000_notifications_seller_access.sql` doit être appliquée sur Supabase avant la fusion. Notifications push et tâche planifiée **non vérifiées en déploiement** : elles demandent `VAPID_*` et `CRON_SECRET` sur Vercel (voir `docs/DEPLOYMENT.md`).
- **Fonctionnalités terminées** :
  - **caisse** : « Stock insuffisant » sous la ligne qui dépasse le stock connu du téléphone ; « Corriger le stock » (quantité comptée, raison) ; sinon « Vendre quand même » ; le stock du téléphone suit les ventes et corrections pas encore envoyées ; correction envoyée avant la vente (`stock_correction`), refusée au-delà du plafond de la boutique pour un vendeur ;
  - **API** : vente toujours acceptée, marquée « Stock à vérifier » (`stockReview`) si elle dépasse le stock du serveur ; corrections en mouvement `adjustment`, auditées ; badges « Stock à vérifier » dans les ventes ;
  - **vendeurs** : entrées de marchandise sur la fiche produit, lecture des factures et devis, préparation et suivi des devis, carte « Mes ventes » (aujourd'hui, 7 jours, panier moyen, meilleurs produits) sur le tableau de bord ;
  - **notifications** : cloche avec le nombre de non lues (barre latérale et en-tête mobile), page `/espace/notifications` (marquer lu, ouvrir la page concernée, plus anciennes), page « Ce que je reçois » (sujets selon le rôle, téléphone ou non, activation du push sur ce téléphone) ; seuils dans Paramètres → « Alertes et stock » ;
  - **événements notifiés** : stock bas et épuisé (au franchissement), vente à vérifier (prix ou stock), correction de stock et entrée de marchandise faites par un vendeur, opérations refusées à l'envoi, client proche de son plafond, ventes, factures et dépenses du jour (regroupées) ; chaque jour : résumé du soir, produits bientôt épuisés, crédits en retard ;
  - **service worker** : affichage des messages push, ouverture de la page concernée (pages de l'application seulement).
- **Tests exécutés** :

  | Commande                                    | Résultat                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
  | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `pnpm lint`, `pnpm typecheck`, `pnpm build` | OK                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
  | `pnpm test`                                 | OK (shared 67, api 49 dont 15 règles de notification, web 135 dont stock local, liens sûrs, push du service worker)                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
  | `pnpm test:integration`                     | 167 tests OK sur Postgres construit depuis les migrations, dont 17 nouveaux (`notifications.integration-spec.ts`) : vente au-delà du stock, franchissement du seuil une seule fois, correction du vendeur (rejeu, plafond, interdiction, audit), entrée de marchandise, regroupement, lecture limitée à ses propres notifications, préférences dans les droits du rôle, seuils réservés aux gérants, chiffres du vendeur, journée préparée une seule fois, tâche planifiée fermée sans secret, navigateurs push, isolation entre boutiques, garde de la table en base |
  | `pnpm format:check`                         | fichiers modifiés conformes ; sur ce poste Windows (`core.autocrlf=true`), la vérification globale signale aussi des fichiers non touchés, à cause des fins de ligne CRLF du dossier de travail (l'index est en LF)                                                                                                                                                                                                                                                                                                                                                   |
  | Playwright                                  | nouveaux scénarios écrits (`e2e/app/notifications.spec.ts`), **non validés localement** : sur ce poste, le premier test de chaque fichier échoue aussi sur `main` (la caisse ou la session ne se chargent pas au premier passage) ; à vérifier en CI                                                                                                                                                                                                                                                                                                                  |

- **Tests modifiés** (règles changées par la décision du propriétaire, pas désactivées) : un vendeur peut enregistrer une entrée de marchandise (`catalog`), lire les factures (`documents`, `permissions`, onglets de navigation).
- **Problèmes connus** : un push interrompu en cours d'envoi n'est pas renvoyé ; sur iPhone, le push exige l'application installée ; les notifications ne sont pas purgées ; en développement (`next dev`), le service worker n'est pas enregistré, le réglage du push reste donc sur « Vérification… ».
- **Actions du propriétaire avant la mise en production** : appliquer la migration ; générer les clés VAPID et créer `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` et `CRON_SECRET` sur le projet `nagaw-api` ; tester sur un vrai téléphone Android l'activation du push et la réception d'une alerte de stock.

## Après la Phase 18 — Proposer l'installation de l'application

- **Objectif** : demande du propriétaire du 2026-10-26 : proposer l'installation quand l'application n'est pas installée, puis un bouton dans le menu si la proposition est fermée sans installer.
- **Statut** : livré sur la branche `claude/installer-app`, en attente de fusion. Aucune migration, aucun endpoint.
- **Fonctionnement** :
  - dans l'espace connecté, une boîte de dialogue « Installer Nagaw Business » s'ouvre une fois quand le navigateur peut installer l'application (Chrome, Edge : événement `beforeinstallprompt`, capturé dès le chargement de la page) ; « Installer » ouvre l'installation du navigateur ;
  - sur iPhone et iPad (Safari, qui n'a pas d'installation automatique), la boîte montre les deux gestes : « Partager », puis « Sur l'écran d'accueil » ;
  - fermée sans installer (« Plus tard », Échap, ou refus dans la fenêtre du navigateur), elle ne revient plus (choix gardé sur le téléphone) et un bouton « Installer l'application » apparaît dans le menu (barre latérale sur ordinateur, menu « Plus » sur téléphone) ;
  - rien n'est proposé quand l'application est ouverte depuis l'écran d'accueil ou vient d'être installée.
- **Tests** : unitaires (détection installée, installation proposée, iPhone Safari, autres navigateurs iOS) ; lint, typecheck, build.
- **Limites** : après un refus dans la fenêtre du navigateur, Chrome ne repropose l'installation qu'au chargement d'une page suivante (le bouton revient alors) ; non vérifié sur un vrai téléphone.
- **Complément du 2026-12-03** (branche `claude/installer-des-l-accueil`) : la boîte « Installer Nagaw Business » s'ouvre aussi **dès l'arrivée sur le site public** (page d'accueil) et sur les pages de compte (connexion, inscription, invitation…), plus seulement dans l'espace connecté. Mêmes règles : rien si l'application est déjà ouverte depuis l'écran d'accueil, une seule proposition par téléphone. Tests de bout en bout ajoutés (`e2e/pwa.spec.ts` : iPhone, Android avec installation simulée, application déjà installée). Limite : sur iPhone, Safari ne peut pas savoir si l'application est déjà sur l'écran d'accueil ; la boîte peut donc s'ouvrir une fois dans Safari chez quelqu'un qui l'a installée.
- **Vidéo iPhone** (2026-12-03, même branche) : sur Safari (iOS 26 et plus ancien), la boîte montre une vidéo de 30 s des gestes, avec voix off française (ElevenLabs, voix « Perle ») et sous-titres, au-dessus des étapes écrites. Rien n'est téléchargé avant « Lecture » (image d'environ 20 ko), la durée et le poids (environ 0,5 Mo) sont affichés. Animation dessinée (téléphone générique, pas d'image d'Apple), fabriquée par `scripts/install-videos` (voir son README). Chrome, Edge et Instagram gardent les étapes écrites. Non vérifié sur un vrai iPhone.

## Après la Phase 18 — La caisse s'ouvre dans toutes les circonstances (ADR-037)

- **Statut** : livré sur la branche `claude/caisse-toujours-ouverte`, en attente de fusion. Aucune migration.
- **Changements** : un nouveau téléphone n'est plus refusé quand l'offre est à son nombre d'appareils (dépassement inscrit dans l'historique) ; la caisse s'ouvre avec la copie du téléphone quelle que soit l'erreur du serveur ; sans copie, nouvel essai automatique toutes les 15 s et au retour du réseau.
- **Tests** : intégration (abonnements : un téléphone au-delà de l'offre est accepté) ; lint, typecheck, unitaires, build.

## Après la Phase 18 — Unités de vente et prix négocié (ADR-038), étape 1

- **Objectif** : demande du propriétaire du 2026-10-28 : vendre un article dans plusieurs unités (sac et kilo, pièce de tissu et mètre) et garder le prix réellement payé après négociation.
- **Statut** : étape 1 (base, contrats, API, tests) livrée sur la branche `claude/multi-unites-prix-negocie`, en attente de validation. Étapes 2 (écrans) et 3 (entrées, inventaire, factures et statistiques) à valider.
- **Migration** : `20261028090000_product_units.sql` : table `product_units` (facteur immuable par trigger), colonnes d'unité et de prix négocié de `sale_lines` (`base_quantity` calculée), `max_product_units` et `seller_can_sell_below_cost` sur `organizations`, `max_discount_basis_points` sur `organization_memberships`, `organizations.seller_max_discount_basis_points` n'est plus lue (gardée pour que l'API en production continue de fonctionner une fois la migration appliquée ; à supprimer par une migration ultérieure). La migration est uniquement additive.
- **API** :
  - `POST /products/:id/units`, `PATCH /products/:id/units/:unitId` ; les produits renvoient leurs unités actives ; la recherche par code-barres trouve aussi celui d'une unité ;
  - une ligne de vente (en ligne et hors ligne) accepte `productUnitId` et `agreedTotal` ; le stock sort dans l'unité de stock ; le coût de la ligne est celui de l'unité ;
  - limite de réduction par personne (vide = sans limite), réglable par `PATCH /organizations/current/members/:userId` ; vente sous le prix d'achat refusée aux vendeurs sauf réglage, signalée aux gérants ;
  - statistiques et chiffres du vendeur comptés dans l'unité de stock ; facture d'une vente avec les négociations dans la remise.
- **Web** : le ticket et le détail d'une vente affichent l'unité de vente (« 2 × sac de 50 kg ») et « Prix convenu avec le client, au lieu de … » ; la caisse envoie les nouveaux champs (unité de stock, sans négociation) et le stock local tient compte du facteur. Aucun écran de saisie dans cette étape.
- **Tests exécutés** :

  | Commande                                    | Résultat                                                                                                                                                                                                                                                                                                                        |
  | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `pnpm lint`, `pnpm typecheck`, `pnpm build` | OK                                                                                                                                                                                                                                                                                                                              |
  | `pnpm test`                                 | OK (shared 75 dont 8 nouveaux : montant convenu, remise répartie, vente pour un montant, mesure de la réduction, conversion d'unité, facteur immuable ; api 49 ; web 139)                                                                                                                                                       |
  | `pnpm test:integration`                     | 177 tests OK, dont 10 nouveaux (`product-units.integration-spec.ts`) : création et rejeu, nom, code-barres partagé, nombres entiers, plafond, facteur immuable (API et base), isolation entre boutiques, sortie de stock convertie, coût de l'unité, prix convenu, facture, limite par vendeur, vente à perte, vente hors ligne |
  | `pnpm format:check`                         | fichiers modifiés conformes ; la vérification globale signale les fichiers non touchés en CRLF sur ce poste (`core.autocrlf=true`)                                                                                                                                                                                              |

- **Tests modifiés** (règle changée par la décision du propriétaire, pas désactivés) : la limite de remise de 10 % des vendeurs devient une limite par personne, vide par défaut (`sales`, `sync`).
- **Actions du propriétaire** : valider l'étape 1 ; appliquer la migration en production à la fusion. Effet immédiat : les vendeurs n'ont plus la limite de 10 % de remise, mais ne peuvent plus vendre sous le prix d'achat.

## Après la Phase 18 — Unités configurables et règles de négociation (ADR-038), étape 2

- **Objectif** : demande du propriétaire du 2026-10-28 : « unités configurables et règles de négociation configurables ; à la vente on peut choisir des sous-multiples, multiples ou autres unités logiques ». Choix : conversions automatiques et modèles de la boutique, prix calculé modifiable, règles par vendeur, écrans compris.
- **Statut** : livrée sur la branche `claude/multi-unites-prix-negocie` avec l'étape 1, en attente de validation. La migration de l'étape 1, non fusionnée, a été complétée (pas de seconde migration).
- **Base** : `unit_templates` (plafond `max_unit_templates`) ; `product_units.sale_price` facultatif (prix calculé) ; `sale_lines.price_basis` ; le coût d'une ligne est gardé par unité de stock (× `base_quantity` dans la marge).
- **API** : conversions standard sur une ligne de vente (`conversion` : `g`, `kg`, `cl`, `ml`, `litre`, `cm`), en ligne et hors ligne ; `GET/POST/PATCH /unit-templates` ; `sellerCanSellBelowCost` dans `/notifications/settings` ; la liste des boutiques d'une personne (`/me`) donne sa propre limite de réduction ; facture d'une ligne au prix calculé reprise dans l'unité de stock.
- **Web** :
  - **caisse** : un produit qui a plusieurs unités ouvre le choix de l'unité (« kg », « g », « Sac de 50 kg ») ; une ligne par produit et par unité ; « Changer le prix » sur chaque ligne (montant convenu, « Servir pour ce montant » qui calcule la quantité, « Remettre le prix affiché ») ; prix barré et réduction totale affichés ; la limite de la personne et la règle du prix d'achat sont vérifiées avant la vente, avec le motif ; le stock demandé est additionné sur toutes les unités d'un produit ; le ticket local garde l'unité et le prix convenu ;
  - **fiche produit** : section « Unités de vente » (unité de stock, conversions automatiques, unités du produit avec prix fixe ou calculé), ajout depuis un modèle, changement de prix, retrait ;
  - **Produits → Unités** : conversions automatiques et modèles de la boutique (ajout, retrait) ;
  - **Équipe** : colonne et champ « Baisse de prix maximale (%) », vide = sans limite ;
  - **Paramètres** : « Les vendeurs peuvent vendre sous le prix d'achat ».
- **Tests exécutés** :

  | Commande                                    | Résultat                                                                                                                                                                                                                                                                                        |
  | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `pnpm lint`, `pnpm typecheck`, `pnpm build` | OK                                                                                                                                                                                                                                                                                              |
  | `pnpm test`                                 | OK (shared 78 : unités proposées, prix fixe ou calculé, une unité par ligne, description d'une ligne ; api 49 ; web 143 : panier multi-unités, quantité pour un montant, limite du vendeur, prix d'achat, stock local en grammes)                                                               |
  | `pnpm test:integration`                     | 181 tests OK, dont 14 dans `product-units.integration-spec.ts` : en plus de l'étape 1, vente en grammes et sa facture, unité au prix calculé puis fixé, modèles (rejeu, nom, entiers, plafond, droits, isolation entre boutiques, retrait), réglage du prix d'achat, limite lue par la personne |
  | Playwright                                  | **non exécuté** : sur ce poste, Windows refuse le port 54400 au faux serveur (`EACCES`) ; les parcours de caisse sont à vérifier en CI                                                                                                                                                          |

- **Tests retirés** : `shortagesOf` (stock local) n'est plus utilisé ; le calcul du stock demandé sur toutes les unités d'un produit (`wantedStock`) le remplace et est testé.
- **Limites** : entrées et inventaire toujours saisis dans l'unité de stock ; devis et factures saisis à la main sans unité de vente (étape 3).

## Après la Phase 18 — Un seul administrateur de la plateforme (ADR-039)

- **Objectif** : demande du propriétaire du 2026-10-29 : un « super admin unique » pour l'administration de la plateforme (l'espace `/admin` existe depuis la Phase 16, ADR-030).
- **Statut** : livrée sur la branche `claude/super-admin-unique`, en attente de validation. La migration n'est **pas encore appliquée** sur Supabase.
- **Base** : migration `20261029090000_single_platform_admin.sql`, index unique `platform_admins_single` : au plus un administrateur, même en SQL. Elle ne nomme aucun compte et ne contient aucun mot de passe.
- **Production (fait le 2026-10-29, à la demande du propriétaire)** : le compte existant `senghor.pape912@hotmail.com` a reçu le mot de passe choisi par le propriétaire (API d'administration de Supabase Auth, e-mail confirmé) et a été ajouté à `app.platform_admins`, seule ligne de la table. Ce compte est aussi propriétaire de la boutique « Habib comptoir », ce qui s'écarte de ADR-030 (« un administrateur n'est membre d'aucune boutique ») : rien ne l'interdit techniquement, à trancher par le propriétaire.
- **Tests** : l'administrateur des tests d'intégration est créé une fois par la mise en place commune (`platformAdmin()`), partagé par `admin` et `feedback` ; nouveau test « keeps a single platform administrator, even in SQL ».
- **Procédure** : `docs/OPERATIONS.md`, « Changer l'administrateur de la plateforme ».

## Après la Phase 18 — Le super administrateur prend la main (ADR-040), étape 1

- **Objectif** : demande du propriétaire du 2026-10-29 : « le super admin peut prendre le contrôle de tous les comptes ». Choix : entrer dans une boutique, se connecter à la place d'un utilisateur, gérer les comptes ; droits du propriétaire ; inscrit dans l'historique, sans limite de durée.
- **Statut** : étape 1 (entrer dans une boutique) livrée sur la branche `claude/super-admin-unique`, en attente de validation ; migration **non appliquée** sur Supabase. Étapes 2 (gérer les comptes) et 3 (se connecter à la place d'un utilisateur) à faire.
- **Base** : migration `20261029100000_platform_shop_access.sql` : table `platform_shop_accesses` (l'API ne peut que fermer un accès) ; trigger `audit_logs_mark_platform_actor`.
- **API** : `POST /admin/shops/:id/access` (motif) et `/access/close` ; `TenantGuard` accepte l'administrateur qui a un accès ouvert, avec le rôle propriétaire ; `/me` liste ces boutiques après les siennes, avec `platformAccess: true` ; la fiche d'une boutique donne l'accès ouvert (`access`).
- **Web** : carte « Entrer dans la boutique » sur la fiche d'administration (motif, puis l'espace de la boutique s'ouvre) ; dans la boutique, bandeau « Vous êtes dans … en tant que Nagaw (plateforme) » avec « Quitter la boutique » ; libellés de l'historique.
- **Tests exécutés** :

  | Commande                                    | Résultat                                                                                                                                                                                                                                                                           |
  | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `pnpm lint`, `pnpm typecheck`, `pnpm build` | OK                                                                                                                                                                                                                                                                                 |
  | `pnpm test`                                 | OK (shared 78, api 49, web 144)                                                                                                                                                                                                                                                    |
  | `pnpm test:integration`                     | 183 tests OK, dont « enters a shop with a reason… » : refus à un non-administrateur, motif obligatoire, double ouverture, droits du propriétaire dans la seule boutique ouverte (l'autre reste en 404), équipe inchangée, action signée « plateforme », sortie, boutique suspendue |
  | `pnpm format:check`                         | échoue sur ce poste Windows pour tout le dépôt (fins de ligne CRLF de l'extraction) ; les fichiers modifiés sont conformes                                                                                                                                                         |
  | Playwright                                  | **non exécuté** sur ce poste (port refusé par Windows, voir plus haut)                                                                                                                                                                                                             |

- **Limites (étape 1)** : seul l'historique est vérifié pour afficher « Nagaw (plateforme) » ; les autres écrans qui nomment un auteur d'après l'équipe de la boutique ne connaissent pas l'administrateur (non vérifié écran par écran) ; l'accès n'expire pas seul (choix du propriétaire).

## Après la Phase 18 — Tableau de bord, finances et statistiques de la plateforme (ADR-041)

- **Objectif** : demande du propriétaire du 2026-10-29 : « améliorer la présentation de l'administration, ajouter des graphiques statistiques, les finances ».
- **Statut** : livré sur la branche `claude/super-admin-unique`, en attente de validation. Migration `20261029120000_admin_finances_indexes.sql` (deux index, sans changement de données) **non appliquée** sur Supabase : les pages fonctionnent sans elle, elle n'accélère que les calculs.
- **API** : `GET /admin/finances` (revenu mensuel attendu, par offre, demandes en attente, 12 mois reconstitués d'après l'historique des offres et des suspensions, montées et descentes d'offre) ; `GET /admin/activity` (ventes de toutes les boutiques sur 30 jours, boutiques qui vendent, créations par mois, cinq boutiques qui vendent le plus).
- **Web** :
  - **présentation** : barre latérale sombre avec la page en cours marquée (boutons qui passent à la ligne sur téléphone), lien « Mon espace » et déconnexion regroupés ;
  - **tableau de bord** : alertes en tête (ou « Aucune alerte »), quatre chiffres clés (revenu mensuel prévu et son évolution, boutiques payantes, boutiques qui vendent, ventes sur 30 jours), graphique des ventes par jour, répartition des offres, croissance par mois, boutiques qui vendent le plus, comptes et synchronisation ;
  - **Finances** (nouvelle page) : bandeau « montants attendus, pas encaissés », chiffres clés (revenu mensuel, sur un an, par boutique payante, part de boutiques payantes), revenu prévu sur 12 mois, revenu par offre, demandes en attente, détail par offre, changements d'offre par mois ;
  - **Synchronisation** : chiffres clés et graphique empilé acceptées / refusées à la place du long tableau (le tableau reste sous le graphique) ;
  - composant `ColumnChart` (une série ou plusieurs empilées, une seule échelle, légende, survol, tableau des chiffres) et `ShareBar` ; jetons `--chart-1` à `--chart-3` vérifiés en clair et en sombre.
- **Tests exécutés** :

  | Commande                                    | Résultat                                                                                                                                                                                                                            |
  | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `pnpm lint`, `pnpm typecheck`, `pnpm build` | OK                                                                                                                                                                                                                                  |
  | `pnpm test`                                 | OK (shared 78, api 49, web 147 dont les libellés de jours et de mois)                                                                                                                                                               |
  | `pnpm test:integration`                     | 184 tests OK, deux fois de suite, dont « expects revenue from the offers, month by month from the history » : une boutique ancienne gratuite, puis Essentiel, suspendue un mois, puis Pro, reconstituée mois par mois au franc près |
  | Rendu visuel                                | **non vérifié** : l'extension de navigateur n'était pas connectée ; à regarder sur 360 px et sur ordinateur                                                                                                                         |
  | Playwright                                  | **non exécuté** sur ce poste (port refusé par Windows)                                                                                                                                                                              |

- **Correction de tests** : « approves a request… » et « rejects a request… » comptaient toutes les demandes d'offre de la base, y compris celles d'autres fichiers de tests lancés en même temps ; ils ne regardent plus que celles de leur boutique (mêmes vérifications).
- **Limites** : montants aux prix d'aujourd'hui ; aucun paiement suivi ; jours et mois en UTC ; montants d'activité dans la devise du plus grand nombre de boutiques seulement.

## Après la Phase 18 — Caisse en ligne uniquement, pour l'instant (ADR-042)

- **Objectif** : correctif demandé par le propriétaire le 2026-10-29 : un client bien connecté à internet n'arrivait pas à enregistrer ses ventes, la caisse le croyait hors ligne. Consigne : désactiver pour l'instant la caisse hors ligne, toutes les ventes enregistrées sur internet.
- **Causes trouvées** :
  - toute erreur du serveur autre que 401, 403 ou 404 lors de l'envoi des opérations (400, 409, 500, délai) était prise pour une absence de réseau : la vente restait « en attente » sans explication, et un lot refusé bloquait les suivants ;
  - un échec de l'enregistrement du téléphone comme appareil affichait l'écran « ouvrez la caisse une première fois avec internet ».
- **Web** :
  - `POST /caisse/vente` (relaie `POST /api/v1/sales`) et `POST /caisse/client` (relaie `POST /api/v1/customers`), avec la session de l'utilisateur ;
  - la caisse attend la réponse du serveur : vente enregistrée, puis ticket du serveur ; sinon le message dit « pas de connexion internet : rien n'est enregistré » ou le refus du serveur. Le même panier renvoyé garde son identifiant d'opération (pas de doublon) ;
  - ouverture avec des données fraîches seulement ; sans réseau, écran « pas de connexion » qui réessaie tout seul ; l'appareil n'est plus nécessaire pour vendre (seulement pour les corrections de stock, envoyées à l'instant) ;
  - les opérations gardées par une version précédente partent toujours à l'ouverture ;
  - textes corrigés : page « Pas de connexion », fenêtre d'installation, `llms.txt`. Le ticket local (`local-ticket.tsx`) est supprimé.
- **Tests** : `e2e/app/offline.spec.ts` décrit le nouveau comportement (vente refusée sans réseau puis enregistrée une seule fois au renvoi, caisse qui ne s'ouvre pas sans réseau). Les tests de ventes gardées sur le téléphone sont retirés avec la fonction.

  | Commande                                    | Résultat                                                    |
  | ------------------------------------------- | ----------------------------------------------------------- |
  | `pnpm lint`, `pnpm typecheck`, `pnpm build` | OK                                                          |
  | `pnpm test`                                 | OK (shared 78, api 49, web 147)                             |
  | `pnpm test:integration`                     | 184 tests OK                                                |
  | Playwright                                  | exécuté par la CI (connexion de test en échec sur ce poste) |

- **Limites** : sans internet, on ne vend plus avec l'application. Les textes du site public (accueil, référencement, image de partage) annoncent encore une caisse qui marche sans internet : à décider par le propriétaire.

## Après la Phase 18 — Correctif : les ventes échouaient avec une erreur interne (ADR-043)

- **Signalement** du propriétaire, le 2026-10-29 : « la validation de vente ne passe pas : le serveur a refusé : Une erreur interne est survenue ».
- **Cause** : la production avait la première version de la migration `20261028090000_product_units`. Le fichier avait été complété ensuite, sans être réappliqué. La colonne `sale_lines.price_basis`, écrite par chaque vente, manquait : aucune vente n'est enregistrée depuis le 2026-10-27 (dernière vente n° 14). C'était aussi la vraie cause du bug précédent, où la caisse croyait le client hors ligne.
- **Correctif** : nouvelle migration `20261029200000_product_units_catch_up.sql`, sans modification du code. Elle est protégée instruction par instruction et ajoute :
  - `sale_lines.price_basis` ;
  - la nouvelle règle `sale_lines_unit_check` ;
  - `product_units.sale_price` rendu facultatif ;
  - la table `unit_templates` avec ses index, son déclencheur, ses droits et sa politique ;
  - `organizations.max_unit_templates`.
- **Vérifications** :
  - appliquée deux fois sur une base complète : rien ne change ;
  - appliquée deux fois sur une base remise dans l'état de la production : état final attendu ;
  - comparaison du schéma de la production avec celui des migrations : colonnes, contraintes, index, déclencheurs, politiques et droits. Écarts restants : ceux que la migration corrige, plus `seller_max_discount_basis_points`, absente en production et inutilisée ;
  - corps des fonctions : tous différents. Probablement des fins de ligne, mais **non vérifié**, la lecture de la production a été refusée.
- **À faire par le propriétaire** : appliquer la migration (`supabase db push`). Les ventes repassent dès qu'elle est appliquée, sans redéploiement.

## Refonte mobile et identité de la boutique (ADR-044)

- **Demandes** du propriétaire du 2026-10-30.
- **Livré sur la branche `claude/refont-fix`, non fusionné, non déployé** :
  - « Vendre » flottant sur Accueil et Ventes ;
  - chiffres et textes qui restent dans leur cadre, avec un audit automatique de 18 écrans à 360 px ;
  - sensation d'application installée (voir ADR-044) ;
  - filtres du stock dans un panneau ;
  - filtre « Toutes » dans Ventes ;
  - pagination des ventes, produits, clients, factures, devis, dépenses et boutiques (administration) ;
  - logo de la boutique sur les PDF, les pages de document et le ticket ;
  - couleur des documents sur les PDF et le ticket ;
  - nouvelle présentation des PDF ;
  - nom complet et téléphone à la création de la boutique.
- **À faire par le propriétaire avant le déploiement** : appliquer `20261030090000_organization_logos`, puis déployer.
- **Non vérifié** : rendu sur un vrai téléphone (Android, iOS) : animations, geste de fermeture des panneaux, barre système, raccourcis de l'icône. Les tests tournent dans Chromium en émulation Pixel 7.
- **Non fait** : l'application reste une PWA : pas de publication sur les magasins d'applications (décision du propriétaire).
- **Tests exécutés** (2026-10-30, build dans les conditions de la CI) : format, lint, types, unitaires (288), intégration (191) et build verts ; e2e ordinateur 146 réussis ; e2e téléphone 142 réussis, 1 échec de délai sur la création d'une taxe, sans lien avec ce lot et réussi au nouveau passage, ainsi que les 2 tests qui le suivaient.

## Services dans le catalogue (ADR-045)

- **Demande** du propriétaire du 2026-10-30. Sur la branche `claude/refont-fix`, non fusionné, non déployé.
- **Livré** : nature « produit » ou « service », unités prestation, forfait, heure et jour, formulaire adapté, filtre « Type », menu « Produits et services ».
- **À faire par le propriétaire avant le déploiement** : appliquer `20261030100000_product_kind`.
- **Comptabilité** : ventes réparties entre 701 et 706 (ADR-046).
- **Non fait** : reprise automatique des produits existants sans stock.
- **Tests exécutés** (2026-10-30) : format, lint, types, unitaires (291), intégration (194) et build verts ; e2e publics 36 réussis ; e2e ordinateur et téléphone : aucun échec hors de `products.spec`, qui passe ensuite à 18 sur 18 sur les deux après correction de ses sélecteurs.

## Ce que vend la boutique (ADR-047)

- **Livré** sur la branche `claude/refont-fix`, non fusionné, non déployé : choix « Des produits », « Des services » ou « Les deux » à la création et dans Paramètres ; menu, listes, formulaire, Accueil, statistiques et caisse adaptés.
- **À faire par le propriétaire avant le déploiement** : appliquer `20261030110000_shop_offer` puis `20261030120000_shop_offer_default`.
- **Tests exécutés** sur la version finale (2026-10-30, build dans les conditions de la CI) : format, lint, types, unitaires (296), intégration (202) et build verts ; e2e publics 36, ordinateur 148 et téléphone 147 réussis. Des gels de 30 s ont touché l'analyse d'accessibilité sur des pages différentes d'une passe à l'autre, sur une machine chargée, sans se reproduire à la dernière passe : à surveiller en CI.

## Menu Factures / Devis (ADR-048)

- **Livré** sur la branche `claude/menu-factures-devis` : entrée de menu, pages Résumé, Factures, Devis et Nouveau, endpoint `GET /documents/stats` avec test d'isolation. Corrige aussi le bouton « Retour » d'une fiche de devis, qui menait à une page inexistante.
- **Visionneuse de PDF** (ADR-049) : aperçu des factures et devis dans l'application, avec pdf.js.
- **Retour global** (ADR-050) : un seul bouton pour toute l'application, ordinateur, téléphone et administration.
- **Changer de boutique** (ADR-051) : depuis le nom de la boutique, en un toucher.
- **Cachet et signature** (ADR-052) : dans Paramètres, imprimés sur les factures émises. Migration `20261030130000_shop_marks` à appliquer avant de déployer.

## Blog : 20 articles de plus

- **Livré** sur la branche `claude/blog-20-articles` : 40 articles au total, dont les métiers de services, les factures et les chiffres du commerçant. Aucun seuil, taux ou coût officiel n'y figure : les sources trouvées se contredisent, et ces articles renvoient aux services compétents.

## Connexion par téléphone et code secret (ADR-058)

- **Demandé** par le propriétaire le 2026-11-02 (code de 4 chiffres, téléphone natif de Supabase, code oublié rendu par l'administrateur, invitations au numéro). Branche `claude/connexion-telephone`, non fusionnée, non déployée.
- **Livré** :
  - connexion et inscription par pays (Sénégal par défaut), numéro et code secret de 4 chiffres ; codes faciles refusés ;
  - API `POST /auth/phone/sign-in`, `/sign-up` et `/link`, avec un blocage du numéro après plusieurs codes faux (seuils dans `platform_settings`) qui tient aussi face à des essais simultanés ; le code n'est jamais envoyé à Supabase ;
  - ancien compte : connexion par e-mail gardée (`/connexion/email`), puis proposition de passer au numéro à chaque connexion (`/mon-numero`) ;
  - code oublié : page `/code-oublie` et, dans l'administration, « Équipe et codes secrets » pour donner un nouveau code (audité, limité aux membres de la boutique) ;
  - invitations par numéro avec bouton WhatsApp ; anciennes invitations par adresse toujours valables ;
  - les personnes sont affichées par leur numéro (`+221 77 123 45 67`), ou leur e-mail tant qu'elles n'ont pas de numéro.
- **À faire par le propriétaire avant le déploiement** : appliquer `20261102090000_phone_sign_in` ; dans Supabase, activer le fournisseur Phone sans confirmation par SMS et relever la limite de connexions par IP ; sur `nagaw-api`, définir `SUPABASE_SECRET_KEY` et `PHONE_PIN_PEPPER`.
- **Non vérifié** : aucun essai contre le vrai Supabase (création par clé secrète, connexion par téléphone, `setSession`) : à faire sur une préversion avant la fusion.
- **Limites** : numéro non vérifié faute de SMS ; voir ADR-058.
- **Tests exécutés** (2026-11-02, build dans les conditions de la CI, `.env.local` mis de côté puis restauré à l'identique) : lint, types, unitaires (392), intégration (234, dont 13 sur la connexion par téléphone et l'isolation du nouveau code) et build verts ; e2e 365 réussis, 6 ignorés volontairement, 2 expirations de délai sur mobile (administration, déconnexion de la caisse) réussies au nouveau passage. `format:check` ne signale, parmi les fichiers de ce lot, que des fins de ligne CRLF (`core.autocrlf`).

## Vente sans internet suspendue (ADR-057)

- **Demandé** par le propriétaire le 2026-11-02. Branche `claude/offline-suspendu`. Aucune migration.
- **Livré** : la caisse s'ouvre seulement avec la réponse du serveur, refuse une vente sans réseau en gardant le panier, et le vendeur attend la confirmation du serveur. Une vente dont l'envoi échoue en route reste gardée et repart seule. Ce que les téléphones gardaient déjà part toujours.
- **Non fait** : cause de l'essai raté non établie ; site public et guides à corriger sur décision du propriétaire.

## Lot 5 : téléphone retiré (5.1)

- **Lancé** par le propriétaire le 2026-11-01. Branche `claude/lots-4-5`, avec le lot 4, fusionnée dans `main` le 2026-11-02 sur son autorisation. Aucune migration.
- **Livré** : un téléphone retiré ne se réenregistre plus ; caisse fermée, prix et clients effacés dès qu'il joint le serveur ; « Remettre cet appareil » dans Paramètres. Le proxy renvoie vers `/connexion` une personne sans session avant le rendu de l'espace (plus d'erreur de validation `instant` en développement).
- **Non fait** : 5.2 à 5.7 du plan, qui attendent une décision du propriétaire, un prestataire ou des données du pilote.
- **Tests exécutés** (2026-11-02, lots 4 et 5 ensemble, build dans les conditions de la CI) : lint, types, unitaires (373), intégration (217) et build verts ; e2e 374 réussis, 6 ignorés volontairement.

## Lot 4 : adoption et distribution

- **Lancé** par le propriétaire le 2026-11-01. Sur la branche `claude/lot-4-adoption`, non fusionné, non déployé.
- **Livré** : page d'accueil recentrée sur le crédit et le gain, image de partage et description alignées ; `docs/KIT_ADOPTION.md` (scripts, messages, discours de terrain, objections).
- **Non fait** : enregistrement des vidéos en wolof et visites de terrain (à mener par le propriétaire) ; interface en wolof et Play Store (en attente de sa décision). Les messages n'ont été testés auprès d'aucun commerçant.

## Lot 3 : relance du crédit et paiement de l'abonnement (ADR-056)

- **Lancé** par le propriétaire le 2026-11-01. Sur la branche `claude/lot-3-relance-paiement`, non fusionné, non déployé. Les points 3.3 à 3.8 attendent les retours du pilote.
- **Livré** : « Relancer sur WhatsApp » sur la fiche client ; montant, numéro Wave et référence sur une demande d'offre, référence dans l'administration ; FAQ et conditions à jour.
- **À faire par le propriétaire avant le déploiement** : appliquer `20261101130000_subscription_payment`.
- **Non fait** : renouvellement et rappel mensuel d'une offre.

## Lot 1 du plan d'amélioration (ADR-055)

- **Validé** par le propriétaire le 2026-11-01. Sur la branche `claude/lot-1-avant-pilote`, non fusionné, non déployé. « Free Money » reste, et la démarche CDP est reportée.
- **Livré** : liens WhatsApp en numéro international avec indicatif réglable, FAQ et guide corrigés (invitation par lien), conditions d'utilisation et politique de confidentialité.
- **Constat de vérification** (`supabase backups list`, 2026-11-01) : **aucune sauvegarde, PITR désactivé** sur `nagaw-business`. Le pilote ne doit pas démarrer ainsi (`docs/PILOT.md`). SMTP non vérifiable depuis ce poste.
- **À faire par le propriétaire avant le déploiement** : appliquer `20261101120000_phone_country_code`.
- **Tests exécutés** (2026-11-01, build dans les conditions de la CI) : lint, types, unitaires (371), intégration (215) et build verts ; e2e 372 réussis, 6 ignorés volontairement. Textes légaux non relus par un juriste.

## Hors ligne réactivé : l'appareil est la référence (ADR-053) et nouvelles limites (ADR-054)

- **Décision** du propriétaire du 2026-11-01. Sur la branche `claude/hors-ligne-appareil`, à fusionner après application des migrations en production.
- **Livré** :
  - caisse ouverte depuis la copie du téléphone, vente, client et correction de stock écrits d'abord en local, envoi en arrière-plan ;
  - appareil rattaché à la boutique (`device_users`), livraison par tout membre autorisé, vendeur d'origine conservé (`recordedBy`), sans aucun droit transmis ;
  - déconnexion qui garde tout et ferme la caisse, « Effacer ce téléphone » dans Paramètres, refusé tant qu'une opération attend ;
  - statut `deferred`, reprise une opération à la fois, attente croissante, opération refusée gardée avec son contenu et bouton « Renvoyer » ;
  - preuve de réception (`POST /sync/check`, `/caisse/verifier`) ; « Ventes de ce téléphone » dans la caisse ; stockage durable demandé ;
  - session expirée reconnue (une redirection n'est plus lue comme une réponse) ; `/caisse` n'est plus préchargée ;
  - message « Vous êtes hors ligne » à l'ouverture de la caisse sans réseau ; bouton « Synchroniser » dans la caisse et « Envoyer maintenant » dans le bandeau ;
  - offres : Gratuit 10 produits, Essentiel 50, Pro sans limite.
- **À faire par le propriétaire avant le déploiement** : appliquer `20261101090000_device_users` et `20261101091000_plan_product_limits_10_50`, **puis** déployer l'API et le web.
- **Non vérifié** : vrai téléphone Android d'entrée de gamme, réseau réel, production. Les tests tournent dans Chromium, contre un faux backend pour l'e2e.
- **Limites** : voir ADR-053, notamment les données non chiffrées sur le téléphone après déconnexion.
- **Tests exécutés** (2026-11-01, build dans les conditions de la CI) : lint, types, unitaires (367), intégration (215) et build verts ; e2e 370 réussis, 6 ignorés volontairement. `format:check` signale 24 fichiers non modifiés ici, en CRLF à cause de `core.autocrlf` sur ce poste ; aucun fichier de ce lot.

## Seul le code secret sur un téléphone déjà connecté (ADR-059)

- **Demandé** par le propriétaire le 2026-11-03. Branche `claude/code-seul`, non fusionnée, non déployée.
- **Livré** : numéro gardé sur l'appareil après une connexion réussie ; `/connexion` n'affiche alors que ce numéro et un pavé de chiffres, avec envoi au quatrième chiffre ; « Ce n'est pas mon numéro » rend le formulaire complet.
- **Non vérifié** : vrai téléphone Android, contre le vrai Supabase (même réserve qu'ADR-058).

## Factures et devis : boutons flottants

- **Demandé** par le propriétaire le 2026-11-03. Branche `claude/factures-boutons-flottants`, non fusionnée, non déployée.
- **Livré** : onglet « Nouveau » retiré ; sur le résumé, un « + » flottant ouvre « Facture » et « Devis » (Échap ou un toucher à côté le referme) ; « Nouvelle facture » flottant sur la liste des factures, « Nouveau devis » sur celle des devis, chacun selon le rôle (ADR-036). « Retour » depuis une nouvelle facture ou un nouveau devis mène à sa liste. La page `/espace/factures/nouveau` reste accessible pour les anciens liens.
- **Écart à DESIGN.md** : le « + » est une icône sans mot, à la demande du propriétaire ; il porte le nom « Créer une facture ou un devis » pour les lecteurs d'écran.

## Clients et fournisseurs : contacts du téléphone et menu « ⋮ » (ADR-060)

- **Demandé** par le propriétaire le 2026-11-03. Branche `claude/contacts-telephone`.
- **Livré** :
  - « + » flottant sur Clients et Fournisseurs, avec « Créer » et « Importer » (contacts du téléphone sur Chrome Android, fiche `.vcf` ailleurs) ; le formulaire s'ouvre dans une feuille du bas, déjà rempli après un import ;
  - avatar rond aux initiales sur chaque client et fournisseur, et en grand sur la fiche du client ;
  - « ⋮ » discret dans la carte, actions en couleurs : appeler, relancer sur WhatsApp (client qui doit) ou écrire sur WhatsApp (fournisseur), ajouter à mes contacts, faire une facture, voir la fiche, modifier (fournisseur), supprimer ;
  - suppression par archivage ; l'API refuse d'archiver un client qui doit encore (`CUSTOMER_STILL_OWES`).
- **Non vérifié** : vrais téléphones Android et iPhone (ouverture du `.vcf`, sélecteur de contacts).

## Tableau de bord : refonte

- **Demandé** par le propriétaire le 2026-11-03 (moins de texte, design plus efficace). Commité directement sur `main` (`62eb009`) ; déploiement non vérifié.
- **Livré** : période en haut, juste sous le nom de la boutique, puis les six chiffres clés ; une seule ligne de comparaison, « Marge − dépenses » dans la tuile du bénéfice, rappel des prix d'achat raccourci ; bande « Aujourd'hui » compacte, masquée quand la période est déjà « Aujourd'hui » ; stock remonté sous les chiffres, en tuiles claires (épuisés, bientôt épuisés, valeur) sans « Produits suivis » ; produits, paiements et trésorerie en grille de deux colonnes sur ordinateur ; liens « Tout voir » dans l'en-tête des cartes (composant `Card`, propriété `action`) au lieu des liens en bas ; la carte « Activité récente » n'apparaît plus pour un rôle sans accès à l'historique. Aucun nouvel endpoint.
- **Couleurs** (2026-11-03, même demande) : vert des ventes passé en émeraude (`#047857`, blanc dessus à 5,48:1) ; tuiles de chiffres clés blanches avec pastille d'icône colorée (accueil, factures, administration) ; chiffres secondaires sur fond neutre ; bande « Aujourd'hui » en vert clair, le vert plein restant au seul bouton « Vendre ». Règle ajoutée à `docs/DESIGN.md`.
- **Page Ventes** (2026-11-03) : description retirée pour le propriétaire (« Vos ventes. » reste pour le vendeur) ; Aujourd'hui, Hier, Toutes et « Autre jour » sur une seule ligne ; résumé du jour avec le total en grand sur fond vert clair, puis ventes et moyens de paiement avec leur icône ; chaque vente avec sa pastille ticket, ses alertes sous la ligne, le montant à droite.
- **Logos Mobile Money** (2026-11-03) : logos de Wave, Orange Money et Mixx by Yas (ex-Free Money), téléchargés le 2026-11-03 depuis wave.com, orange.sn et yas.sn, dans `apps/web/src/components/sales/operators/` (importés, donc gardés par le service worker pour la caisse hors ligne). Affichés à côté du nom au choix de l'opérateur en caisse et dans les paiements d'une facture. « Free Money » s'affiche désormais « Mixx (Free Money) ». Pour Orange, c'est le carré Orange (seul logo exploitable trouvé sur la page Orange Money). **Droit d'usage des marques non vérifié** : à confirmer par le propriétaire avant la production.

## Version 1.0 (ADR-061)

- **Demandé** par le propriétaire le 2026-11-04 (« clôturer la version 1.0 »). Branche `claude/version-1-0`, non fusionnée, étiquette `v1.0.0` non posée.
- **Contenu** : tout ce qui est fusionné dans `main` au 2026-11-04 (commit `62eb009`), décrit dans `CHANGELOG.md`. Vérifié le 2026-11-04 : toutes les branches `claude/*` sont fusionnées (le seul commit restant, « Sélecteur de pays : zone tactile de 48 px », est déjà dans `main`) et aucune PR n'est ouverte.
- **Fait sur cette branche** : version `1.0.0` dans les quatre `package.json`, `CHANGELOG.md`, ADR-061, mise à jour de ce fichier et de `docs/ROADMAP.md`. Aucun changement de code ni de schéma.
- **Non vérifié depuis ce poste** :
  - migrations appliquées en production : le projet Supabase n'est pas relié ici (`supabase migration list` impossible) ;
  - commit déployé sur Vercel : le connecteur Vercel ne voit pas les projets `nagaw-web` et `nagaw-api`.
- **Réserves à lever par le propriétaire avant le pilote** (reprises des sections ci-dessus) :
  1. vérifier par `supabase migration list` que toutes les migrations de `supabase/migrations` sont appliquées, en particulier `20261029200000_product_units_catch_up`, `20261030090000_organization_logos` à `20261030130000_shop_marks`, `20261101090000_device_users`, `20261101091000_plan_product_limits_10_50`, `20261101120000_phone_country_code`, `20261101130000_subscription_payment` et `20261102090000_phone_sign_in`, **puis** déployer l'API et le web ;
  2. Supabase : fournisseur Phone activé sans confirmation par SMS, limite de connexions par IP relevée, **sauvegardes et PITR activés** (aucune sauvegarde au 2026-11-01) ;
  3. Vercel `nagaw-api` : `SUPABASE_SECRET_KEY`, `PHONE_PIN_PEPPER`, `VAPID_*`, `CRON_SECRET`, et `APP_VERSION=1.0.0` ;
  4. essayer la connexion par téléphone contre le vrai Supabase sur une préversion (ADR-058) ;
  5. essais sur de vrais téléphones Android d'entrée de gamme et iPhone : hors ligne, contacts, installation, rendu ;
  6. droit d'usage des logos Wave, Orange Money et Mixx ; relecture juridique des conditions et de la politique de confidentialité ;
  7. mener le pilote (`docs/PILOT.md`).
- **Tests exécutés** (2026-11-04, sur ce poste) : format vérifié en ignorant les fins de ligne (CRLF dus à `core.autocrlf`), lint et types verts ; unitaires 411 (shared 100, web 246, api 65) ; intégration 236 sur 18 fichiers, verts avec `--testTimeout=90000 --hookTimeout=180000` (avec les délais par défaut, 10 tests dépassent 15 s sur ce poste chargé, sans échec d'assertion propre) ; build vert. E2e non relancés : aucun code modifié.
- **Après la fusion** : poser l'étiquette `v1.0.0` sur le commit de fusion (`git tag -a v1.0.0 -m "Version 1.0.0"` puis `git push origin v1.0.0`) et, si souhaité, publier la version GitHub à partir de la section 1.0.0 de `CHANGELOG.md`.

## Refonte de l'interface — trois actions pour un résultat (ADR-062)

- **Statut** : **livrée sur la branche `refont-ux-ui`** le 2026-11-16, à valider par le propriétaire (ADR-062 proposée). Rien n'est fusionné dans `main`.
- **Fonctionnalités terminées** (application web seulement, aucune modification d'API ni de base) :
  - jetons adoucis dans `apps/web/src/app/globals.css`, contrastes recalculés dans `docs/DESIGN.md` ;
  - barre du bas du téléphone : Accueil, Stock, Vendre au centre, Crédit, Argent ; « Menu » dans l'en-tête (`components/shell`) ;
  - Accueil : « Vous avez gagné », argent disponible, « On vous doit », « À faire aujourd'hui », « Tous les chiffres » repliés ;
  - caisse : étapes « 1 sur 3 » sur téléphone (`caisse/sale-steps.tsx`), en-têtes sobres ;
  - Crédit : total « On vous doit » en tête, « Relancer » (WhatsApp) sur la carte de chaque client qui doit ;
  - Argent : total, « Clôturer la caisse » et « Dépenses » en deux grandes tuiles ;
  - site public : page d'accueil raccourcie, section « Trois gestes, et c'est fait », captures du 2026-11-16.
- **Non fait** : Produits, Ventes, Factures, Statistiques, Paramètres et connexion ne changent que par les couleurs ; icône de l'application et image de partage inchangées ; pas de test avec des commerçants.
- **Tests exécutés** (2026-11-17) : format, lint et types verts ; tests unitaires 419/419 (shared 100, API 65, web 254) ; intégration 236/236 sur une base PostgreSQL locale ; build vert ; bout en bout : site public et ordinateur 222 réussis, téléphone 173 réussis.
- **Tests modifiés** : la navigation téléphone (« Menu » au lieu de « Plus », cinq entrées, « Vendre » dans la barre du bas) ; `notifications.spec.ts` vise le message de la fiche de vente (« Stock à vérifier : »), car la liste des ventes, gardée cachée par Next.js après la navigation, porte le même libellé.
- **Échec connu, hors refonte** : `supplier-contacts.spec.ts` (« a supplier is created, changed, removed and put back ») échoue aussi sur `main`, à la vérification du nom du fichier téléchargé.
- **Alerte** : le build signale une faille de sécurité connue de Next.js 16.4.2 ; mise à jour à décider par le propriétaire.

## V3 « Teranga » (ADR-063)

- **Statut** : **livrée sur la branche `refonte-v3`** le 2026-11-18, à valider par le propriétaire (ADR-063 proposée). Rien n'est fusionné dans `main`.
- **Fait** (application web seulement) : jetons V3 ; navigation (Caisse au centre, Ventes dans la barre, Menu en grille, barre latérale blanche avec Caisse) ; Accueil (carte sombre, raccourcis, Ils vous doivent, dernières ventes) ; « Masquer » (`components/ui/hide-amounts.tsx`) ; fiche client en discussion (`clients/[id]/reminder-composer.tsx`) ; Ventes avec deux coches ; Argent ; vue rapide du stock ; caisse épurée ; site public.
- **Mise en conformité avec les maquettes** (2026-11-19) : Dépense (pavé), Clôturer la journée (tous les comptes), Paramètres (menu + pages), Équipe, Factures « À encaisser » (`GET /invoices?owing=true`, testé en intégration, isolation comprise), Produit (formulaire court), création de boutique, Caisse, Paiement, Menu, Ventes. Détail et écarts assumés : ADR-063.
- **Ajustements** (2026-11-19) : dépense en trois étapes (`tresorerie/forms.tsx`, `components/ui/form-steps.tsx`), actions rondes du ticket, période en pastille sur l'Accueil (`components/treasury/period-menu.tsx`). Bout en bout après ajustements : ordinateur 183 réussis, téléphone 181 réussis (seul échec : `supplier-contacts`, déjà en échec sur `main`).
- **Téléphone (ADR-064)** (2026-11-19) : `react-phone-number-input` + `libphonenumber-js` (`@nagaw/shared/phone-check`), nouvelles pages de connexion et d'inscription. Bout en bout : public et ordinateur 225 réussis, téléphone 182 réussis ; échecs : `supplier-contacts` (déjà sur `main`) et une fois le budget de poids de `/espace/produits` (466 ko pour 450 ko) pendant la série complète, vert relancé seul deux fois : à surveiller.
- **Densité native (ADR-066)** (2026-11-20) : jetons de `globals.css` (pas d'espacement 44/48, échelle de texte), textes secondaires en 14 px, plafonds des grands chiffres ; tests des cibles à 44 px. Bout en bout : public et ordinateur 205 réussis + 33 relancés après correction, téléphone 183 réussis ; seul échec `supplier-contacts` (déjà sur `main`).
- **Budget de poids (2026-11-20)** : `performance.spec.ts` compte chaque script une fois, à sa taille compressée (gzip du fichier) : Chromium donnait au hasard la taille décompressée d'un script relu depuis son cache, ce qui a fait échouer la CI de `main` après la PR #55 (315 ko mesurés pour environ 235 ko réels). Mesures stables : caisse 204 ko, accueil 239, produits 242, statistiques 235, factures 235.
- **Non fait** : rappels enregistrés, ventes hors ligne dans la liste des Ventes, filtre « Dorment », montant sur la tuile « Ils vous doivent » du Menu.
- **Tests exécutés** (2026-11-19, après mise en conformité) : format, lint et types verts ; unitaires 419/419 ; intégration 236/236 ; build vert ; bout en bout : site public et ordinateur 224 réussis, téléphone 180 réussis. Seul échec : `supplier-contacts.spec.ts`, qui échoue aussi sur `main`.
- **Tests modifiés le 2026-11-19** : chemins `?partie=` des paramètres, dépense (écran à part, pastilles), clôture (« Caisse : ce que vous avez compté »), équipe (liste, « Son numéro », « Inviter par WhatsApp », « Modifier »), factures (« À encaisser »), produit (« Unité », « En stock », section repliée), création de boutique, paiement (« Le client vous donne », « Monnaie à rendre »), résumé des ventes, navigation (menu des paramètres, tuile Historique).
- **Tests exécutés** (2026-11-18) : format, lint et types verts ; tests unitaires 419/419 (shared 100, API 65, web 254) ; intégration 236/236 sur une base PostgreSQL locale ; build vert ; bout en bout : site public et ordinateur 222 réussis, téléphone 178 réussis. Seul échec : `supplier-contacts.spec.ts`, qui échoue aussi sur `main`.
- **Tests modifiés** : barre du bas (Ventes, Caisse), lien « Caisse » à la place de « Vendre » (barre latérale sur ordinateur), fiche client (« Reste à payer », bouton d'envoi du rappel), dernières ventes sur l'Accueil, « Clôturer la journée », accroche du site.

## Réglages d'affichage selon la boutique (ADR-067)

- **Statut** : **phase 1 livrée sur la branche `profils-affichage`** le 2026-11-21, à valider par le propriétaire. Rien n'est fusionné dans `main`.
- **Fait** :
  - base : `hidden_sections` et `counts_stock_by_default` sur `app.organizations` (`20261121090000_shop_display`), contrainte sur les parties connues ;
  - contrats (`@nagaw/shared`) : `SHOP_SECTIONS`, `ShopDisplay`, `showsSection`, `shopHabitsSchema`, `displayFromHabits` ; champs `hiddenSections` et `countsStockByDefault` à la création et en modification, triés et sans doublon ;
  - API : création et `PATCH /organizations/current` (permission `organization.update`), changements audités ;
  - web : « Comment travaillez-vous ? » à la création (`components/catalog/habits-field.tsx`) ; Paramètres › Mon application (`parametres/display-settings-form.tsx`, action `updateDisplay`) ; Menu, barre latérale et raccourcis de l'Accueil sans les parties cachées ; « Produits » ou « Stock » dans la barre du bas ; carte du stock seulement si un produit est compté ; stock éteint au départ dans le formulaire d'un nouveau produit selon le réglage.
- **Création en trois étapes** (2026-11-21, maquettes « Profils ») : 1 Votre boutique, 2 Ce que vous vendez (cartes illustrées), 3 Vos habitudes, puis « Voici votre application » et « C'est parti » ; « Revenir » à côté du titre.
- **Caisse, étape « Encaisser »** (2026-11-22, demande du propriétaire) : le panier en haut, puis le paiement, puis « Valider la vente », fixé en bas de l'écran sur téléphone ; même ordre sur ordinateur.
- **Barre du bas selon le profil** (2026-11-22) : « Factures » ou « Ventes », « Crédit » ou le catalogue, selon l'offre et les réglages ; ce qui quitte la barre est dans le Menu ; même barre dans « Voici votre application ».
- **Rendez-vous** : une commande avec une heure (ADR-072). Suggestion de compter le stock : ADR-070 ; services et produits sur l'Accueil : ADR-071. Vendre en tapant un montant, prix à taper et garder un article : voir ADR-069 ci-dessous.
- **Tests ajoutés** : `organizations.spec.ts` (règles des réponses, tri, parties inconnues), `navigation.test.ts` (parties cachées, nom du catalogue), `organizations.integration-spec.ts` (valeurs par défaut, création, modification auditée, partie inconnue refusée, isolation entre boutiques et membre simple refusé), `workspace.spec.ts` de bout en bout (création d'une boutique simple, Menu, barre, raccourcis, stock éteint, Mon application, « Tout afficher »).

## Scanner un produit avec la caméra (ADR-068)

- **Statut** : livré sur la branche `profils-affichage` le 2026-11-23, à valider par le propriétaire.
- **Fait** : `components/sales/barcode-scanner.tsx` (caméra arrière, lecteur natif ou WebAssembly servi par l'application), `lib/sales/barcode.ts` (`findByCode`, `isNewRead`), bouton « Scanner » de la caisse, « Entrée » d'un lecteur branché dans la recherche ; dépendances `barcode-detector` 3.2.4 et `zxing-wasm` 3.1.7.
- **Tests** : `barcode.test.ts` (code du produit, code d'une unité, QR code, inconnu, une fois tant que visible) ; `sales.spec.ts` de bout en bout : lecteur branché, caméra simulée qui filme un vrai EAN-13 (produit ajouté une seule fois), caméra absente.

## Vendre en tapant un montant, prix tapés (ADR-069)

- **Statut** : livré sur la branche `profils-affichage` le 2026-11-23, à valider par le propriétaire. Migration `20261123090000_open_price` à appliquer avant l'API.
- **Fait** :
  - base : `products.open_price`, `products.system_role` (`open_sale`, un par boutique, index unique), contrainte « prix tapé, stock non compté » ; « Vente au montant » ajoutée aux boutiques existantes ;
  - contrats : `openPrice` à la création et en modification, `openPrice` et `systemRole` dans `ProductDto`, `label` sur les lignes de vente (en ligne et hors ligne), `system=include` sur la liste des produits ;
  - API : produit « Vente au montant » créé avec la boutique, protégé (`SYSTEM_PRODUCT`), hors liste et hors limite de l'offre ; prix tapé pris dans le montant de la ligne, sans remise ni prix à vérifier ; libellé refusé sur un produit ordinaire ;
  - web : « Taper un montant » et pavé de prix dans la caisse (`AmountSheet`), ligne nommée par ce qui est tapé, « Prix à taper » sur les tuiles, le catalogue et la fiche ; choix du prix dans le formulaire ; « Ajouter « … » à vos produits » sur le ticket, formulaire prérempli (`?nom=&prix=`).
- **Tests** : `open-price.integration-spec.ts` (création avec la boutique selon l'offre, protection, hors limite, vente au montant nommée, prix tapé sur plusieurs pièces, prix manquant, libellé refusé, vente hors ligne sans prix à vérifier, isolation entre boutiques) ; `cart.test.ts` (prix tapé sans remise, prix manquant, une ligne par montant) ; `catalog.test.ts` (prix habituel facultatif) ; `sales.spec.ts` de bout en bout (montant tapé, ticket, ajout au catalogue, vente au prix tapé).

## Proposer de compter le stock (ADR-070)

- **Statut** : livré sur la branche `profils-affichage` le 2026-11-23, à valider par le propriétaire. Migration `20261123100000_stock_suggestions` à appliquer avant l'API.
- **Fait** : seuils `stock_suggestion_min_sales`, `stock_suggestion_window_days`, `stock_suggestion_snooze_days` sur la boutique ; table `stock_suggestion_dismissals` ; `StockSuggestionsService` (`GET /stock/suggestions`, `POST /stock/suggestions/:productId/dismiss`, journal `stock_suggestion.dismissed`) ; carte « Compter le stock ? » de l'Accueil (`components/catalog/stock-suggestions.tsx`) ; `?compter=1` sur la modification d'un produit.
- **Tests** : `stock-suggestions.integration-spec.ts` (produit souvent vendu, seuils de la boutique, « Plus tard » puis de nouveau, « Ne plus proposer », journal, vendeur refusé, isolation entre boutiques, choix inconnu) ; `sales.spec.ts` de bout en bout (produit non compté vendu deux fois, carte, lien, « Plus tard »).

## Services et produits sur l'Accueil (ADR-071)

- **Statut** : livré sur la branche `profils-affichage` le 2026-11-23, à valider par le propriétaire.
- **Fait** : `byKind` dans `/stats/summary` (après la remise de chaque vente) ; « Services » et « Produits » dans la carte sombre de l'Accueil d'une boutique qui vend les deux.
- **Tests** : `treasury.integration-spec.ts` et `accounting-services.integration-spec.ts` (partage, somme égale au chiffre d'affaires) ; `sales.spec.ts` de bout en bout (affiché pour « Les deux », absent pour « Des produits »).

## Commandes des clients, phase 1 (ADR-072)

- **Statut** : livré sur la branche `profils-affichage` le 2026-11-23, à valider par le propriétaire. Migration `20261123110000_orders` à appliquer avant l'API (après `20261123090000_open_price`, qui accepte aussi le produit système `delivery_fee`).
- **Fait** :
  - base : `orders_enabled`, `order_ready_reminder_days`, `app.orders`, `app.order_payments` (en ajout seul), `sale_payments.from_order`, séquence `order` ;
  - contrats (`@nagaw/shared/orders`) : schémas de création, avance, étape, remise, annulation ; `OrderDto`, `OrdersSummaryDto`, `orderTotals` ; permissions `orders.read`, `orders.manage`, `orders.cancel` ; `ordersEnabled` sur la boutique ; mouvements `order_deposit` et `order_refund` ;
  - API : `OrdersService` et `/orders` (liste, résumé, détail, création, avance, étape, remise, annulation), remise par `SalesService.create` dans la même transaction, Argent et journal ;
  - web : option dans Mon application, entrée du Menu, rond de l'Accueil avec pastille, pages `/espace/commandes`, `/nouvelle`, `/[id]` (étapes, avance, remise, annulation, bon WhatsApp), ticket « Commande C-… » et « Avance, … ».
- **Tests** : `orders.integration-spec.ts` (option éteinte et refusée, création idempotente et numérotée, avance dans Argent, contrôles, étapes, remise unique avec avances comptées une fois, stock, statistiques et journal, annulation avec remboursement, retard, droits, isolation entre boutiques, ajout seul en base) ; `orders.spec.ts` (totaux, schémas) ; `navigation.test.ts` ; `orders.spec.ts` de bout en bout (option, Accueil, Menu, prise de commande, étape, avance, remise et ticket, annulation).
- **Non fait** : voir « Reporté » d'ADR-072.

## Abonnements : durée, renouvellement, factures, à vie (ADR-073)

- **Statut** : livré sur la branche `admin-abonnements` le 2026-11-23, à valider par le propriétaire. Migration `20261123130000_subscription_billing` à appliquer avant l'API.
- **Fait** : période et fin d'abonnement, prix annuel, `subscription_invoices`, délai de grâce en base, `BillingService` (début de période, prolongation, factures payées ou annulées, renouvellement, retour en Gratuit, suspension et réouverture, à vie), endpoints `/admin/shops/:id/renew`, `PATCH /admin/shops/:id/subscription`, `/admin/invoices`, `PATCH /subscription` ; écrans de la boutique et de l'administration.
- **Tests** : `billing.integration-spec.ts` (1 mois ou 1 an, prolongation, facture automatique unique, suspension après le délai et réouverture, retour en Gratuit, à vie réservé à la plateforme, isolation) ; `admin.spec.ts` et `subscription.spec.ts` de bout en bout.

## Archiver depuis l'administration (ADR-074)

- **Statut** : livré sur la branche `admin-abonnements` le 2026-11-23, à valider par le propriétaire. Migration `20261123140000_archives` à appliquer avant l'API.
- **Fait** : statut `archived` des boutiques et archivage des comptes (garde d'authentification, connexion par numéro) ; `/admin/shops/:id/archive|restore`, `/admin/users`, `/admin/users/:id/archive|restore` ; `AdminDataService` et `/admin/shops/:id/data/:kind` (liste, archiver, restaurer, annuler), réservés à l'administrateur entré dans la boutique ; pages « Comptes » et « Données », onglets « Suspendues » et « Archivées » des boutiques.
- **Tests** : `archives.integration-spec.ts` (boutique fermée et rangée puis restaurée, compte refusé puis rouvert, compte de l'administration protégé, droits) ; `admin-data.integration-spec.ts` (accès avec motif exigé, produits et clients archivés et restaurés au nom de la plateforme, vente et facture annulées avec leurs règles, isolation) ; `admin.spec.ts` de bout en bout.

## Administration plus simple

- **Statut** : livré sur la branche `admin-abonnements` le 2026-11-23, à valider par le propriétaire. Aucune migration.
- **Fait** : bloc « À faire » du tableau de bord (factures à encaisser avec montant et retards, demandes d'offre, boutiques suspendues) ; menu réordonné (Tableau de bord, Boutiques, Comptes, Factures, Demandes d'offre, Finances, Synchronisation, Avis) ; liste des boutiques avec pastilles « À vie », « jusqu'au … », « Facture à payer » ou « en retard » (`currentPeriodEnd`, `lifetime`, `pendingInvoices`, `overdueInvoice` ajoutés à la liste) ; fiche boutique avec ligne d'état et navigation « Sur cette fiche ».
- **Tests** : `admin.integration-spec.ts` (nouveaux champs de la liste) ; `admin.spec.ts` de bout en bout (« À faire » mène aux factures, liens de la fiche).

## L'administration à la charte de l'application

- **Statut** : livré sur la branche `admin-charte` le 2026-11-24, à valider par le propriétaire. Aucune migration, aucun changement d'API.
- **Fait** : cadre `app/admin/layout.tsx` calqué sur `AppShell` (barre latérale blanche, `MoreMenu`, barre du bas), `AdminNav` en trois formes (`sidebar`, `sheet`, `bottom`) ; `tabClasses` partagé dans `button-styles.ts` (onglets de l'administration et `SectionTabs`) ; tuiles « À faire » et pastilles de la liste des boutiques ajustées.
- **Tests** : `admin.spec.ts` et `subscription.spec.ts` de bout en bout, ordinateur et téléphone.

## Installation sur iPhone et iPad

- **Statut** : livré sur la branche `installation-iphone` le 2026-11-26, à valider par le propriétaire. Aucune migration.
- **Fait** : `iosGuide` (`lib/pwa/install.ts`) distingue Safari 26 (version de Safari, la version d'iOS étant figée dans l'agent depuis iOS 26), Safari plus ancien, Chrome, Edge et Firefox, et les navigateurs intégrés aux applications ; iPad reconnu par `maxTouchPoints` ; `install-app.tsx` montre les étapes de chacun, l'adresse à copier pour Safari, et la reconnexion à prévoir.
- **Tests** : `install.test.ts` ; e2e `install-iphone.spec.ts` (Safari 26, Instagram). Non vérifié sur un iPhone réel depuis l'environnement de développement.

## Ma vitrine (ADR-075)

- **Statut** : **livrée sur la branche `claude/ma-vitrine`, à valider par le propriétaire**. Construite sur `profils-affichage` (Commandes, ADR-072), à fusionner avant.
- **Fonctionnalités terminées** :
  - migration `20261128090000_storefront.sql` : réglages de la vitrine, adresses (`storefront_slugs`, anciennes adresses gardées), articles visibles, statut `to_confirm` et source des commandes, compteurs de limites, chiffres par jour, seuils en base (`platform_settings`), catégorie de notifications `orders`, déclencheur qui refuse tout paiement d'une commande à confirmer ;
  - API publique `public/storefronts/:slug` (vitrine, logo, photo d'un article visible, visite, commande, suivi), sans session, réponse construite sur une liste fermée de champs ; API boutique `storefront` (réglages, articles) et `orders/:id/accept|reschedule|decline` ;
  - web : vitrine publique `/b/[adresse]` (panier gardé dans le navigateur, trois étapes, commande envoyée), suivi `/b/[adresse]/suivi/[jeton]`, pages `/espace/vitrine` et `/espace/vitrine/articles`, « À confirmer » dans Commandes et sur la fiche d'une commande, entrée dans les Paramètres, rond « Commandes » de l'Accueil ;
  - effacement du nom et du numéro des demandes refusées par le passage quotidien.
- **Tests exécutés** (2026-11-28, Postgres 16 local) :

  | Commande                | Résultat                                                                                                                   |
  | ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
  | `pnpm format:check`     | OK                                                                                                                         |
  | `pnpm lint`             | OK                                                                                                                         |
  | `pnpm typecheck`        | OK                                                                                                                         |
  | `pnpm test`             | shared 123, api 65, web 275 : OK                                                                                           |
  | `pnpm test:integration` | 274 OK, dont `storefront.integration-spec.ts` (13)                                                                         |
  | `pnpm build`            | API OK ; web OK avec la police Nunito neutralisée le temps du build (Google Fonts inaccessible depuis le poste de travail) |
  | `pnpm check:bundle`     | aucun secret dans le bundle client                                                                                         |

  Parcours vérifié dans Chrome à 360 px sur l'API et une base locales : vitrine, ajout au panier, choix du jour, coordonnées, envoi, suivi, sans erreur dans la console.

- **Problèmes connus / non fait** : image pour le statut, QR code, page par article et images Open Graph par article ; test de bout en bout Playwright du parcours ; vérification en préproduction. `STOREFRONT_RELAY_SECRET` (même valeur dans l'API et le site, 32 caractères au moins) est à définir sur Vercel, sinon les limites par adresse tombent sur `X-Forwarded-For` reçu par l'API, qui est celle du site.
- **Configuration nécessaire** : appliquer la migration avant de déployer l'API ; définir `STOREFRONT_RELAY_SECRET` dans les deux projets Vercel.

## Connexion et empreinte (ADR-076)

- **Statut** : **livrée sur la branche `claude/connexion-empreinte` (partie de `main`), à valider par le propriétaire**.
- **Fonctionnalités terminées** :
  - page de connexion : deux étapes sur un nouvel appareil, pavé partout, numéro masqué, code faux et blocage, carte « Créer ma boutique », écran partagé avec l'écran de démarrage sur ordinateur (toutes les pages du compte) ;
  - empreinte : migration `20261129100000_passkeys.sql`, module API `passkeys` (options, activation avec le code, connexion, liste, retrait), retrait au nouveau code donné par l'équipe, page `/empreinte` (proposition, activation, téléphones), touche empreinte du pavé, bouton sur l'écran du numéro, entrée dans les Paramètres.
- **Tests exécutés** (2026-11-29, Postgres 16 local) :

  | Commande                | Résultat                                                                                                                   |
  | ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
  | `pnpm format:check`     | OK                                                                                                                         |
  | `pnpm lint`             | OK                                                                                                                         |
  | `pnpm typecheck`        | OK                                                                                                                         |
  | `pnpm test`             | shared 125, api 67, web 277 : OK                                                                                           |
  | `pnpm test:integration` | 299 OK, dont `passkeys.integration-spec.ts` (10)                                                                           |
  | `pnpm build`            | API OK ; web OK avec la police Nunito neutralisée le temps du build (Google Fonts inaccessible depuis le poste de travail) |

  Écrans vérifiés dans Chrome à 360 × 640 et 1280 × 800 sur l'API et une base locales : aucun défilement, aucune erreur dans la console.

- **Problèmes connus / non fait** : empreinte non essayée sur de vrais téléphones ni contre le vrai Supabase (faux téléphone et faux Supabase Auth dans les tests) ; icône de l'application à passer au violet de la charte.
- **Configuration nécessaire** : migration avant l'API ; `PASSKEY_VAULT_KEY`, `WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGINS` sur le projet Vercel de l'API (sinon l'empreinte reste éteinte).

## Se reconnecter après un temps hors de l'application, empreinte directe (ADR-077)

- **Statut** : **livrée sur la branche `claude/session-empreinte`, à valider par le propriétaire**.
- **Fonctionnalités terminées** :
  - migration `20261130090000_session_idle.sql` (`platform_settings.session_idle_minutes`, 15 par défaut) et route publique `GET /api/v1/auth/session-policy` ;
  - web : `proxy.ts` ferme la session après le délai (cookie `nagaw_seen`) et renvoie `/espace` et `/caisse` vers la connexion ; `IdleLock` (espace et caisse) note l'usage et vérifie au retour, jamais hors ligne ;
  - empreinte : la clé de ce téléphone est nommée au navigateur (capteur direct), lancée à l'affichage de « Bon retour », défi préparé avant le toucher sur le pavé.
- **Tests exécutés** (2026-11-30) : `pnpm lint`, `pnpm typecheck`, `pnpm test` en local ; `pnpm test:integration` et Playwright par la CI (pas de Postgres sur le poste).
- **Problèmes connus / non fait** : le lancement automatique de l'empreinte est refusé par Safari sans toucher (la touche du pavé reste) ; les défis d'empreinte expirés ne sont pas encore effacés ; non vérifié sur un vrai téléphone depuis le poste de développement.
- **Configuration nécessaire** : appliquer la migration avant de déployer l'API.

## Scanner pour ajouter un produit, code inconnu, codes et étiquettes (ADR-078)

- **Statut** : **livrée sur la branche `feat/barcode-scan`, à valider par le propriétaire**.
- **Fonctionnalités terminées** :
  - `packages/shared/src/barcodes.ts` : chiffre de contrôle GTIN, `canonicalBarcode` / `sameBarcode` (UPC-A = EAN-13), `generateInternalBarcode` (EAN-13 au préfixe 20, aléatoire) ;
  - `components/catalog/barcode-field.tsx` : « Scanner » et « Créer un code » dans le formulaire du produit et celui des unités de vente ; `/espace/produits/nouveau?code=…` pré-remplit le code ;
  - caisse : « Ajouter ce produit » pour un code inconnu (`catalog.manage`), panneau `new-product-sheet.tsx`, route `POST /caisse/produit`, `addLocalProduct` dans la copie du téléphone, produit ajouté au panier ; « Entrée » d'un lecteur sur 8 à 14 chiffres inconnus ; `findByCode` compare les codes sous forme EAN-13 ;
  - étiquettes : `lib/catalog/barcode-bars.ts` (EAN-13, Code 128 B), `components/catalog/barcode-svg.tsx`, page `/espace/produits/[id]/etiquettes` (planche A4 3 × 8, choix du code du produit ou d'une unité, nombre d'étiquettes, impression), lien depuis la page du produit.
- **Tests exécutés** (2026-12-01) : `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (shared 131, api 67, web 288), `pnpm test:integration` (301, Postgres 16 local), `pnpm build` de l'API et du web (police Google simulée : le poste n'atteint pas fonts.googleapis.com), `pnpm check:bundle`. Playwright non lancé (navigateur non téléchargeable sur le poste) : à vérifier par la CI.
- **Problèmes connus / non fait** : pas de test de bout en bout pour les nouveaux écrans ; produit « à valider » créé par un vendeur, impression Bluetooth directe et codes à poids variable non faits (voir ADR-078) ; étiquettes non essayées sur une vraie planche ni lues par un vrai lecteur depuis le poste de développement.
- **Configuration nécessaire** : aucune (pas de migration).

## Scan sans doublon, au prix actuel, cadre vert (ADR-079)

- **Fait** : `addByCode` (caisse) n'ajoute rien quand le produit, dans la même unité, est déjà au panier ; un produit à prix tapé scanné entre au prix de sa fiche sans ouvrir la saisie ; le scanner passe son cadre au vert avec une coche 1,5 s quand le code est pris (`data-validated`).
- **Bouton scanner** (liste des produits, boutiques qui vendent des articles) : `ScanNewProductButton` ouvre le scanner puis `/espace/produits/nouveau?code=…` ; la page cherche le code (`GET /products?q=`) et annonce le produit qui l’a déjà.
- **Bip et vibration** : `lib/sales/beep.ts` (`signalScan`, `unlockBeep`), appelé par le scanner caméra à chaque code lu ; testé par `beep.test.ts`.
- **Tests** : `e2e/app/products.spec.ts` (bouton présent, code déjà connu annoncé, code nouveau prérempli) ; `e2e/app/sales.spec.ts` (code relu par un lecteur : quantité 1 et message « déjà dans le panier » ; cadre validé à la lecture caméra).
- **Problèmes connus / non fait** : non essayé sur un vrai téléphone ni avec un vrai lecteur depuis le poste de développement.

## Factures payées dans le chiffre d'affaires (ADR-080)

- **Fait** : `StatsService.summary` et `shops` ajoutent les paiements de factures hors `from_sale`, au jour de `paid_on` ; part produits / services selon les lignes ; `salesRevenue` et `invoices` dans `StatsSummaryDto` ; Accueil (« · N facture(s) payée(s) ») et Statistiques (« Dont factures payées (N) »).
- **Tests** : `stats-invoices.integration-spec.ts` (jour de chaque paiement, facture d'une vente comptée une fois, comparaison des boutiques, isolation) ; `treasury.integration-spec.ts` et `accounting-services.integration-spec.ts` mis à jour ; `e2e/app/invoices.spec.ts` (Statistiques après un paiement).
- **Constat sur la facture signalée** (Pétalia, F-2026-0001) : son paiement Wave de 60 000 F est daté du 30/11, la veille de la facture ; il compte donc le 30/11.

## Annonces sur la page de connexion, ordinateur (ADR-081)

- **Statut** : **à valider par le propriétaire**.
- **Fonctionnalités terminées** :
  - migration `20261204090000_login_ads.sql` : `app.login_ads`, `app.login_ad_images`, `platform_settings.login_ad_rotation_seconds` (8) et `login_ad_max_shown` (5) ;
  - `packages/shared/src/login-ads.ts` : `loginAdSchema` (https seulement, fin après début, bouton avec adresse), DTO admin et public ;
  - API `login-ads` : `GET /public/login-ads`, `GET /public/login-ads/:id/image`, `GET|POST /admin/login-ads`, `PATCH /admin/login-ads/:id`, `POST /admin/login-ads/:id/archive`, `GET|PUT|DELETE /admin/login-ads/:id/image`, audit `login_ad.*` ;
  - web : `(auth)/splash.tsx` affiche les annonces à la place de la présentation (points, pause, arrêt au survol et au focus, mouvement réduit respecté), `lib/login-ads.ts` (cache d'une minute, présentation si l'API ne répond pas), image servie par `/annonces/[id]` ; page `/admin/annonces` (ajouter, modifier, image, archiver, aperçu du panneau) et lien « Annonces » dans le menu de l'administration.
- **Tests exécutés** (2026-12-04) : `login-ads.integration-spec.ts` (accès réservé, annonces du jour seulement, ordre, nombre et rythme réglables, liens refusés, image publique seulement si affichée, audit, archivage), `routes.integration-spec.ts`, `database-security.integration-spec.ts` ; `login-ads.spec.ts` (shared) ; Playwright `e2e/app/login-ads.spec.ts` (panneau sur ordinateur, caché sur téléphone, lien et image, WCAG ; ajout et archivage dans l'administration). Build web vérifié avec une police locale temporaire (le poste n'atteint pas fonts.googleapis.com).
- **Problèmes connus / non fait** : pas de compteur de vues ni de clics ; le rythme et le nombre affiché se règlent en base (`platform_settings`), pas encore dans l'administration.
- **Configuration nécessaire** : appliquer la migration avant de déployer l'API.

## Ventes d'un mois et rapport PDF du mois (ADR-082)

- **Statut** : **à valider par le propriétaire**.
- **Fonctionnalités terminées** :
  - `packages/shared/src/stats.ts` : `isoMonthSchema`, `monthPeriod`, `monthLabel`, `previousMonth`, `monthReportQuerySchema` ; `saleListQuerySchema.month` (un jour, un mois ou toutes, un seul choix) ; `SalesDaySummaryDto.month` ;
  - API : `month` sur `GET /sales` et `GET /sales/summary` (mois du fuseau de la boutique, vendeur limité à ses ventes) ; `GET /stats/report/pdf?month=` (`stats.read`) : `treasury/report-pdf.ts` (A4, couleur et logo de la boutique : l'essentiel, moyens de paiement, plus vendus, ventes par jour), données de `StatsService.summary` ; `documents/pdf.ts` expose `Writer`, `wrap`, `drawFooters` ;
  - web : Ventes, « Ce mois » et « Autre mois » (24 derniers mois), total et moyens de paiement du mois, liste datée ; bouton « Envoyer le rapport du mois » (feuille de partage du téléphone : WhatsApp, e-mail… ; sinon le PDF s'ouvre) dans la vue du mois et dans Statistiques pour « Ce mois » et « Mois dernier » ; route `/espace/ventes/rapport?mois=` ; `SharePdfButton` prend un libellé.
- **Tests** : `stats.spec.ts` (shared : mois, bornes, années bissextiles, choix exclusif) ; `report-pdf.spec.ts` (API : titre, plusieurs pages, mois sans vente) ; `month-report.integration-spec.ts` (liste et total du mois, autre mois vide, vendeur limité, PDF lu et vérifié, refus au vendeur et aux mois invalides, isolation entre boutiques) ; Playwright `e2e/app/sales-month.spec.ts` (partage du PDF, autre mois, vendeur sans rapport).
- **Tests exécutés** (2026-12-05) : `pnpm lint`, `pnpm typecheck` (API et web), `pnpm test` (shared 138, api 69, web 292), build de l'API et du web. **Non exécutés sur le poste** : `pnpm test:integration` (pas de Postgres local ni Docker) et Playwright (la suite échoue presque entière par dépassement de délai sur ce poste, tests existants compris) : à vérifier par la CI. Rendu du PDF vérifié à l'œil sur un exemple de 31 jours (2 pages).
- **Problèmes connus / non fait** : pas d'envoi par le serveur ni d'envoi automatique en fin de mois ; non essayé sur un vrai téléphone.
- **Configuration nécessaire** : aucune (pas de migration).

## Site public en noir et or (ADR-083)

- **Statut** : **à valider par le propriétaire**.
- **Fonctionnalités terminées** : page d'accueil refaite (`components/marketing/` : `hero`, `gestures`, `how-it-works`, `trades`, `credit-band`, `pricing`), en-tête, pied, guides et pages légales aux nouvelles couleurs, image de partage, questions fréquentes corrigées.
- **Vision et métiers** (ADR-084) : section vision, huit cartes et huit pages `/metiers/<métier>` avec illustration et exemple en quatre écrans (aperçus de la future application, dits comme tels).
- **Tests** : `e2e/auth-pages.spec.ts` (nouveau titre de l'accueil), `e2e/seo.spec.ts` (pages métiers), `content/trades.test.ts` (images présentes, rien de promis pour un métier pas ouvert).
  - **Tests exécutés** (2026-12-22) : `pnpm format:check`, `lint`, `typecheck`, `test` (shared 138, api 69, web 316), build du site ; Playwright, pages publiques et panneau de connexion, ordinateur et Pixel 7 ; axe (WCAG 2.2 AA) sur accueil, guides et pages légales à 320, 360, 768 et 1366 px, thèmes clair et sombre. **Non exécutés sur le poste** : `pnpm test:integration` (pas de base) et le reste des tests Playwright de l'application : à vérifier par la CI.
- **Problèmes connus / non fait** :
  - la capture d'écran du téléphone montre l'application actuelle (accents violets) : à refaire après la refonte de l'application ;
  - photos libres Unsplash, sans visage : à remplacer par de vrais commerçants, avec leur accord écrit ; leur affichage n'a pas pu être vérifié sur le poste (site bloqué) : **à regarder sur la préversion** ;
  - la page Conditions (« Vendre sans internet »), la page Confidentialité et des guides parlent encore de la vente sans internet : textes à décider par le propriétaire ;
  - l'icône de l'application installée reste l'ancienne.
- **Configuration nécessaire** : aucune.

## Nouvelle application par métier — 1. Commerce

- **Statut** : développé et fusionné dans `main` (PR n° 74, 2026-12-23), **à valider** par le propriétaire. En essai sur `nagaw-web.vercel.app` avec sa propre API, pas sur `www.naagaw.com`. La migration `20261223124425_shop_trade.sql`, uniquement additive, a été appliquée à la base le 2026-12-23 avec l'accord du propriétaire ; elle ne se modifie plus.
- **Fait** : choix du métier dans Paramètres ; accueil « tous les outils » avec recherche ; cadre noir et or sur toutes les pages ; caisse, paiement et ticket sur téléphone, caisse sur ordinateur ; **Stock, Ventes, Clients et Argent**, puis les **fiches produit, client et vente**, redessinés (sans maquette : dérivés des écrans et des planches de composants validés) ; formulaires, Achats, Dépenses, Rapports, clôture et Vitrine habillés aux formes du métier ; connexion et icône en noir et or (ADR-085).
- **Tests** : unitaires (`components/trade`, `ticket-words`), intégration (choix du métier, droits, isolation entre boutiques), bout en bout (`trade-commerce.spec.ts`, ordinateur et téléphone, avec axe).
- **Pas encore** : les autres métiers ; la liste de courses ; l'application Flutter.

## Nouvelle application par métier — 2. Couture

- **Statut** : développé et fusionné dans `main` (PR n° 80, 2026-12-24), **à valider** par le propriétaire. En essai sur `nagaw-web.vercel.app`, pas sur `www.naagaw.com`. La migration `20261224092311_workshop.sql`, uniquement additive, a été appliquée à la base le 2026-12-24 avec l'accord du propriétaire ; elle ne se modifie plus.
- **Fait** (ADR-087) : accueil de l'atelier, commandes par étape sur téléphone et en quatre colonnes sur ordinateur, fiche commande, prise de commande en quatre étapes, mesures sur silhouette avec leur historique, essayages, message WhatsApp selon l'étape.
- **Tests** : unitaires (`workshop` partagé et web, outils), intégration (`workshop.integration-spec.ts` : droits, rejeu, isolation entre boutiques), bout en bout (`trade-couture.spec.ts`, téléphone et ordinateur, avec axe, et 320 px).
- **Complété** (ADR-088, PR n° 82) : tissu de l'atelier sorti du stock à la coupe, photos de la commande, page de suivi du client, impression des commandes. La migration `20261224110000_order_photos.sql` a été appliquée à la base le 2026-12-24 avec l'accord du propriétaire ; elle ne se modifie plus.
- **Pas encore** : couturier attribué à une tenue.

## Nouvelle application par métier — 3. Beauté

- **Statut** : développé et fusionné dans `main` (PR n° 83, 2026-12-24), **à valider** par le propriétaire. En essai sur `nagaw-web.vercel.app`, pas sur `www.naagaw.com`. La migration `20261224120000_salon.sql`, uniquement additive, a été appliquée à la base le 2026-12-24 avec l'accord du propriétaire ; elle ne se modifie plus.
- **Fait** (ADR-089) : accueil du salon, agenda du jour par coiffeuse, de la semaine et par personne, prise de rendez-vous en quatre étapes avec les heures prises grisées, fiche du rendez-vous de « Prévu » à « Payé », changement de prestations et d'heure, teinte, photos, part de la coiffeuse, prochain passage proposé sur WhatsApp ; Rappels, Fidélité, Équipe avec les parts par période, horaires ; durée sur la fiche d'une prestation.
- **Tests** : unitaires (`salon` partagé et web, outils), intégration (`salon.integration-spec.ts` : droits, heure déjà prise, rejeu, parts, isolation entre boutiques), bout en bout (`trade-beaute.spec.ts`, téléphone et ordinateur, avec axe, et 320 px).
- **Pas encore** : forfaits payés d'avance, rendez-vous pris par la cliente depuis la vitrine, jours de repos. Non essayé dans un vrai salon.

## Nouvelle application par métier — 4. Quincaillerie

- **Statut** : fusionné dans `main` (PR #85) et **en essai** sur `nagaw-web.vercel.app` depuis le 2026-12-24, **à valider** par le propriétaire. La migration `20261224130000_hardware.sql` est appliquée à la base en ligne (aucune donnée enlevée). Production (`legacy`) inchangée.
- **Fait** (ADR-090) : accueil, calcul d'un mur, d'une dalle, d'un carrelage ou d'un toit, dosages de la boutique, devis de chantier avec prix de gros, « Il accepte », livraisons en plusieurs camions avec signature, stock qui baisse à chaque livraison, avances et encaissement, arrêt à ce qui est livré ; tableau des livraisons, prix de gros ; unités m², m³ et tonne.
- **Tests** : unitaires (`hardware` partagé et web, outils), intégration (`worksites.integration-spec.ts` : droits, rejeu, stock avant et après la vente, isolation entre boutiques), bout en bout (`trade-quincaillerie.spec.ts`, téléphone et ordinateur, avec axe, et 320 px).
- **Pas encore** : dettes aux fournisseurs, prix par palier, prix de gros automatique à la caisse. Dosages proposés à faire vérifier par un maçon. Non essayé dans une vraie quincaillerie.

## Nouvelle application par métier — 5. Téléphonie

- **Statut** : fusionné dans `main` (PR #87) et **en essai** sur `nagaw-web.vercel.app` depuis le 2026-12-29, **à valider** par le propriétaire. La migration `20261229140000_telephony.sql` est appliquée à la base en ligne (cinq tables ajoutées, aucune donnée modifiée). Production (`legacy`) inchangée.
- **Fait** (ADR-091) : accueil ; vente par IMEI avec garantie et paiement en plusieurs fois ; passeport avec QR et page publique ; reprise d'un téléphone vendu ; contrôle en 12 points ; dépôt, diagnostic au toucher, étapes, photos, accord du client par son lien, réparation sous garantie, encaissement ; pièces attendues ; garanties ; tarifs de la boutique.
- **Tests** : unitaires (`telephony` partagé et web, outils), intégration (`telephony.integration-spec.ts` : droits, rejeu, vente simultanée, passeport sans donnée du client, isolation entre boutiques), bout en bout (`trade-telephonie.spec.ts`, téléphone et ordinateur, avec axe, et 320 px).
- **Pas encore** : registre des téléphones volés, prix de reprise déduit de la vente, IMEI sur le ticket. Lecture d'un IMEI par la caméra non essayée sur un vrai téléphone. Non essayé dans une vraie boutique.

## Nouvelle application par métier — 6. Restaurant

- **Statut** : fusionné dans `main` (PR #89) et **en essai** sur `nagaw-web.vercel.app` depuis le 2026-12-30, **à valider** par le propriétaire. La migration `20261229190000_restaurant.sql` est appliquée à la base en ligne. Production (`legacy`) inchangée.
- **Fait** (ADR-092) : accueil ; plan de salle, tables et temps réglables ; couverts, prise de commande avec dose de piment, accompagnement et mot pour la cuisine ; à emporter et livraison ; mur de la cuisine avec minuteur ; plats retirés ; changement de table ; addition partagée ; menu du jour avec parts restantes ; recettes, coût et marge des plats ; ingrédients sortis du stock à la vente.
- **Vérifié** : 9 scénarios d'intégration sur une vraie base (deux serveurs sur la même table, dernière part, isolation entre boutiques), parcours complets sur téléphone et ordinateur, accessibilité, écran de 320 px.
- **Pas encore** : réservation, partage plat par plat, impression en cuisine, alerte sonore. Non essayé dans un vrai restaurant, ni avec plusieurs téléphones en même temps sur un réseau lent.

## Nouvelle application par métier — 7. École

- **Statut** : fusionné dans `main` (PR #91), **en essai** sur `nagaw-web.vercel.app` depuis le 2026-12-31, à valider par le propriétaire. Migration `20261230160000_school.sql` appliquée à la base en ligne le 2026-12-31, avec son accord. Production (`legacy`) inchangée. Parcours connecté non essayé en ligne avec un vrai compte.
- **Fait** (ADR-093) : accueil ; classes avec leur mensualité et leurs retards ; familles, année en cases, encaissement de la fratrie en une ou plusieurs fois, jour du reste ; appel du jour et message aux familles des absents ; inscriptions à valider, réinscriptions, départs ; rappels WhatsApp préparés ; recherche par enfant ou parent.
- **Vérifié** : 11 scénarios d'intégration sur une vraie base (paiement envoyé deux fois, deux téléphones en même temps, annulation, isolation entre écoles), parcours complets sur téléphone et ordinateur, accessibilité, écran de 320 px.
- **Pas encore** : rappels automatiques, bulletins, cantine, transport, dette d'une année sur l'autre, appel hors connexion. Non essayé dans une vraie école.

## Nouvelle application par métier — 8. Pharmacie

- **Statut** : fusionné dans `main` (PR #93), **en essai** sur `nagaw-web.vercel.app` depuis le 2027-01-01, à valider par le propriétaire. Migration `20261231170000_pharmacy.sql` appliquée à la base en ligne le 2027-01-01, avec son accord. Production (`legacy`) inchangée. Parcours connecté non essayé en ligne avec un vrai compte.
- **Fait** (ADR-094) : accueil ; lots, dates et casier ; conseil du lot à la caisse, aussi hors ligne ; péremption et quoi faire ; ordonnances avec photo, vérification et service ; partage avec l'assurance et dossiers à payer ; réassort par fournisseur ; pharmaciens choisis par le propriétaire.
- **Vérifié** : 13 scénarios d'intégration sur une vraie base (envoi en double, deux téléphones, annulation, lot périmé, isolation entre pharmacies, comptable sans accès), parcours complets sur téléphone et ordinateur, accessibilité, écran de 320 px.
- **Limite** : le lot d'une vente est conseillé, pas prouvé. À faire relire par un pharmacien et vérifier selon les règles du pays avant un vrai usage.
- **Pas encore** : blocage des médicaments sur ordonnance à la caisse, interactions, télétransmission, DataMatrix.
