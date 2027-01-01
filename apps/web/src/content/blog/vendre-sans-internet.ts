import type { Article } from '@/lib/blog/types';

export const article: Article = {
  slug: 'vendre-sans-internet',
  title:
    'Coupure internet en boutique : continuer à servir sans perdre une vente',
  seoTitle: 'Coupure internet en boutique : ne perdez aucune vente',
  description:
    'Coupure de réseau, plus de forfait : comment continuer à servir vos clients, noter vos ventes, puis les enregistrer sans en oublier. Et comment tester une caisse.',
  category: 'ventes',
  keywords: [
    'coupure internet boutique',
    'vendre sans connexion',
    'caisse hors ligne',
    'logiciel de caisse sans internet',
  ],
  published: '2026-10-26',
  updated: '2027-01-01',
  summary: [
    'Préparez la coupure avant qu’elle arrive : un forfait de secours, un téléphone chargé et un carnet près de la caisse.',
    'Pendant la coupure, notez chaque vente tout de suite : produit, quantité, prix, moyen de paiement.',
    'Au retour du réseau, une seule personne enregistre les ventes du carnet et barre chaque ligne.',
    'Toutes les caisses ne marchent pas sans réseau : testez la vôtre en mode avion.',
  ],
  body: `
Quand internet coupe, le client est toujours devant vous. Avec un peu de préparation, vous continuez à servir, et aucune vente ne manque le soir. Ce guide donne une méthode qui marche avec n’importe quelle application, puis explique ce qu’est une **caisse hors ligne** et comment la tester.

## Préparer la coupure avant qu’elle arrive

- **Une deuxième carte SIM**, chez un autre opérateur, avec un petit forfait. Quand un réseau tombe, l’autre marche souvent encore.
- **Le partage de connexion** : apprenez à vos vendeurs à partager l’internet d’un téléphone avec un autre.
- **Une batterie externe chargée** : une coupure de courant arrête aussi le Wi-Fi.
- **Un carnet et un stylo près de la caisse**, avec les colonnes déjà tracées.
- **La liste des prix** des produits que vous vendez le plus, sur papier.

## Pendant la coupure : noter chaque vente

1. Regardez d’abord si c’est le réseau ou le forfait : le mode avion, activé puis coupé, suffit parfois.
2. Essayez la deuxième carte SIM ou le partage de connexion.
3. Si rien ne marche, notez la vente dans le carnet **avant** de servir le client suivant.

| À noter | Exemple | Pourquoi |
| --- | --- | --- |
| L’heure | 11 h 20 | Retrouver une vente en cas de doute |
| Le produit et la quantité | Riz 25 kg, 2 sacs | Garder un stock juste |
| Le prix payé | 28 000 F | Le prix peut changer plus tard |
| Le moyen de paiement | Espèces | Compter chaque caisse le soir |
| Le nom, si c’est à crédit | Awa Ndiaye | Ne pas perdre une dette |

Pour un paiement par Wave ou Orange Money, attendez le message de confirmation **sur votre téléphone** avant de donner la marchandise. Une capture d’écran montrée par le client ne suffit pas. Pour un crédit, restez sous [le plafond de chaque client](/blog/credit-clients-boutique).

## Au retour du réseau : enregistrer sans rien oublier

- **Une seule personne** enregistre les ventes du carnet, dans l’ordre. À deux, on compte une vente deux fois.
- **Barrez chaque ligne** dès que la vente est enregistrée.
- Vérifiez le prix : mettez celui que le client a payé.
- Faites-le **avant de compter la caisse le soir**. Sinon, l’argent du carnet apparaîtra comme un écart. Voir [la clôture de caisse](/blog/cloture-de-caisse).

## Qu’est-ce qu’une caisse hors ligne ?

Certaines applications ont une caisse hors ligne : les produits, les prix et les clients sont copiés sur le téléphone. La vente s’y enregistre d’abord, puis part au serveur quand le réseau revient. C’est pratique, mais délicat : mal faite, une telle caisse peut compter une vente deux fois ou en perdre une sans le dire.

D’autres applications demandent internet pour chaque vente. Les chiffres sont justes tout de suite, sur tous les téléphones, mais il faut le carnet pendant une coupure. Pour le reste de l’écran de vente, voir [ce qu’une application de caisse doit faire](/blog/application-caisse-telephone).

## Comment tester une caisse en cinq minutes

1. Ouvrez la caisse avec le réseau, puis passez le téléphone **en mode avion**.
2. Fermez complètement l’application et rouvrez-la. La caisse s’affiche-t-elle ?
3. Faites une vente. Est-elle acceptée, ou l’application dit-elle clairement qu’elle ne peut pas ?
4. Remettez le réseau. La vente apparaît-elle une seule fois ?
5. Vérifiez que le stock a baissé une seule fois.

Le pire n’est pas une caisse qui refuse de vendre sans réseau : c’est une caisse qui accepte la vente, puis la perd.

## Dans Nagaw Business

**Pour le moment, la caisse de Nagaw Business demande internet.** Sans réseau, elle ne s’ouvre pas et n’enregistre pas de vente ; elle le dit clairement, et votre panier est gardé tant que la page reste ouverte. Une connexion mobile suffit, car une vente envoie très peu de données.

Si le réseau coupe juste au moment de l’envoi, la vente reste sur le téléphone et repart ensuite toute seule. Elle n’est jamais comptée deux fois. Pendant une longue coupure, utilisez le carnet, puis enregistrez vos ventes au retour du réseau.

Pour choisir l’ensemble de votre outil, lisez aussi [comment choisir un logiciel de gestion de boutique](/blog/logiciel-gestion-boutique).
`,
  faq: [
    {
      question: 'Peut-on vendre sans connexion internet avec une application ?',
      answer:
        'Cela dépend de l’application. Certaines gardent les ventes sur le téléphone et les envoient plus tard. D’autres, comme Nagaw Business pour le moment, demandent internet : pendant une coupure, notez les ventes dans un carnet.',
    },
    {
      question: 'Comment enregistrer les ventes faites pendant une coupure ?',
      answer:
        'Une seule personne les enregistre dans l’ordre, au prix payé par le client, et barre chaque ligne du carnet. Faites-le avant de compter la caisse le soir.',
    },
    {
      question:
        'Une vente peut-elle être perdue si le réseau coupe pendant l’envoi ?',
      answer:
        'Dans Nagaw Business, une vente dont l’envoi échoue reste sur le téléphone et repart toute seule au retour du réseau. Elle n’est comptée qu’une fois. Gardez ce téléphone et ne l’effacez pas avant l’envoi.',
    },
  ],
  related: [
    'application-caisse-telephone',
    'cloture-de-caisse',
    'logiciel-gestion-boutique',
  ],
};
