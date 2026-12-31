# Design et accessibilité

> **V3 « Teranga » du 2026-11-18 (ADR-063)** : page blanche, cartes `#F5F5F7` sans bordure ni ombre, boutons principaux noirs en pilules, vert pour l'argent, ambre pour le crédit. Barre du bas : Accueil, Ventes, **Caisse** au centre, Stock, Argent ; « Menu » en grille. « Masquer » floute les montants. Le crédit d'un client se lit comme une discussion. Contrastes : encre `#12101C` sur blanc 18,81 ; texte secondaire `#5D5970` 6,71 sur blanc et 6,17 sur `#F5F5F7` ; marque `#4F3FD1` 7,08 ; `sales-ink` `#07603F` 7,63 ; `warning-ink` `#8A4B00` 6,25 sur `#F5F5F7` ; champs bordés de `#767189` (4,6:1). Là où les sections ci-dessous disent autre chose, ADR-063 l'emporte.
>
> **Refonte du 2026-11-16 (ADR-062)** : teintes adoucies, barre du bas à cinq entrées avec « Vendre » au centre, « Menu » dans l'en-tête, la réponse d'abord sur chaque écran, trois étapes pour vendre. Les sections ci-dessous sont à jour.
>
> **État** : accepté (ADR-021) et **implémenté en Phase 8** : jetons dans `apps/web/src/app/globals.css`, composants dans `apps/web/src/components`. Les couleurs de modules (ventes, stock, factures…) servent dès que ces modules sont livrés.

## Pour qui

Des commerçants et vendeurs **peu à l'aise avec le numérique**, sur un smartphone Android d'entrée de gamme, souvent en plein soleil, parfois avec une lecture lente du français. Chaque choix de design se juge à une question : _Moussa peut-il encaisser cette vente sans aide, du premier coup ?_

## Principes

1. **Une action principale par écran**, en gros bouton coloré en bas, à portée de pouce.
2. **Toujours une icône et un mot** : jamais d'icône seule, jamais de couleur seule pour porter un sens (statut, alerte).
3. **Les chiffres en grand** : total d'une vente, argent en caisse et stock restant sont les éléments les plus visibles de leur écran.
4. **Mots du quotidien** : « Vendre », « Ce qui reste », « Argent reçu », « On me doit », « Je dois ». Le vocabulaire comptable n'apparaît que dans le module Comptabilité.
5. **Pas d'impasse** : chaque écran vide explique quoi faire et propose le bouton pour le faire (« Ajoutez votre premier produit »).
6. **Pardonner les erreurs** : confirmation avant suppression ou annulation, « Annuler » pendant quelques secondes après une action, messages d'erreur qui disent comment corriger.
7. **Encourager** : retours visuels positifs (vente enregistrée ✓, animation sobre), sans infantiliser.

## Palette

Une couleur par module, pour se repérer d'un coup d'œil ; depuis ADR-062, la marque, le vert des ventes et l'ambre sont moins saturés, pour un écran plus calme. Chaque couleur a trois teintes : **vive** (illustrations, icônes, grandes surfaces avec texte foncé), **foncée** (boutons et textes sur fond blanc, texte blanc dessus), **claire** (fonds de cartes et badges, texte foncé dessus). Contrastes calculés selon WCAG 2.x.

| Rôle                  | Vive      | Foncée    | Claire    | Blanc sur foncée | Foncée sur claire |
| --------------------- | --------- | --------- | --------- | :--------------: | :---------------: |
| Marque (navigation)   | `#6655D6` | `#5746C9` | `#EEEBFB` |      6,72 ✔      |      7,42 ✔       |
| Ventes (émeraude)     | `#0F9D76` | `#0B7A5C` | `#E3F4EE` |      5,31 ✔      |      6,83 ✔       |
| Produits et stock     | `#2563EB` | `#1D4ED8` | `#DBEAFE` |      6,70 ✔      |      5,49 ✔       |
| Factures et devis     | `#DB2777` | `#BE185D` | `#FCE7F3` |      6,04 ✔      |      5,14 ✔       |
| Statistiques          | `#F97316` | `#C2410C` | `#FFEDD5` |      5,18 ✔      |      4,52 ✔       |
| Comptabilité          | `#0D9488` | `#0F766E` | `#CCFBF1` |      5,47 ✔      |      4,86 ✔       |
| Erreur / danger       | `#DC2626` | `#B91C1C` | `#FEE2E2` |      6,47 ✔      |      5,30 ✔       |
| Attention (stock bas) | `#F59E0B` | `#8F5A00` | `#FFF0D4` |      5,78 ✔      |      6,46 ✔       |

- Texte principal `#1C1A27` sur blanc : 17,12 ; texte secondaire `#5E5A72` : 6,60 (6,03 sur le fond) ; fond d'application `#F5F4F9`.
- Pour la marque, les ventes et l'attention, la colonne « Foncée sur claire » mesure l'**encre** (`brand-ink` `#4636B0`, `sales-ink` `#075E46`, `warning-ink` `#7A4D00`), plus sombre que la teinte foncée depuis ADR-062.
- Les teintes **vives** de Ventes, Statistiques, Comptabilité et Attention ne portent **jamais de texte blanc** (contraste inférieur à 4,5) : texte `#111827` dessus.
- Un mode sombre est prévu dans les jetons mais n'est pas prioritaire : en plein soleil, le mode clair est plus lisible.
- **Séries de graphiques** (ADR-041) : `--chart-1` (bleu `#2563EB`), `--chart-2` (orange `#C2410C`), `--chart-3` (violet `#6D28D9`), en sombre `#3B82F6`, `#EA580C`, `#8B5CF6`, dans cet ordre fixe ; une série seule prend `--chart-1`. Vérifiées avec l'outil de contrôle de palette (luminosité, saturation, séparation pour les daltoniens et à vue normale, contraste 3:1 sur la surface) ; toute nouvelle couleur de série passe le même contrôle. Une couleur de série ne porte jamais de texte, et chaque graphique a son tableau de chiffres.

Ces valeurs deviennent des jetons CSS (`@theme` de Tailwind 4) dans `apps/web/src/app/globals.css`, avec des noms sémantiques (`--color-sales`, `--color-sales-strong`, `--color-sales-soft`…). Aucun composant n'utilise une couleur en dur.

## Typographie

- Police : **Nunito** (choix du propriétaire, 2026-10-24) : formes arrondies et chaleureuses, très lisible, accents français complets, chiffres tabulaires disponibles. Chargée via `next/font/google`, avec repli système.
- **Densité native (ADR-066)** : corps du texte en **16 px**, textes secondaires (dates, détails, descriptions) en **14 px**, titres de page en 26 px, montants principaux en 28 à 36 px gras ; jamais de texte sous 14 px.
- Chiffres tabulaires (`font-variant-numeric: tabular-nums`) dans les listes et les totaux.
- Texte posé sur une teinte vive : jeton `on-vivid` (`#111827`), foncé dans les deux thèmes.
- Montants formatés avec `Intl.NumberFormat('fr', { style: 'currency', currency: 'XOF' })` : `12 500 FCFA`.

## Mise en page

- **Mobile (< 768 px)** (ADR-062) : barre de navigation en bas avec **quatre entrées au plus autour de « Vendre »**, rond vert relevé au centre : Accueil, Stock, Vendre, Crédit, Argent. Libellés de sept lettres au plus, pour rester à 16 px sur 360 px de large. « Crédit » ouvre les clients qui doivent ; un vendeur ne voit pas « Argent ». Le reste (Ventes, Factures, Fournisseurs, Dépenses, Rapports, Paramètres, compte) est dans le panneau « Menu », ouvert depuis l'en-tête.
- **La réponse d'abord** (ADR-062) : chaque écran commence par le chiffre qu'on vient chercher, en grand — « Vous avez gagné » sur l'Accueil, « On vous doit » sur Crédit, le total sur Argent — puis ce qu'il y a à faire (« À faire aujourd'hui », « Relancer », « Clôturer la caisse »). Le détail est un toucher plus loin (« Tous les chiffres »).
- **Tablette et ordinateur (≥ 768 px)** : barre latérale colorée, contenu en grille, écran de vente en deux colonnes (produits à gauche, panier à droite).
- Marges latérales de 16 px minimum sur mobile ; aucun défilement horizontal.
- **« Vendre »** : au centre de la barre du bas sur téléphone ; flottant sur Accueil et Ventes sur tablette et ordinateur, pour qui a le droit de vendre (ADR-044, ADR-062).
- **Filtres d'une liste** : dans un panneau ouvert par « Filtrer », à côté de la recherche ; le filtre choisi reste visible sur la page et se retire d'un toucher.
- **Listes longues** : 20 lignes par page, « Précédent », « Page n », « Suivant » dessous ; rien quand tout tient sur une page.
- **Harmonie des couleurs** (2026-11-03) : les couleurs de module vont sur les **icônes**, pas sur de grandes surfaces. Les chiffres clés sont sur des tuiles blanches avec une pastille d'icône colorée ; les chiffres secondaires sur un fond neutre (`surface-muted`), l'icône seule en couleur. Le vert plein est réservé au bouton « Vendre » ; la bande « Aujourd'hui » est en vert clair. Le vert est un émeraude (`#0B7A5C` depuis ADR-062). Seule grande surface de couleur : la carte « Vous avez gagné » de l'Accueil, en `brand-strong`, texte blanc (6,72:1).
- **La caisse** (2026-11-08, revue le 2026-11-16, ADR-062) : une couleur par rôle, pour que le vendeur sache d'un coup d'œil quoi toucher. Sur téléphone, trois étapes annoncées en haut (« Étape 1 sur 3 · Touchez ce que vous vendez », puis le paiement, puis le ticket), avec une barre verte qui avance. Les en-têtes des sections (Produits, Panier, Paiement) sont sobres : un titre et son icône sur pastille `brand-soft`, sans bande de couleur. **Violet de la marque** = choix : ce qui est choisi (catégorie, moyen de paiement, opérateur, somme reçue, « Vendre / Ventes ») en `brand-soft` bordé de `brand-strong`, texte `brand-ink` (7,42:1) ; liens en `brand-ink`. **Vert** = l'argent et la vente seulement : prix, total « À payer » sur `sales-soft`, et seuls boutons verts pleins « Encaisser » et « Valider la vente ». **Rouge** = retirer (« Vider le panier », corbeilles). Un choix ne ressemble jamais au bouton qui vend. Le bleu du module Produits n'y apparaît pas : la caisse est le module Ventes. Rôles posés en tête de `apps/web/src/app/caisse/checkout.tsx` (`CHOSEN`, `SECTION_HEAD`) ; étapes dans `sale-steps.tsx`.
- **Chiffres en tuile** : composant `Figure` dans un conteneur `@container` : un chiffre ne sort jamais de sa tuile et ne se coupe jamais entre ses chiffres.
- **Sensation d'application installée** : panneaux depuis le bas (composant `BottomSheet`), « Retour » dans l'en-tête des sous-pages, retour visuel au toucher (ADR-044).
- Bandeau d'état de connexion permanent mais discret : « Hors ligne — vos ventes sont gardées sur ce téléphone » / « 3 ventes en attente d'envoi » / « Tout est à jour ».

- **Administration de la plateforme** (2026-11-24) : même charte que les boutiques (ADR-063). Barre latérale blanche avec « Administration » en pilule `brand-soft` ; sur téléphone, barre du haut (« Retour », « Administration », « Menu ») et barre du bas Accueil · Boutiques · Comptes · Factures, le reste dans le Menu. Onglets et filtres par `tabClasses` (choisi en encre), comme `SectionTabs`.

## Accessibilité (WCAG 2.2 AA minimum)

- Cibles tactiles d'au moins **44 × 44 px** (standard iPhone ; WCAG 2.2 AA en demande 24), espacées de 8 px ; un pas d'espacement vaut 44/48 de celui de Tailwind (ADR-066).
- Contraste ≥ 4,5 pour le texte, ≥ 3 pour les icônes et bordures de champs.
- Navigation complète au clavier sur ordinateur, focus visible et coloré.
- Sur un fond de couleur forte (bande de module, tuile foncée, barre latérale), anneau de focus **blanc** (`focus-visible:outline-white`) : le violet y tombe sous 3:1. Le texte sombre `on-vivid` ne va que sur les teintes vives qui le portent à 4,5:1 (vert, orange, ambre), jamais sur le violet, le bleu, le rose ou le rouge vifs.
- Quand une action fait disparaître le bouton pressé (étapes de la caisse, ticket), le focus est placé sur le titre ou le message qui suit ; un ajout au panier est annoncé par une zone `role="status"` toujours présente.
- Une liste déroulante ne déclenche jamais de navigation à elle seule : un bouton valide le choix (WCAG 3.2.2).
- Libellés visibles au-dessus des champs (pas de placeholder seul), erreurs annoncées (`aria-live`).
- Pavé numérique natif pour les quantités et montants (`inputmode="decimal"`).
- `prefers-reduced-motion` respecté ; aucune information transmise uniquement par une animation.
- Composants accessibles de type shadcn/ui (Radix), copiés dans `apps/web/src/components/ui` (ADR-002).

## Vérification

- Tests Playwright sur deux tailles d'écran (360 × 740 et 1280 × 800) pour chaque parcours.
- Contrôle automatique d'accessibilité (axe-core) dans les tests end-to-end, sans violation de niveau sérieux ou critique.
- Test utilisateur avec au moins deux commerçants réels avant le pilote (Phase 18).

## Site public (ADR-083)

Noir `#121212`, or `#f4b315`, blanc et gris neutres, police **Figtree** (900 pour les titres, 700 pour les actions). Tout vient de la classe `.site` ; l'application n'est pas touchée.

- **Titre en deux parties** (`SiteTitle`) : or sur noir, noir sur trait d'or sur blanc. Jamais de texte or sur blanc (1,9:1).
- **Action principale** : bouton `gold`, texte noir. Sur une bande or, le bouton est noir.
- **Hexagone** (`.site-hexagon`) : la forme du logo, pour les icônes, les numéros et les métiers.
- **Motifs** (`Pattern`) : décor seul, caché aux lecteurs d'écran, effacé sous le texte.
- **Couleurs des métiers** (`trade-hexagon.tsx`) : en fond seulement, le nom est toujours écrit.
- **Bandes noires** : ajouter `on-night`, pour un contour de focus or.

## Application par métier (ADR-085)

- Les jetons sont dans `.metier` (`globals.css`) : noir, blanc et or communs ; la couleur du métier par `data-metier` (`--trade`, `--trade-link`, `--trade-tile`, `--trade-card`, `--trade-dots`). Aucune couleur de métier écrite dans un composant.
- Composants dans `components/trade` : `TradeBar` et `TradeDesktopBar` (barres), `Launcher` (outils), `ActionBar` et `TRADE_ACTION` (le bouton or, **un seul par écran**), `Chip`, `TradeRow`, `TradeTag`, `TradeNote`, `ProductArt` (photo, sinon dessin trouvé par le nom, sinon première lettre), `TradeIcon`, `TradePattern`.
- Mesures reprises de la maquette, en pixels exacts : barre 62 + 14, tuile 98, carte produit 142 (178 sur ordinateur), moyen de paiement 72, bouton or 58, rayons 18 ; marges 16, écarts 14. Le texte est en `rem`, pour suivre la taille choisie sur le téléphone.
- Une page d'outil (`components/trade/pages`) suit toujours le même ordre : le chiffre qui compte (`BigAmount`) ou la recherche (`TradeSearch`), les filtres sur une ligne (`ChipRow`), la liste (`TradeRow`, une image devant), puis **le** bouton or (`PageAction`). Un filtre touché deux fois s'enlève. L'hexagone des initiales est or quand la personne doit de l'argent.
- Une fiche (produit, client, vente) : l'image ou l'hexagone et le nom, les actions rares sur une ligne, le chiffre qui compte, l'histoire en lignes, ce qu'on change ou annule plié (`FoldCard`), puis le bouton or.
- Les pages communes (formulaires, rapports, réglages) prennent les formes du métier par le seul bloc `.metier` de `globals.css` : cadres blancs à filet de 2 px, champs et boutons secondaires au trait noir. Une page qui est un seul formulaire (`ONE_FORM` dans `trade-shell.tsx`) a son bouton en or. Ne pas redessiner une page commune pour cela.
- **Couture** (ADR-087, `components/trade/couture`) : on touche l'objet du métier plutôt que de remplir un champ. `MeasureFields` (la silhouette mène au champ, le champ montre l'endroit), `StepArrows` (l'étape en noir, les faites en couleur du métier, une cible de 44 px), `OutfitArt` (la tenue dans la couleur de son tissu, toujours dite aussi en mots), `WorkshopOrders` (une étape à la fois sur téléphone, quatre colonnes sur ordinateur). Motif en zigzag, choisi par `data-metier`.
- **Beauté** (ADR-089, `components/trade/salon`) : `SalonAgenda` (une colonne par coiffeuse, l'heure en cours dans la couleur du métier, le temps libre en pointillés et touchable ; l'échelle grandit quand un créneau court ferait une cible de moins de 44 px), `SlotField` (les heures prises sont grisées et dites « pris »), `ShadePicker` (huit teintes en hexagones, toujours nommées), `NextVisit`, `LoyaltyCard`. Violet `#7a3ca3`, motif en étoiles. `StepArrows` est partagé avec Couture.
- **Quincaillerie** (ADR-090, `components/trade/hardware`) : `WorksiteArt` (le mur, la dalle, le carrelage ou le toit, avec sa cote), `Estimator` (les dimensions donnent les quantités, les quantités donnent le devis, sur le même écran), `LoadBar` (« 300 sur 525 », toujours dit aussi en mots), `SignatureField` (au doigt, facultative ; le nom suffit). Brique `#b9804e`, motif en briques. `StepArrows` sert aussi au devis, en lecture.
- **Téléphonie** (ADR-091, `components/trade/phones`) : `DiagnosisField` (on touche ce qui est cassé sur le téléphone, le prix se construit ; rouge avec une croix, jamais la couleur seule), `CheckForm` (contrôle en 12 hexagones), `WarrantyRing` (le contour se vide avec les jours, le nombre est écrit), `ImeiCard` (vrai Code 128), `ImeiField` (scanner ou taper, vérifié aussitôt), `PassportQr`. Bleu `#3197cf`, motif en barres. Les pages publiques `/passeport` et `/reparation` reprennent la même tenue.
- **Restaurant** (ADR-092, `components/trade/restaurant`) : `TableSeats` (on touche les chaises occupées, le nombre suit ; au-delà de 14 places, les chaises s'ajoutent), `ChilliDose` (quatre piments, toujours nommés, avec « Ce que voit la cuisine »), `DishTimer` (vert, or, rouge, et une phrase), `FloorGrid` (libre, occupée, à servir, veut payer : la couleur n'est jamais seule), `KitchenWall` (un bon par carte, le plus ancien d'abord), `SplitBill`. Rouge `#a00501`, motif en vagues.
- **École** (ADR-093, `components/trade/school`) : `YearSquares` (« Année en cases » : un mois par case, l'état est toujours écrit, jamais seulement en couleur ; toucher un mois l'encaisse), `RollCall` (« Appel en un geste » : hexagones, tout le monde est présent, l'absent est gris **et** barré), `PayForm` (« Fratrie » : les enfants choisis, un seul montant, le reçu se lit avant d'encaisser), `WriteButton` (WhatsApp s'ouvre avec le message ; une personne envoie).
- **Pharmacie** (ADR-094, `components/trade/pharmacy`) : `CountdownBar` (« Compte à rebours » : plus la barre est courte, plus il faut vendre vite ; les jours sont toujours écrits), `Cabinet` (« Casier » : la case du lot est dorée **et** marquée, une touche le déplace), `ShareBar` (« Partage assurance » : deux parts, leurs montants écrits), `LotAdvice` (à la caisse : quel lot prendre et où).
- Les montants s'écrivent court (« 8 600 F ») à l'écran (`shopMoney`) ; les tickets et les factures gardent « F CFA ».
