# Vidéos « Installer sur iPhone »

Montrées dans la boîte « Installer Nagaw Business » sur iPhone et iPad
(`apps/web/src/components/pwa/install-app.tsx`), au-dessus des étapes écrites.

| Guide       | Navigateur                           | Fichier                                               |
| ----------- | ------------------------------------ | ----------------------------------------------------- |
| `safari-26` | Safari d’iOS 26 (« … » → Partager)   | `apps/web/public/videos/installer-iphone-safari-26.*` |
| `safari`    | Safari plus ancien (Partager en bas) | `apps/web/public/videos/installer-iphone-safari.*`    |

Chrome, Edge et les navigateurs d’Instagram ou Facebook gardent les étapes écrites.

## Fabrication

- `scene.html` dessine un téléphone générique (aucune image d’Apple), la page de
  l’application (`public/screens/…/mobile/accueil.png`) et chaque geste. Tout est
  fonction du temps : `render.mjs` la filme image par image (30 i/s), zoome sur le
  geste en cours et encode en H.264 540 × 720 (lisible par Safari).
- La voix off est générée avec ElevenLabs (voix « Perle », français standard),
  à partir des textes de `SCRIPTS` dans `render.mjs`. Ses pauses découpent les
  paragraphes : chaque geste tombe sur le mot qui le décrit.
- Sorties : `.mp4` (vidéo + voix), `.webp` (image avant lecture), `.vtt`
  (sous-titres français), et `apps/web/src/lib/pwa/install-videos.json` (durée
  et poids affichés à côté de la vidéo).

```
PLAYWRIGHT_CHROMIUM_PATH=… node scripts/install-videos/render.mjs safari-26 voix-ios26.mp3
PLAYWRIGHT_CHROMIUM_PATH=… node scripts/install-videos/render.mjs safari voix-safari.mp3
```

Sans fichier de voix, la vidéo est muette et calée sur une estimation (aperçu).

## À refaire quand

- Apple change les gestes ou les mots (« Sur l’écran d’accueil », « Ouvrir comme
  app web ») : modifier `scene.html`, le texte de `SCRIPTS`, régénérer la voix ;
- l’écran d’accueil de l’application change beaucoup : nouvelle capture.
