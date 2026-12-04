#!/usr/bin/env node
/**
 * Renders one installation video for iPhone (see README.md).
 *
 *   node scripts/install-videos/render.mjs <safari-26|safari> [voice.mp3]
 *
 * The voice's pauses split it into paragraphs (intro, one per step,
 * ending): the gestures of `scene.html` are placed on those times, so the
 * finger touches « Partager » while the voice says it. Without a voice,
 * the paragraphs are estimated from the script, for a silent preview.
 *
 * Writes to apps/web/public/videos/: the MP4 (H.264 + AAC, for Safari),
 * its poster (WebP) and its captions (WebVTT).
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const WEB = join(ROOT, 'apps/web');
const OUT_DIR = join(WEB, 'public/videos');
const FPS = 30;

/** The words of the voice, paragraph by paragraph (also the captions). */
export const SCRIPTS = {
  'safari-26': [
    'Installez Nagaw Business sur votre iPhone, en trois gestes.',
    'D’abord, touchez les trois points, à droite de l’adresse du site.',
    'Ensuite, touchez « Partager ».',
    'Enfin, choisissez « Sur l’écran d’accueil ». Laissez « Ouvrir comme app web » activé, puis touchez « Ajouter ».',
    'C’est fait ! Nagaw Business s’ouvre maintenant depuis votre écran d’accueil, comme une application. À la première ouverture, connectez-vous une fois avec votre numéro et votre code.',
  ],
  safari: [
    'Installez Nagaw Business sur votre iPhone, en deux gestes.',
    'D’abord, touchez « Partager » : le carré avec une flèche, en bas de l’écran. Sur iPad, il est en haut.',
    'Ensuite, faites défiler la liste, choisissez « Sur l’écran d’accueil », puis touchez « Ajouter ».',
    'C’est fait ! Nagaw Business s’ouvre maintenant depuis votre écran d’accueil, comme une application. À la première ouverture, connectez-vous une fois avec votre numéro et votre code.',
  ],
};

const variant = process.argv[2];
const voice = process.argv[3] ? resolve(process.argv[3]) : null;
if (!SCRIPTS[variant]) {
  console.error('Usage : render.mjs <safari-26|safari> [voix.mp3]');
  process.exit(1);
}
const paragraphs = SCRIPTS[variant];

/** [start, end] of each paragraph, in seconds. */
function paragraphTimes() {
  if (voice) return parseSilences();
  // About 2.6 words a second, 0.6 s between paragraphs.
  let at = 0.4;
  return paragraphs.map((text) => {
    const length = text.split(/\s+/).length / 2.6;
    const span = [at, at + length];
    at += length + 0.6;
    return span;
  });
}

function parseSilences() {
  const result = spawnSyncStderr('ffmpeg', [
    '-hide_banner',
    '-i',
    voice,
    '-af',
    'silencedetect=noise=-38dB:d=0.25',
    '-f',
    'null',
    '-',
  ]);
  const starts = [...result.matchAll(/silence_start: ([\d.]+)/g)].map(
    (m) => +m[1],
  );
  const ends = [...result.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  const duration = +/Duration: (\d+):(\d+):([\d.]+)/
    .exec(result)
    .slice(1)
    .reduce((total, part) => total * 60 + +part, 0);
  const silences = starts.map((start, i) => [start, ends[i] ?? duration]);
  const speechStart = silences[0]?.[0] === 0 ? silences[0][1] : 0;
  const last = silences.at(-1);
  const speechEnd = last && last[1] >= duration - 0.05 ? last[0] : duration;
  // The longest pauses inside the speech separate the paragraphs.
  const inner = silences.filter(([a, b]) => a > speechStart && b < speechEnd);
  const breaks = [...inner]
    .sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
    .slice(0, paragraphs.length - 1)
    .sort((a, b) => a[0] - b[0]);
  if (breaks.length !== paragraphs.length - 1)
    throw new Error(
      `${paragraphs.length - 1} pauses attendues dans la voix, ${breaks.length} trouvées`,
    );
  const times = [];
  let at = speechStart;
  for (const [a, b] of breaks) {
    times.push([at, a]);
    at = b;
  }
  times.push([at, speechEnd]);
  return times;
}

function spawnSyncStderr(command, args) {
  const run = spawnSync(command, args, { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`${command} a échoué : ${run.stderr}`);
  return run.stderr;
}

const vtt = (s) => {
  const ms = Math.round(s * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor(ms / 60000) % 60).padStart(2, '0');
  const sec = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
  return `${h}:${m}:${sec}.${String(ms % 1000).padStart(3, '0')}`;
};

/** One cue per sentence, its time shared by length within the paragraph. */
function captions(times) {
  const cues = [];
  paragraphs.forEach((text, i) => {
    const sentences = text.match(/[^.!?]+[.!?]+/g) ?? [text];
    const [a, b] = times[i];
    const total = sentences.reduce((n, s) => n + s.length, 0);
    let at = a;
    for (const sentence of sentences) {
      const end = at + ((b - a) * sentence.length) / total;
      cues.push(
        `${vtt(at)} --> ${vtt(Math.max(end, at + 0.8))}\n${sentence.trim()}`,
      );
      at = end;
    }
  });
  return `WEBVTT\n\n${cues.join('\n\n')}\n`;
}

const times = paragraphTimes();
console.log(
  'Paragraphes :',
  times.map(([a, b]) => `${a.toFixed(2)}–${b.toFixed(2)}`).join(', '),
);

const require = createRequire(join(WEB, 'package.json'));
const { chromium } = require('@playwright/test');
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
    : {},
);
const page = await browser.newPage({ viewport: { width: 720, height: 960 } });
await page.goto(pathToFileURL(join(HERE, 'scene.html')).href);
const duration = await page.evaluate((config) => window.setup(config), {
  variant,
  seg: times,
  page: pathToFileURL(join(WEB, 'public/screens/2026-11-18/mobile/accueil.png'))
    .href,
  icon: pathToFileURL(join(WEB, 'public/icons/icon-192.png')).href,
});
await page.evaluate(() => document.fonts.ready);

mkdirSync(OUT_DIR, { recursive: true });
const name = `installer-iphone-${variant}`;
const target = join(OUT_DIR, `${name}.mp4`);
const temporary = join(OUT_DIR, `${name}.tmp.mp4`);
const frames = Math.ceil(duration * FPS);

const ffmpeg = spawn(
  'ffmpeg',
  [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'image2pipe',
    '-framerate',
    String(FPS),
    '-c:v',
    'mjpeg',
    '-i',
    '-',
    ...(voice ? ['-i', voice] : []),
    '-vf',
    'scale=540:720:flags=lanczos,format=yuv420p',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-tune',
    'animation',
    '-crf',
    '27',
    '-profile:v',
    'main',
    '-pix_fmt',
    'yuv420p',
    ...(voice
      ? // Silence after the voice, so that the picture sets the length.
        [
          '-c:a',
          'aac',
          '-b:a',
          '64k',
          '-ac',
          '1',
          '-af',
          'loudnorm=I=-16:TP=-1.5:LRA=11,apad',
          '-shortest',
        ]
      : []),
    '-movflags',
    '+faststart',
    temporary,
  ],
  { stdio: ['pipe', 'inherit', 'inherit'] },
);
const done = new Promise((ok, fail) =>
  ffmpeg.on('close', (code) =>
    code === 0 ? ok() : fail(new Error(`ffmpeg : code ${code}`)),
  ),
);

for (let frame = 0; frame < frames; frame++) {
  await page.evaluate((t) => window.setTime(t), frame / FPS);
  const jpeg = await page.screenshot({ type: 'jpeg', quality: 92 });
  if (!ffmpeg.stdin.write(jpeg))
    await new Promise((ok) => ffmpeg.stdin.once('drain', ok));
  if (frame === Math.round(((times[1][0] + times[1][1]) / 2) * FPS))
    writeFileSync(join(OUT_DIR, `${name}.frame.jpg`), jpeg);
}
ffmpeg.stdin.end();
await done;
renameSync(temporary, target);

// Poster: the first step, while the finger points at the button.
execFileSync('ffmpeg', [
  '-y',
  '-hide_banner',
  '-loglevel',
  'error',
  '-i',
  join(OUT_DIR, `${name}.frame.jpg`),
  '-vf',
  'scale=540:720',
  '-quality',
  '78',
  join(OUT_DIR, `${name}.webp`),
]);
execFileSync('rm', [join(OUT_DIR, `${name}.frame.jpg`)]);
writeFileSync(join(OUT_DIR, `${name}.vtt`), captions(times));
await browser.close();

// Length and weight shown next to the video (paid mobile data).
const metadataFile = join(WEB, 'src/lib/pwa/install-videos.json');
const metadata = existsSync(metadataFile)
  ? JSON.parse(readFileSync(metadataFile, 'utf8'))
  : {};
metadata[variant] = {
  seconds: Math.round(duration),
  bytes: statSync(target).size,
  voice: Boolean(voice),
};
writeFileSync(metadataFile, `${JSON.stringify(metadata, null, 2)}\n`);
console.log(`${target} (${duration.toFixed(1)} s, ${frames} images)`);
