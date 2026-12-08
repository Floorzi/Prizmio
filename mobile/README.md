# Prizmio app

Expo (SDK 58) / React Native app for iPhone and Android. Routes are in `app/` (expo-router), everything else in `src/`.

## Run it on a phone

```
cd mobile
npm install
npm start
```

Scan the QR code with the Expo Go app (Android) or the Camera app (iPhone). Every package used here is in Expo Go, so no custom build is needed yet. When a native module outside Expo Go is added (the photo wall-painting feature will likely need one), make a dev build instead: `npx expo run:android` / `npx expo run:ios`, or `eas build --profile development`.

## Shared code

The app does not copy the color engine. It imports the website's own files:

- `../engine/color.mjs`: all color math
- `../site/lib/ids.js`, `words.js`, `schemes.js`, `names.js`, `index-client.js`: ids, verdict wording, palettes, name line breaks, search ranking

`metro.config.js` makes this work: it watches the repo root, resolves packages from `mobile/node_modules` only, and accepts `.mjs`.

## Data

`npm start` (and `android`, `ios`, `web`, `build`) first runs `scripts/sync-data.mjs`. That rebuilds `site/public/colors.json` with the website's `build-index.mjs` and copies it to `assets/colors.json`, which is bundled into the app. Run `npm run sync-data` by hand before a bare `npx expo export`.

## Links

`src/links.js` holds the website origin (`SITE`) and the sample links, which mirror `SAMPLE` in `scripts/paint/page-data.mjs`. Shop opens the color's page on the website for now.

## Placeholder

- **Paint tab** (`app/(tabs)/paint/`): headline and a disabled button only. It has its own route folder and stack so the real feature drops in.
- **From a photo** (`app/photo.js`): sampling is real, not faked, but has only been checked in code, not on a phone. It crops a small patch with `expo-image-manipulator`, reads the PNG in JS (`src/png.js`) and averages it in linear light. Check tap position and photo rotation on a real device.

## Screenshots

```
npx expo export --platform web
npm run shots
```

Writes phone-size screenshots of the web export to `shots/` (ignored by git). Needs Chrome; set `CHROME` if it is not in the default Windows location.
