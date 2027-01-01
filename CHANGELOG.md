# Journal des versions

Le numéro suit [SemVer](https://semver.org/lang/fr/) (ADR-061). Une version est close par une PR fusionnée dans `main`, puis l'étiquette `vX.Y.Z` posée par le propriétaire sur le commit de fusion.

## Non publié — branche `claude/recherche-et-guide`

- **Recherche** : dans la vitrine publique et l'ordonnance, ce qu'on tape avant la fin du chargement de la page n'est plus perdu.
- **Guides** : « vendre sans internet » devient « Coupure internet en boutique » et dit que la caisse demande internet pour le moment (ADR-057). Trois autres guides sont corrigés de la même façon.

## Non publié — branche `claude/metiers-disponibles`

- **Site public** : Restaurant, École et Pharmacie sont « Disponible » ; chaque page métier liste ce que l'application fait aujourd'hui.
- **Recherche de l'accueil** : ce qu'on tape avant la fin du chargement de la page n'est plus perdu.

## Non publié — branche `claude/metier-pharmacie`

- **L'application des pharmacies** (ADR-094) : dans Paramètres, « Mon application », choisissez « Pharmacie ».
- **Compte à rebours** : les lots qui vont périmer, ce qu'ils valent, et quoi en faire : demander un retour, mettre devant, sortir du stock.
- **Casier** : chaque lot a sa case ; la caisse dit quelle boîte prendre et où elle est.
- **Ordonnances** : la photo, les médicaments, l'accord du pharmacien avant de servir.
- **Partage assurance** : la part du patient s'affiche tout de suite ; les dossiers à payer sont rangés par assurance.
- **Commandes** : ce qui manque, par fournisseur, avec le message WhatsApp prêt.
- **Correction (tous les métiers)** : le 31 décembre, l'état de fin d'exercice reste « provisoire » jusqu'à minuit.

## Non publié — branche `claude/metier-ecole`

- **L'application des écoles** (ADR-093) : dans Paramètres, « Mon application », choisissez « École ». Les classes montrent qui est à jour et qui est en retard.
- **L'année en cases** : un mois par case, payé, en retard ou à venir ; touchez un mois pour l'encaisser.
- **Une famille, un seul reçu** : frères et sœurs ensemble, en une ou deux fois ; le jour du reste est noté.
- **L'appel en un geste** : tout le monde est présent, touchez les absents, prévenez la famille sur WhatsApp.
- **Inscriptions et rappels** : inscrire, valider, réinscrire ; un message prêt pour chaque famille en retard.

## Non publié — branche `claude/metier-restaurant`

- **L'application des restaurants** (ADR-092) : dans Paramètres, « Mon application », choisissez « Restaurant ». Le plan de salle montre les tables libres, celles à servir et celles qui veulent payer.
- **De la table à la cuisine** : touchez les chaises, les plats, la dose de piment ; la cuisine reçoit le bon, avec le temps qui passe.
- **Addition partagée** : chacun paie sa part, la table se libère à la dernière.
- **Menu du jour et coût des plats** : les parts qui restent, la recette, ce que chaque plat rapporte ; les ingrédients sortent du stock à la vente.
- **Téléphonie** : un IMEI tapé pendant le chargement de la page n'est plus oublié.

## Non publié — branche `claude/metier-telephonie`

- **L'application des boutiques de téléphones** (ADR-091) : dans Paramètres, « Mon application », choisissez « Téléphonie ». Scannez l'IMEI, choisissez la garantie, encaissez en une ou plusieurs fois.
- **Un passeport par téléphone** : un QR montre la garantie et l'histoire de l'appareil, jamais le nom du client.
- **Réparations** : touchez ce qui est cassé, le prix se construit ; le client l'accepte par son lien ; il suit la réparation jusqu'à « Prêt ».
- Pièces à commander, garanties en cours, contrôle en 12 points.

## Non publié — branche `claude/metier-quincaillerie`

- **L'application des quincailleries** (ADR-090) : dans Paramètres, « Mon application », choisissez « Quincaillerie ». Tapez les dimensions d'un mur, d'une dalle, d'un carrelage ou d'un toit : les quantités et le devis se font tout seuls, avec vos dosages.
- **Du devis au camion** : le client accepte, on livre en plusieurs fois, le reste à livrer se voit ; le stock baisse à chaque livraison ; le client signe au doigt ; on encaisse à la fin.
- **Prix de gros** pour les clients qui y ont droit ; unités m², m³ et tonne.
- **Commandes** : le bouton d'étape ne peut plus viser la commande ouverte juste avant.

## Non publié — branche `claude/metier-beaute`

- **L'application des salons** (ADR-089) : dans Paramètres, « Mon application », choisissez « Beauté ». L'agenda du jour montre chaque coiffeuse, ses rendez-vous et ses heures libres ; une même personne n'est jamais prise deux fois à la même heure.
- **Du fauteuil au paiement** : elle arrive, on commence, on encaisse ; la part de la coiffeuse est calculée, le prochain passage est proposé sur WhatsApp.
- **Rappels** des clientes de demain et de celles qui tardent à revenir ; **carte de fidélité** à étoiles, depuis les visites déjà payées ; **teinte** retrouvée à la visite suivante ; **parts de l'équipe** par jour ou par mois.

## Non publié — branche `claude/metier-couture`

- **L'application des ateliers de couture** (ADR-087) : dans Paramètres, « Mon application », choisissez « Couture ». Les tenues avancent de Mesures à Coupe, Couture et Prêt ; les mesures de chaque client restent d'une commande à l'autre ; l'essayage du jour et les retards se voient dès l'accueil ; le client est prévenu sur WhatsApp d'un toucher.
- **Le client suit sa tenue** depuis un lien envoyé sur WhatsApp, sans compte.
- **Photos** du modèle ou du tissu sur la commande ; **tissu de l'atelier** choisi dans le stock, qui baisse à la coupe et prévient s'il en manque ; **Imprimer** les commandes en cours.
- **Prendre une commande** en quatre étapes : le client, ses mesures sur une silhouette, la tenue et la couleur du tissu, la date et l'avance.

## Non publié — branche `claude/metier-commerce`

- **La nouvelle application pour les commerces** (ADR-085) : dans Paramètres, « Mon application », choisissez « Commerce ». Tous les outils sur un écran, une recherche unique, une caisse en images, la monnaie à rendre en grand, le ticket sur WhatsApp en un toucher. Sans ce choix, rien ne change.
- **Connexion et compte** : les pages passent au noir et or, avec le nouveau logo.
- **Stock, Ventes, Clients et Argent** : refaits comme la caisse, pour les boutiques en « Commerce ». Le dessin du produit et ce qu’il en reste, le total du jour en grand, « Rappeler » en un toucher, vos caisses en une liste.
- **Fiches produit, client et vente** refaites en « Commerce » : ce qui reste en grand et « J’ai reçu du stock », le carnet du client et « Il a payé », le ticket à envoyer ou imprimer. Les formulaires, Achats, Dépenses, Rapports, clôture et Vitrine prennent les mêmes formes.
- **Icône** de l’application en noir et or.
- **Ventes et Alertes** : deux défauts de mise en page et de lecture d’écran corrigés.

## Non publié — branche `claude/site-noir-et-or`

- **Site public refait en noir et or** (ADR-083) : nouvel accueil présenté par métier, nouveau logo, police Figtree ; guides et pages légales aux mêmes couleurs. L’application ne change pas.
- **La vision et un exemple par métier** (ADR-084) : huit pages métiers illustrées, avec ce qui marche dès aujourd’hui et ce qui est en préparation.
- **Plus de promesse de vente sans internet** sur l’accueil, dans les moteurs de recherche, l’image de partage et à la connexion : elle est suspendue (ADR-057).

## Non publié — branche `claude/factures-chiffre-affaires`

- **Factures payées dans le chiffre d’affaires** (ADR-080) : à l’Accueil, dans les Statistiques et la comparaison des boutiques, au jour de chaque paiement ; jamais deux fois pour la facture d’une vente.

## Non publié — branche `claude/installer-des-l-accueil`

- **Installation proposée une fois connecté** : la boîte « Installer Nagaw Business » s’ouvre juste après la création du compte ou dès la connexion, quand l’application n’est pas installée sur le téléphone ; jamais sur le site public ni sur les pages de connexion. Sur Android, « Installer » ouvre directement l’installation ; sur iPhone, les gestes à faire sont montrés.
- **Application déjà installée reconnue sur l’appareil** : sur Android et ordinateur, Chrome dit au site si l’application est sur l’appareil ; ouverte dans le navigateur, elle n’est plus proposée. La vérification se fait sur l’appareil, rien n’est gardé sur le serveur. Sur iPhone, Safari ne le permet pas : la proposition s’arrête quand on la ferme sur ce téléphone, et rien n’est proposé dans l’application ouverte depuis l’écran d’accueil.
- **Vidéo d’installation sur iPhone** : sur Safari, une vidéo de 30 secondes sous-titrée en français (voix off à ajouter) montre les gestes un par un (0,5 Mo, téléchargée seulement si on appuie sur Lecture). Les étapes écrites restent en dessous.

## Non publié — branche `claude/scan-panier`

- **Pas de doublon au panier** (ADR-079) : un code scanné dont le produit est déjà au panier n’ajoute rien ; la quantité se change dans le panier.
- **Prix actuel au scan** (ADR-079) : un produit à prix tapé scanné entre au prix de sa fiche, sans ouvrir la saisie ; il se change dans le panier.
- **Scan validé visible** : le cadre de visée passe au vert avec une coche quand le code est pris.
- **Bip et vibration au scan** : un bip aigu et une courte vibration quand le code est pris ; deux bips graves et une vibration plus longue quand il est inconnu.
- **Scanner pour ajouter un produit** : à côté de « Ajouter un produit », un bouton scanner lit la boîte et ouvre le formulaire avec le code rempli ; si la boutique a déjà ce code, la page le dit avec « Voir ce produit ».

## Non publié — branche `feat/barcode-scan`

- **Scanner le code en ajoutant un produit** (ADR-078) : « Scanner » à côté du champ Code-barres (produit et unité de vente) remplit le code avec la caméra.
- **Code inconnu à la caisse** (ADR-078) : le propriétaire ou un gérant touche « Ajouter ce produit », tape le nom et le prix, et le produit part au panier avec le code lu. Un vendeur est invité à appeler le gérant.
- **« Créer un code »** pour un produit sans code-barres, et **« Imprimer des étiquettes »** : planche A4 de 24 étiquettes avec le code seul (sans nom ni prix), à imprimer ou enregistrer en PDF.
- Une boîte lue en UPC-A ou en EAN-13 est reconnue dans les deux cas.

## Non publié — branche `claude/session-empreinte`

- **Se reconnecter après 15 minutes hors de l'application** (ADR-077) : au retour, le code est demandé à nouveau, ou l'empreinte. Le délai est réglable en base (`session_idle_minutes`). Hors ligne, la caisse continue de vendre ; ce qui attend part après la reconnexion.
- **L'empreinte s'ouvre seule** (ADR-077) : sur un téléphone où elle est activée, l'écran « Bon retour » ouvre directement le capteur, sans la liste des clés d'accès ni « Continuer ». La touche empreinte du pavé répond tout de suite au toucher.

## Non publié — branche `claude/connexion-empreinte`

- **Empreinte sur téléphone seulement** : proposée après une connexion par code sur un téléphone ou une tablette, jamais sur un ordinateur ; sur ordinateur, Paramètres › Empreinte montre les téléphones enregistrés pour en retirer un. Si l'empreinte échoue à l'activation, « Continuer avec mon code secret » mène à l'espace.
- **Panneau de connexion animé** sur ordinateur : entrée du logo et des textes, cercles qui respirent, phrase du bas qui change toutes les 4 s ; bouton pour arrêter l'animation (WCAG 2.2.2), immobile quand l'appareil demande moins de mouvement.
- **Correctif** : la page `/empreinte` n'est plus pré-rendue (erreur `Date.now()` de Next.js).

- **Nouvelle page de connexion** (ADR-076) : le numéro d'abord, puis le code sur le pavé, partout ; le numéro à moitié masqué sur un téléphone connu ; tout tient sans défiler sur un petit Android ; code faux en rouge sous les points, « Trop d'essais » à part ; « Créer ma boutique » devient une carte ; sur ordinateur, l'écran de démarrage de Nagaw à gauche.
- **Connexion par empreinte** (ADR-076), à activer après une connexion par code ou dans Paramètres › Compte › Empreinte : le code est retapé pour l'activer, l'empreinte reste dans le téléphone, la touche empreinte apparaît à gauche du 0. Retirer un téléphone perdu en un toucher ; un nouveau code donné par l'équipe retire les empreintes.

## Non publié — branche `claude/ma-vitrine`

- **Ma vitrine** (ADR-075), à allumer dans Paramètres › Ma vitrine : le catalogue de la boutique en lien web (`/b/chez-awa`) à partager sur le statut WhatsApp et les réseaux. Les clients voient les articles et services choisis (prix ou « Prix sur demande », disponibilité en mots, jamais de chiffre de stock ni de prix d'achat), commandent en trois étapes sans compte, choisissent le jour du retrait et suivent leur commande par un lien. Paiement à la remise, retrait à la boutique seulement.
- **Commandes « À confirmer »** : une commande de la vitrine arrive en tête de Commandes et sur le rond de l'Accueil, avec une notification ; « Accepter » (le client est lié ou créé, les prix sur demande sont tapés), « Autre jour » ou « Refuser » avec un motif, puis un message WhatsApp déjà écrit. Rien n'est envoyé par Nagaw.
- **Protection** : champ piège contre les robots, limites par adresse et par téléphone réglables en base, aucun paiement possible sur une commande à confirmer (vérifié aussi en SQL), nom et numéro d'une demande refusée effacés après 90 jours.
- **Chiffres** : visites, commandes envoyées et acceptées des 7 derniers jours, sans cookie.

## Non publié — branche `installation-iphone`

- **Installation sur iPhone et iPad** : les étapes suivent maintenant le navigateur. Safari d'iOS 26 (« … », Partager, Sur l'écran d'accueil, « Ouvrir comme app web »), Safari plus ancien (Partager en bas), Chrome, Edge et Firefox (qui savent aussi l'ajouter à l'écran d'accueil). Dans le navigateur d'Instagram, Facebook ou TikTok, la fenêtre dit d'ouvrir la page dans Safari, avec l'adresse à copier. L'iPad, qui se présente comme un Mac, est reconnu à son écran tactile. Une phrase prévient qu'il faut se connecter une fois dans l'application installée.

## Non publié — branche `admin-charte`

- **L'administration à la charte de l'application** (ADR-063) : barre latérale blanche avec liens en pilules, sur téléphone barre du haut avec « Retour », « Administration » et « Menu » (tuiles rondes), barre du bas Accueil · Boutiques · Comptes · Factures ; onglets en pilules noires comme dans les boutiques ; cartes « À faire » sans ombre, icônes sur pastille ; pastilles de la liste des boutiques en ligne sur téléphone.

## Non publié — branche `profils-affichage`

- **Recherche de l'administration corrigée** : chercher un compte par son adresse e-mail, ou une boutique dont le nom contient un chiffre, ne remonte plus les numéros de téléphone qui contiennent ces chiffres.
- **Administration plus simple** : un bloc « À faire » en tête du tableau de bord (factures à encaisser, demandes d'offre, boutiques suspendues), un menu rangé par usage, des pastilles dans la liste des boutiques (à vie, échéance, facture à payer ou en retard) et, sur la fiche d'une boutique, une ligne d'état et des liens « Sur cette fiche » vers chaque partie.
- **Archiver depuis l'administration** (ADR-074) : une boutique (fermée et rangée, restaurable), un compte (plus de connexion, page « Comptes »), les produits, clients, fournisseurs et catégories d'une boutique, et annuler ses ventes et factures, une fois entré dans la boutique avec un motif. Rien n'est effacé.
- **Abonnements d'un mois ou d'un an** (ADR-073) : prolongation à la main par l'administration, renouvellement automatique avec une facture à payer, suspension si elle n'est pas marquée payée après 15 jours, retour en Gratuit sans renouvellement, abonnement à vie accordé par l'administrateur seul ; page « Factures » de l'administration.
- **Une application à la taille de chaque boutique (ADR-067)** : à la création, « Comment travaillez-vous ? » (crédit, stock, factures, équipe) ; le Menu et l'Accueil n'affichent que ce qui sert ; Paramètres › Mon application pour cacher ou rallumer chaque partie, choisir si les nouveaux produits comptent leur stock, ou tout afficher ; « Produits » à la place de « Stock » dans la barre du bas quand rien n'est compté. Rien n'est supprimé, et les boutiques existantes ne voient aucun changement.
- **La barre du bas suit la boutique** : un atelier qui facture a « Factures », une boutique qui vend à crédit sans compter son stock a « Crédit » ; ce qui quitte la barre reste dans le Menu.
- **Création de boutique en trois étapes**, comme la maquette : votre boutique, ce que vous vendez, vos habitudes, puis un aperçu « Voici votre application ».
- **Taper un montant** (ADR-069) : la caisse vend ce qui n'est pas au catalogue, avec le mot écrit sur le ticket (« Pain ») ; le propriétaire peut ensuite l'ajouter à ses produits en un toucher.
- **Prix tapé à chaque vente** (ADR-069) : un produit dont le prix change (poisson, tas d'oignons) affiche « Prix à taper » ; le vendeur tape le prix, sans que cela compte comme une remise.
- **Compter le stock ?** (ADR-070) : un produit souvent vendu dont le stock n'est pas compté est proposé sur l'Accueil, avec « Compter son stock », « Plus tard » ou « Ne plus proposer ».
- **Services et produits à part** (ADR-071) : sur l'Accueil d'une boutique qui vend les deux, ce que rapportent les services et ce que rapportent les produits.
- **Commandes** (ADR-072), option à allumer dans Mon application : prendre une commande (articles du catalogue ou sur mesure, date et heure, retrait ou livraison avec frais à part), recevoir des avances, suivre les étapes jusqu'à « En livraison », remettre au client (une vraie vente, avances déduites, ticket « Commande C-… ») ou annuler en rendant l'avance. Rond « Commandes » sur l'Accueil et entrée du Menu, jamais dans la barre du bas.
- **Scanner un produit** (ADR-068) : « Scanner » ouvre la caméra ; chaque code-barres ou QR code lu ajoute son produit au panier, une seule fois tant qu'il reste visible. Un lecteur branché fait de même avec « Entrée ».
- **Ventes** : un bouton « Nouvelle vente » en haut de la page ouvre la caisse (pour qui peut vendre).
- **Caisse** : le moyen de paiement et l'opérateur choisis sont en vert, la couleur de l'argent qui entre.
- **Caisse plus logique** : à l'étape « Encaisser », le panier d'abord, puis le moyen de paiement, puis « Valider la vente », toujours visible en bas de l'écran du téléphone.

## Non publié — branche `refonte-v3`

- **V3 « Teranga » (ADR-063)** : design épuré (page blanche, cartes grises sans ombre, boutons noirs), barre du bas Accueil · Ventes · Caisse · Stock · Argent, Menu en grille, Accueil avec carte sombre des ventes, raccourcis ronds et « Ils vous doivent », bouton « Masquer » les montants, crédit du client en discussion avec rappel WhatsApp modifiable, deux coches sur les ventes enregistrées, écran Argent avec une carte par compte, vue rapide du stock, site public réécrit.
- **Écrans alignés sur les maquettes V3** : dépense au pavé numérique, clôture de tous les comptes en une fois, Paramètres en menu, Équipe avec invitation WhatsApp et rôle en cartes, Factures qui s'ouvrent sur « À encaisser », fiche produit courte, création de boutique en une étape, caisse et paiement redessinés, Menu enrichi, Ventes compactes.
- **Densité native** : texte principal 16 px, secondaire 14 px, cibles de 44 px, titres et grands chiffres resserrés, marges et icônes réduites en proportion (ADR-066).
- **Gros montants** : `9,99 Md F CFA`, `2,42 M F CFA`, `12,5 k F CFA` seulement quand le montant entier ne tient pas, le montant exact restant en infobulle et pour les lecteurs d'écran (ADR-065).
- **Numéro de téléphone avec drapeau** : pays avec drapeau et indicatif, numéro mis en forme et vérifié selon le plan du pays (ADR-064) ; pages de connexion et d'inscription redessinées ; plus de lien « ancien compte avec une adresse e-mail ».
- **Diagrammes à la charte V3** : colonnes vertes arrondies, barres violettes fines, moyens de paiement en barres avec images.
- **Ticket en photo et en PDF** : fichiers préparés à l'avance (partage immédiat, iPhone compris), image plus nette, nom de fichier lisible, envoi possible aussi depuis la fiche d'une vente.
- **Images pour guider** : pavé numérique commun (connexion, dépense), logos et images des comptes, des catégories de dépense et des moyens de paiement.
- **Nouvelle dépense en trois étapes**, boutons du ticket en actions rondes, Accueil allégé avec la période en pastille dans la carte des ventes.

## 2026-11-17 — fusionné (PR #53)

- **Refonte de l'interface (ADR-062)** : teintes adoucies, barre du bas à cinq entrées avec « Vendre » au centre et « Menu » dans l'en-tête, Accueil qui commence par « Vous avez gagné » et « À faire aujourd'hui », caisse en trois étapes annoncées, « Relancer » sur la carte du client qui doit, écran Argent simplifié, page d'accueil publique raccourcie avec de nouvelles captures.

## 1.0.0 — 2026-11-04

Première version complète de l'application de gestion de boutique (ADR-019). Elle couvre les phases 8 à 18 de `docs/ROADMAP.md`, les lots du plan d'amélioration fusionnés jusqu'au 2026-11-03 et les ADR jusqu'à ADR-060.

### Contenu

- **Compte et boutique** : connexion par numéro de téléphone et code secret (ADR-058), seul le code demandé sur un téléphone déjà connecté (ADR-059) ; boutiques, équipe, invitations par lien (ADR-015), rôles, logo de la boutique.
- **Produits et stock** : catégories, unités, photos, services (ADR-045), taxes configurables, mouvements de stock en ajout seul, entrées fournisseur, pertes, inventaire, alertes de stock bas.
- **Ventes** : caisse, paiements multiples (espèces avec rendu, Mobile Money avec logos Wave, Orange Money et Mixx, carte, crédit), clients et créances, relance sur WhatsApp, retours et annulations, ticket partagé.
- **Hors ligne** : l'appareil est la référence (ADR-053), opérations idempotentes (`client_operation_id`), synchronisation `POST /api/v1/sync`, preuve de réception, opérations refusées affichées et renvoyables.
- **Factures et devis** : numérotation par le serveur, conversion devis → facture, PDF aux couleurs de la boutique, paiements partiels, avoirs, partage WhatsApp, boutons flottants.
- **Clients et fournisseurs** : import et export des contacts du téléphone, menu « ⋮ », suppression par archivage (ADR-060).
- **Statistiques et trésorerie** : tableau de bord refondu, chiffre d'affaires, marge, dépenses, caisses, clôture de caisse, comparaison entre boutiques.
- **Comptabilité** : journal des recettes et dépenses SYSCOHADA, état de fin d'exercice, export CSV.
- **Offres** : Gratuit (10 produits), Essentiel (50), Pro (sans limite) ; demande d'offre payée par Wave avec référence, validée à la main (ADR-056).
- **Administration et observabilité** : administration plateforme, accès à une boutique, métriques de synchronisation, alertes, notifications.
- **Application** : PWA installable, mobile d'abord (360 px), design system de `docs/DESIGN.md`, interface en français, site public avec blog et pages légales.

### Hors de la version 1.0

- Impression du ticket en Bluetooth (ADR-022) : en attente d'une imprimante réelle.
- Paiement en ligne des offres, renouvellement et rappel mensuel.
- Comptabilité en partie double.
- Publication sur les magasins d'applications, interface en wolof.
- IA (ADR-007).

### Réserves connues

Voir la section « Version 1.0 » de `IMPLEMENTATION_STATUS.md` : migrations à appliquer en production, réglages Supabase et Vercel, sauvegardes, essais sur de vrais téléphones et contre le vrai Supabase, droit d'usage des logos Mobile Money, pilote à mener.
