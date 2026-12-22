import type { TradeKey } from '@/components/marketing/trade-hexagon';

/**
 * The trades of the public site (ADR-084). Three things never mixed:
 * - `today`: delivered, checked against IMPLEMENTATION_STATUS.md;
 * - `next`: drawn, not delivered, always shown as « En préparation »;
 * - `example`: a made-up shop on screens of the coming application, always
 *   captioned as an example and a preview.
 */
export type Trade = {
  slug: string;
  key: TradeKey;
  name: string;
  /** « un atelier de couture »: used in sentences. */
  place: string;
  /** Whether the application already serves this trade. */
  ready: boolean;
  title: [first: string, second: string];
  summary: string;
  seoTitle: string;
  sceneAlt: string;
  /** Free photo, without a face anyone could recognise. */
  photo: { src: string; page: string; alt: string };
  today: string[];
  next: string[];
  example: {
    shop: string;
    teaser: string;
    steps: { title: string; text: string; alt: string }[];
  };
};

export const TRADES: Trade[] = [
  {
    slug: 'commerce',
    key: 'commerce',
    name: 'Commerce',
    place: 'une boutique',
    ready: true,
    title: ['Vendez vite,', 'rachetez à temps'],
    summary:
      'Alimentation, cosmétiques, prêt-à-porter : la caisse, le stock et le crédit de votre boutique avancent ensemble.',
    seoTitle: 'Logiciel de caisse et de stock pour boutique au Sénégal',
    sceneAlt:
      'Une commerçante sourit derrière le comptoir de sa boutique, son téléphone à la main, entre des sacs de riz et des étagères de produits.',
    photo: {
      src: 'https://images.unsplash.com/photo-1546702005-7f8e5aeab4a6?w=1080&q=80&fm=jpg',
      page: 'https://unsplash.com/photos/vNrpgkrRtlk',
      alt: 'Sacs d’épices, de graines et de farines ouverts sur un marché.',
    },
    today: [
      'Scannez un produit avec le téléphone, il entre au panier',
      'Encaissez en espèces, Wave, Orange Money, carte ou à crédit',
      'Le stock baisse à chaque vente',
      'Relancez les crédits sur WhatsApp',
    ],
    next: [
      'Des produits en images, à toucher',
      'La liste de courses, remplie dès qu’un produit manque',
    ],
    example: {
      shop: 'Chez Aïssatou, alimentation générale',
      teaser:
        'Aïssatou vend deux sacs de riz et sait tout de suite qu’il faut en racheter.',
      steps: [
        {
          title: 'Aïssatou ouvre sa boutique',
          text: 'Elle voit ce qui manque et qui lui doit de l’argent.',
          alt: 'Accueil de la boutique : neuf outils, « Riz 5 kg, il reste 3 sacs » et « Moussa Diop, doit 18 000 F ».',
        },
        {
          title: 'Elle touche les produits',
          text: 'Deux riz, une huile, trois savons : 8 600 F.',
          alt: 'Caisse avec des produits en images et le bouton « Encaisser 8 600 F ».',
        },
        {
          title: 'Le client donne 10 000 F',
          text: 'La monnaie à rendre s’affiche en grand.',
          alt: 'Paiement en espèces : monnaie à rendre, 1 400 F.',
        },
        {
          title: 'La vente est notée',
          text: 'Le ticket part sur WhatsApp, le riz va sur la liste de courses.',
          alt: 'Vente enregistrée, ticket à envoyer sur WhatsApp ou à imprimer, et un sac de riz restant.',
        },
      ],
    },
  },
  {
    slug: 'couture',
    key: 'tailoring',
    name: 'Couture',
    place: 'un atelier de couture',
    ready: true,
    title: ['Des mesures', 'à la tenue prête'],
    summary:
      'Chaque commande garde sa date, son avance et ce qu’il reste à payer. Fini les tenues oubliées avant la fête.',
    seoTitle: 'Logiciel pour atelier de couture : commandes et avances',
    sceneAlt:
      'Une couturière coud un tissu doré à la machine, à côté d’un boubou bleu sur un mannequin et de rouleaux de tissu.',
    photo: {
      src: 'https://images.unsplash.com/photo-1768212565426-58b089b6386d?rect=1300,290,1900,1790&w=1080&q=80&fm=jpg',
      page: 'https://unsplash.com/photos/toQSUFO1hSA',
      alt: 'Rouleaux de tissu wax de toutes les couleurs, empilés pour la vente.',
    },
    today: [
      'Prenez une commande avec sa date et une note par tenue',
      'Notez l’avance : le reste à payer se calcule seul',
      'Suivez la commande : reçue, en préparation, prête',
      'Voyez les commandes en retard',
    ],
    next: [
      'Les mesures de chaque cliente, gardées d’une fois à l’autre',
      'Les étapes de l’atelier : mesures, coupe, couture, prêt',
      'Un lien WhatsApp pour que la cliente suive sa tenue',
    ],
    example: {
      shop: 'Atelier Fatou, couture et broderie',
      teaser:
        'Fatou retrouve les mesures de Mme Sarr et finit son boubou pour jeudi.',
      steps: [
        {
          title: 'Fatou voit sa journée',
          text: 'Un essayage à 16 h, une robe prête à remettre.',
          alt: 'Accueil de l’atelier : outils Commandes, Mesures, Essayages, et l’essayage de Mme Sarr à 16 h.',
        },
        {
          title: 'Elle trie ses commandes',
          text: 'Trois tenues en couture, dont une en retard.',
          alt: 'Liste des commandes en couture, avec le jour de remise et une commande en retard d’un jour.',
        },
        {
          title: 'Elle reprend les mesures',
          text: 'Celles de mars sont déjà là. Seule la taille a changé.',
          alt: 'Mesures de Mme Sarr sur une silhouette : épaules, poitrine, taille, hanches, longueur.',
        },
        {
          title: 'La tenue avance',
          text: '45 000 F, 20 000 F d’avance : il reste 25 000 F.',
          alt: 'Commande de Mme Sarr à l’étape Couture, reste à payer 25 000 F.',
        },
      ],
    },
  },
  {
    slug: 'beaute',
    key: 'beauty',
    name: 'Beauté',
    place: 'un salon de beauté',
    ready: true,
    title: ['Du rendez-vous', 'au prochain passage'],
    summary:
      'Coiffure, soins, onglerie : vos rendez-vous, vos services et vos produits au même endroit.',
    seoTitle: 'Logiciel pour salon de coiffure et de beauté',
    sceneAlt:
      'Une coiffeuse tresse les cheveux d’une cliente assise devant un grand miroir doré.',
    photo: {
      src: 'https://images.unsplash.com/photo-1780504542368-0c5be0c95f86?w=1080&q=80&fm=jpg',
      page: 'https://unsplash.com/photos/VWX_A9ogq4M',
      alt: 'Deux mains tressent les cheveux d’une cliente.',
    },
    today: [
      'Notez un rendez-vous avec le jour et l’heure',
      'Vendez vos services et vos produits sur le même ticket',
      'Demandez une avance pour garder le rendez-vous',
      'Voyez à part ce que rapportent services et produits',
    ],
    next: [
      'L’agenda du jour, une colonne par coiffeuse',
      'La commission de chacune, calculée à chaque paiement',
      'Le prochain passage conseillé, proposé sur WhatsApp',
    ],
    example: {
      shop: 'Salon Bineta, coiffure et soins',
      teaser:
        'Khady paie ses tresses et repart avec une idée de date pour revenir.',
      steps: [
        {
          title: 'Bineta ouvre le salon',
          text: 'Cinq rendez-vous, et cinq clientes à rappeler.',
          alt: 'Accueil du salon : outils Agenda, Prestations, Caisse, et le rendez-vous de Khady Diouf à 11 h.',
        },
        {
          title: 'Elle regarde l’agenda',
          text: 'Une heure est libre : une cliente de passage peut la prendre.',
          alt: 'Agenda du jour avec une colonne pour Awa et une pour Bineta, et une heure libre.',
        },
        {
          title: 'Khady est servie',
          text: 'Tresses, soin et huile de coco sur le même ticket.',
          alt: 'Fiche de Khady Diouf : prestations, produit vendu et total de 23 000 F.',
        },
        {
          title: 'Le salon partage',
          text: 'La part d’Awa est calculée, le prochain passage est proposé.',
          alt: 'Rendez-vous payé : commission de 6 000 F et prochain passage conseillé le 26 janvier.',
        },
      ],
    },
  },
  {
    slug: 'quincaillerie',
    key: 'hardware',
    name: 'Quincaillerie',
    place: 'une quincaillerie',
    ready: true,
    title: ['Du chantier', 'à la livraison'],
    summary:
      'Vendez à la pièce, au paquet ou au sac, faites le devis et suivez ce que les chantiers vous doivent.',
    seoTitle: 'Logiciel de gestion pour quincaillerie : devis, stock, crédit',
    sceneAlt:
      'Un quincaillier au casque jaune tient un devis derrière son comptoir, entre des sacs de ciment, des parpaings et des outils.',
    photo: {
      src: 'https://images.unsplash.com/photo-1785769587815-a222f309e6cc?w=1080&q=80&fm=jpg',
      page: 'https://unsplash.com/photos/VVXyHN7G3EA',
      alt: 'Un tas de vis dorées.',
    },
    today: [
      'Vendez à la pièce, au paquet ou au sac, chacun à son prix',
      'Faites vos devis et factures en PDF',
      'Livrez avec l’adresse et les frais à part',
      'Fixez un crédit maximum par client',
    ],
    next: [
      'Le calcul d’un mur, d’une dalle ou d’un carrelage',
      'La livraison en plusieurs fois, avec ce qu’il reste',
      'La photo et la signature à la remise',
    ],
    example: {
      shop: 'Quincaillerie Fall, matériaux et outillage',
      teaser: 'M. Gueye veut un mur de 40 m². Le devis est prêt sur place.',
      steps: [
        {
          title: 'M. Fall fait le point',
          text: 'Un devis à relancer, du ciment à racheter.',
          alt: 'Accueil de la quincaillerie : outils Chantiers, Devis, Livraisons, et un devis de 248 750 F à relancer.',
        },
        {
          title: 'Il calcule le mur',
          text: '20 m sur 2 m : parpaings, ciment et sable à prévoir.',
          alt: 'Calcul d’un mur de 40 m² : 525 parpaings, 10 sacs de ciment et 1 m³ de sable.',
        },
        {
          title: 'Le devis est accepté',
          text: '100 000 F d’acompte, le reste est noté.',
          alt: 'Devis de M. Gueye accepté : total 248 750 F, acompte de 100 000 F.',
        },
        {
          title: 'Le camion part',
          text: 'Il reste 225 parpaings à livrer jeudi.',
          alt: 'Livraison 1 sur 2 : 300 parpaings sur 525 chargés, ciment complet.',
        },
      ],
    },
  },
  {
    slug: 'telephonie',
    key: 'phones',
    name: 'Téléphonie',
    place: 'une boutique de téléphones',
    ready: true,
    title: ['Vendez, réparez,', 'garantissez'],
    summary:
      'Téléphones, accessoires et réparations : une facture claire pour chaque client.',
    seoTitle: 'Logiciel pour boutique de téléphones et réparation',
    sceneAlt:
      'Un réparateur au bonnet bleu répare un téléphone à l’écran cassé, au-dessus d’une vitrine de téléphones.',
    photo: {
      src: 'https://images.unsplash.com/photo-1566728595333-75a1d7cae961?w=1080&q=80&fm=jpg',
      page: 'https://unsplash.com/photos/iuU2aZdzp_M',
      alt: 'Un client tend un téléphone à l’écran cassé au-dessus d’un comptoir.',
    },
    today: [
      'Scannez les accessoires, ou créez leurs codes-barres',
      'Envoyez une facture en PDF avec votre logo',
      'Vendez à crédit et suivez ce qu’il reste',
      'Montrez vos téléphones en ligne avec votre vitrine',
    ],
    next: [
      'Le numéro IMEI et la garantie de chaque téléphone',
      'Les réparations, du dépôt à la remise',
      'Le passeport de l’appareil, à lire avec un code QR',
    ],
    example: {
      shop: 'Touba Mobile, vente et réparation',
      teaser:
        'Cheikh accepte le prix de la réparation avant que l’écran soit changé.',
      steps: [
        {
          title: 'La boutique ouvre',
          text: 'Une réparation est finie : le client est à prévenir.',
          alt: 'Accueil de Touba Mobile : outils Caisse, Réparations, Passeports, et l’écran de Cheikh Mbaye réparé.',
        },
        {
          title: 'Un téléphone est vendu',
          text: 'Le numéro est lu, la garantie est choisie.',
          alt: 'Vente d’un téléphone à 95 000 F avec lecture du numéro IMEI et garantie de 6 mois.',
        },
        {
          title: 'Un écran est réparé',
          text: 'Le client a accepté 30 000 F avant le travail.',
          alt: 'Réparation de l’écran de Cheikh Mbaye, reste à payer 20 000 F.',
        },
        {
          title: 'L’appareil a son passeport',
          text: 'Sa garantie et son histoire suivent le téléphone.',
          alt: 'Passeport de l’appareil avec un code QR, garanti jusqu’au 22 juin 2027.',
        },
      ],
    },
  },
  {
    slug: 'restaurant',
    key: 'restaurant',
    name: 'Restaurant',
    place: 'un restaurant',
    ready: false,
    title: ['De la table', 'à la cuisine'],
    summary:
      'Les tables, les commandes et la cuisine sur le même écran, du thiéboudienne de midi aux livraisons du soir.',
    seoTitle: 'Logiciel pour restaurant : tables, cuisine et caisse',
    sceneAlt:
      'Un cuisinier prépare un thiéboudienne au poisson à côté d’une grande marmite fumante.',
    photo: {
      src: 'https://images.unsplash.com/photo-1763048443535-1243379234e2?w=1080&q=80&fm=jpg',
      page: 'https://unsplash.com/photos/0A03YQqU4CU',
      alt: 'Deux mains présentent un grand plat de viande en sauce.',
    },
    today: [],
    next: [
      'Le plan de la salle, avec les tables qui attendent',
      'La commande envoyée en cuisine en un geste',
      'Le coût de chaque plat, pour fixer le bon prix',
      'La vente sur place, à emporter ou en livraison',
    ],
    example: {
      shop: 'Le Teranga',
      teaser: 'La table 4 commande, la cuisine le voit à l’instant.',
      steps: [
        {
          title: 'Le service commence',
          text: 'Six tables occupées, une veut payer.',
          alt: 'Accueil du restaurant : outils Salle, Commandes, Cuisine, et la table 7 qui veut payer 18 500 F.',
        },
        {
          title: 'La salle en un regard',
          text: 'Libre, servie ou prête à payer : chaque table a sa couleur.',
          alt: 'Plan de la salle avec douze tables, libres, servies ou qui veulent payer.',
        },
        {
          title: 'La table 4 commande',
          text: 'Deux thiéboudiennes, un yassa sans piment.',
          alt: 'Commande de la table 4 : six articles, total 9 500 F.',
        },
        {
          title: 'La cuisine prépare',
          text: 'Le plat en retard passe en premier.',
          alt: 'Écran de la cuisine : table 1 en retard, livraison 12 et table 4.',
        },
      ],
    },
  },
  {
    slug: 'ecole',
    key: 'school',
    name: 'École',
    place: 'une école',
    ready: false,
    title: ['De la classe', 'au reçu'],
    summary:
      'Les élèves, les mensualités et les reçus, avec un seul solde par famille.',
    seoTitle: 'Logiciel pour école privée : élèves et mensualités',
    sceneAlt:
      'Une maîtresse montre un calcul au tableau à trois élèves, dont une lève la main.',
    photo: {
      src: 'https://images.unsplash.com/photo-1549380883-4dd936bbc0fa?w=1080&q=80&fm=jpg',
      page: 'https://unsplash.com/photos/GhsQRlwb3sU',
      alt: 'Une table-banc et des cahiers dans une salle de classe vide.',
    },
    today: [],
    next: [
      'Les mensualités de chaque classe, payées ou en retard',
      'Un seul solde pour tous les enfants d’une famille',
      'Le paiement en plusieurs fois, avec les dates',
      'Le reçu envoyé au parent sur WhatsApp',
    ],
    example: {
      shop: 'École Les Manguiers, maternelle et primaire',
      teaser:
        'La famille Ndiaye a trois enfants, mais un seul montant à payer.',
      steps: [
        {
          title: 'Le bureau ouvre',
          text: 'Une famille en retard, une inscription à valider.',
          alt: 'Accueil de l’école : outils Élèves, Classes, Mensualités, et la famille Ndiaye en retard de 45 000 F.',
        },
        {
          title: 'Chaque classe à jour',
          text: '142 élèves sur 160 ont payé décembre.',
          alt: 'Mensualités par classe, du CI au CM2, avec le nombre d’élèves en retard.',
        },
        {
          title: 'La famille Ndiaye',
          text: 'Trois enfants, un seul solde : 45 000 F.',
          alt: 'Solde de la famille Ndiaye pour Fatou, Ibrahima et Awa.',
        },
        {
          title: 'Le parent paie en deux fois',
          text: 'Le reçu dit ce qui reste, et pour quand.',
          alt: 'Encaissement de 25 000 F aujourd’hui et 20 000 F le 5 janvier, avec le reçu.',
        },
      ],
    },
  },
  {
    slug: 'pharmacie',
    key: 'pharmacy',
    name: 'Pharmacie',
    place: 'une pharmacie',
    ready: false,
    title: ['Le bon lot,', 'avant la date'],
    summary:
      'Les lots, les dates et les ordonnances, avec le pharmacien qui décide toujours.',
    seoTitle: 'Logiciel pour pharmacie : lots, péremption, ordonnances',
    sceneAlt:
      'Un pharmacien en blouse blanche présente une boîte de médicaments devant ses étagères.',
    photo: {
      src: 'https://images.unsplash.com/photo-1642055514517-7b52288890ec?w=1080&q=80&fm=jpg',
      page: 'https://unsplash.com/photos/tvP6pCnq9iI',
      alt: 'Des étagères remplies de boîtes de médicaments.',
    },
    today: [],
    next: [
      'Le lot à vendre en premier, avec sa date',
      'Les ordonnances, vérifiées par le pharmacien',
      'La part de l’assurance et celle du patient',
      'L’argent à sauver avant la péremption',
    ],
    example: {
      shop: 'Pharmacie du Marché',
      teaser:
        'Trois lots vont périmer : l’équipe les voit à temps et peut agir.',
      steps: [
        {
          title: 'L’équipe arrive',
          text: 'Trois lots à vendre vite, une ordonnance qui attend.',
          alt: 'Accueil de la pharmacie : outils Vente, Ordonnances, Péremption, et trois lots à vendre vite.',
        },
        {
          title: 'La vente choisit le lot',
          text: 'Celui qui périme en premier sort en premier.',
          alt: 'Vente avec le numéro de lot de chaque produit et le conseil de prendre le lot A214.',
        },
        {
          title: 'Le pharmacien vérifie',
          text: 'Rien n’est servi avant son accord.',
          alt: 'Ordonnance à vérifier par le pharmacien, avec la part de l’assurance et celle du patient.',
        },
        {
          title: 'Rien ne se perd',
          text: '86 000 F de produits à vendre ou à rendre à temps.',
          alt: 'Liste des lots qui périment dans moins de 90 jours, pour 86 000 F.',
        },
      ],
    },
  },
];

export const getTrade = (slug: string) =>
  TRADES.find((trade) => trade.slug === slug);

export const sceneOf = (trade: Trade) =>
  `/illustrations/metiers/${trade.slug}.svg`;

/** Screens of the coming application, `step` from 1 to 4. */
export const previewOf = (trade: Trade, step: number) =>
  `/screens/2026-12-22/apercu/${trade.slug}-${step}.webp`;
