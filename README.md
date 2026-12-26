<div align="center">

<!-- Hero Header -->
<h1>❄️🎯 FROSTY TARGET RUSH 3D 🎯❄️</h1>

<p><strong>3D Alpine Snowball Arcade Shooter · Giant Yeti &amp; Aurora Guardian Bosses · 60-Level Campaign · Built for YouTube Playables &amp; the Open Web</strong></p>

<p>
  <a href="https://rahulgaming08319.github.io/Frosty-Target-Rush/">
    <img src="https://img.shields.io/badge/PLAY%20LIVE-GitHub%20Pages-0ea5e9?style=for-the-badge&logo=githubpages&logoColor=white" alt="Play Live on GitHub Pages" />
  </a>
  <a href="https://github.com/rahulgaming08319/Frosty-Target-Rush">
    <img src="https://img.shields.io/badge/YouTube%20Playables-SDK%20v1-ff0033?style=for-the-badge&logo=youtube&logoColor=white" alt="YouTube Playables SDK v1" />
  </a>
  <img src="https://img.shields.io/badge/Three.js-0.186.1-049ef4?style=for-the-badge&logo=threedotjs&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178c6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/CSP-Playables%20Ready-10b981?style=for-the-badge" alt="CSP Ready" />
</p>

<p>
  <em>Step into a crisp AR winter visor and hurl snowballs across sunlit meadows, howling blizzards, and glowing aurora peaks! Shatter drifting targets, deflect Giant Yeti boulders with Ice Shields, chain massive combos, dress up your snow avatar, snap Polaroids in AR Photo Mode, and climb global daily leaderboards.</em>
</p>

<p>
  <a href="#-highlights">Highlights</a> ·
  <a href="#-game-modes">Game Modes</a> ·
  <a href="#-60-level-winter-campaign">Campaign Zones</a> ·
  <a href="#-armory--cosmetics">Armory &amp; Badges</a> ·
  <a href="#-controls">Controls</a> ·
  <a href="#-youtube-playables-sdk-v1">Playables SDK</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-local-development">Local Setup</a>
</p>

</div>

---

## ✨ Highlights

- **Crisp 3D Winter World &amp; Bloom Pipeline** — Powered by **Three.js 0.186.1** with custom PBR snow, ice, and wood textures, `EffectComposer` + `UnrealBloomPass`, dynamic aurora sky ribbons, swaying pine trees, mountain cabins, and articulated **GLB** models.
- **Boss Battles &amp; Special Events** — Confront the towering **Giant Yeti Boss** (deflect incoming boulders with your Ice Shield!), battle the **Aurora Guardian** in Endless mode, and race the clock during **Aurora Crystal Challenges**.
- **Power-Ups &amp; Tactical Depth** — Snag **Explosive Ice**, **Multi-Split**, **Frost Clock** (freezes the timer &amp; shifts the chiptune BGM to a crystalline music box!), and **Ice Shield** orbs while reading live crosswind telemetry and moving ice cover pillars.
- **Dynamic Audio &amp; Atmospheric Wind** — Procedural winter chiptune melody, real-time spatial alpine wind/gale synthesis, snow crunch footsteps, Yeti vocal cues, and layered YouTube Playables mute/pause suspension.
- **AR Photo Mode** — Capture your favorite winter action frame, toggle the Aurora skybox, stamp your combo/score, place festive stickers, and download a framed **Polaroid PNG** snapshot right from the browser.
- **Zero-CDN &amp; Strictly CSP-Clean** — All fonts (`ChakraPetch`, `VarelaRound`), `.glb` models, PBR textures, sprites, and audio assets are bundled locally alongside a minified `esbuild` output (`dist/bundle.js`). The only external script is the official YouTube Playables SDK.

---

## 🎮 Game Modes

| Mode | Focus | What Awaits |
| :--- | :--- | :--- |
| **🏔️ Campaign (1–60)** | Progressive Mastery | 60 handcrafted stages across 6 winter zones with 180 collectible ★, armored targets, wind gusts &amp; boss showdowns |
| **♾️ Endless Avalanche** | Pure Survival | Escalating Aurora Night waves, snowstorms, volatile crystals, Yeti mini-bosses &amp; Aurora Guardians |
| **📅 Daily Challenge** | 24h Seeded Run | Deterministic daily mutators (*High Wind*, *Rapid Bells*, *Dense Pillars*, *Low Gravity*, *Double Powerups*, *Blizzard Rush*), horizon ghost rivals &amp; leaderboard |
| **📸 AR Photo Mode** | Creative Capture | Aurora skybox toggle, Polaroid frames, festive stickers, combo stamps &amp; PNG download |

---

## 🗺️ 60-Level Winter Campaign

Journey through **6 themed alpine zones** (10 levels each), scaling smoothly from gentle warmups to blistering crosswind summits:

| Levels | Zone | Atmosphere | Signature Challenge |
| :---: | :--- | :--- | :--- |
| `1–10` | **Sunlit Meadow** | Crisp Alpine Sky | Warmup sightlines, gentle breezes, golden bell chimes &amp; slow ice cover |
| `11–20` | **Crystal Glade** | Sparkling Glacial | Armored 2-HP frost-plated targets &amp; dual moving pillars |
| `21–30` | **Frostbite Ridge** | Sunset Alpenglow | Stronger dusk crosswinds, thicker fog &amp; triple cover lanes |
| `31–40` | **Blizzard Pass** | Heavy Whiteout | Swirling snowstorm overlays, intense wind spikes &amp; dense action |
| `41–50` | **Aurora Summit** | Northern Lights | Emerald aurora ribbons, rapid targets &amp; precision scoring thresholds |
| `51–60` | **Diamond Peak** | Glacial Radiance | Maximum speed, tightest scale, 4 moving pillars &amp; master boss duels |

---

## 🏅 Armory &amp; Cosmetics

Unlock **9 Achievement Badges** to customize your **Snowball Skins**, **AR Visor Frames**, **Avatar Hats**, and **Winter Costumes**:

| Cosmetic Category | Unlockable Options |
| :--- | :--- |
| **Snowball Skins** | Classic Frost · Crystal Ice (`1,500+ pts`) · Golden Bell Core (`3 Bells`) · Aurora Prism (`Survive Blizzard`) |
| **AR Visor Frames** | Standard AR Cyan · Frosted Gold (`Daily Run`) · Aurora Neon (`2,500+ Daily`) · Blizzard Obsidian (`6,000+ pts`) |
| **Badges** | *Snowfall Ace* · *Glacier Sharpshooter* · *Alpine Legend* · *Frost Streak Master* · *Golden Bell Ringer* · *Chrono Glaciologist* · *Storm Tamer* · *Daily Challenger* · *Daily Summit Ace* |
| **Companion** | Toggleable **Frost Spirit** companion that levels up with XP and throws bonus assists |

---

## 🕹️ Controls

| Action | Desktop | Mobile / Touch | Gamepad |
| :--- | :--- | :--- | :--- |
| **Aim** | Mouse Move / Arrow Keys / `WASD` | Drag anywhere on screen | Left Stick / D-Pad |
| **Throw Snowball** | Left Click / `Space` / `Enter` | Release drag or tap | Primary Button |
| **Toggle Mute** | HUD `SFX` / `MUTE` button | HUD `SFX` / `MUTE` button | — |
| **Close Modal** | `Esc` or `CLOSE` button | `CLOSE` button | — |

---

## 📺 YouTube Playables SDK (v1)

**Frosty Target Rush 3D** implements the official **YouTube Playables SDK** (`https://www.youtube.com/game_api/v1`), loaded in [index.html](index.html) strictly **before** any game code, with complete CSP compliance and graceful local no-op fallbacks.

| SDK API | Requirement | Implementation |
| :--- | :---: | :--- |
| `ytgame.IN_PLAYABLES_ENV` | ✅ Required | Switches authoritative cloud save &amp; ad surfaces inside YouTube Playables |
| `ytgame.SDK_VERSION` | ✅ Exposed | Safely queried via `ytPlayables.getSdkVersion()` (never overrides `window.ytgame`) |
| `ytgame.game.firstFrameReady()` | ✅ Required | Called immediately after frame 1 renders in `startLoop()` (strictly before `gameReady`) |
| `ytgame.game.gameReady()` | ✅ Required | Called once the title screen is interactive with no blocking loading screen |
| `ytgame.system.isAudioEnabled()` | ✅ Required | Applied at startup; layered cleanly with player mute preference |
| `ytgame.system.onAudioEnabledChange()` | ✅ Required | Dynamically mutes/unmutes Web Audio BGM, SFX, wind loop &amp; speech synthesis |
| `ytgame.system.onPause()` / `onResume()` | ✅ Required | Pauses loop, releases inputs, suspends `AudioContext`, flushes cloud save on pause &amp; refreshes language on resume |
| `ytgame.game.loadData()` / `saveData()` | ✅ Required | Serialized UTF-16 well-formed JSON save (`<= 3 MiB`), strictly gated until `loadData()` completes, with immediate `flushSave()` on pause |
| `ytgame.system.getLanguage()` | ✅ Recommended | Updates `<html lang>` &amp; locale number formatting via `ytPlayables.formatNumber()` (never `navigator.language`, never saved to cloud) |
| `ytgame.engagement.sendScore()` | ✅ Recommended | Sends integer `bestScore` (`0 .. MAX_SAFE_INTEGER`) aligned with in-game high score |
| `ytgame.engagement.openYTContent()` | ✅ Recommended | Wrapped safely for `VIDEO` &amp; `PLAYABLE` links |
| `ytgame.health.logError()` / `logWarning()` | ✅ Recommended | Rate-limited hooks for `error`, `unhandledrejection`, and SDK errors |
| `ytgame.ads.requestInterstitialAd()` | ✅ Recommended | Cooldown-guarded natural breakpoints between rounds (audio &amp; loop paused safely) |
| `ytgame.ads.requestRewardedAd(id)` | ✅ Recommended | Static readable ID `frosty-target-rush-second-chance-v1` (`+15s` / Endless Revive on Game Over) |

### Verified YouTube Playables Test Suite Results

Tested against the official [YouTube Playables Test Suite](https://developers.google.com/youtube/gaming/playables/test_suite) (SDK `1.20261214.0100`):

- ✅ **SDK loaded before any game code** — Pass
- ✅ **Initial bundle `< 30 MiB`** — Pass (**14.85 MiB**)
- ✅ **`firstFrameReady` called before `gameReady`** — Pass
- ✅ **`gameReady` called** — Pass
- ✅ **`gameReady` called within 5 seconds** — Pass (**2.904 s**)
- ✅ **JS heap size `< 512 MiB`** — Pass (**37.78–47.16 MiB**)
- ⏳ **`Cloud save data < 3 MiB`** &amp; **`sendScore` integer check** — Triggered during gameplay (play a round in the Test Suite iframe to turn green)

```mermaid
flowchart LR
  A["index.html loads\nyoutube.com/game_api/v1"] --> B["Install Health Hooks\n& Sync Audio State"]
  B --> C["Render Frame 1\nfirstFrameReady()"]
  C --> D["Hydrate Language\n& Cloud Save"]
  D --> E["Title Interactive\ngameReady()"]
  E --> F["Gameplay Loop\n(Pause · Resume · Audio)"]
  F --> G["Round End\nSave + sendScore() + Ads"]
```

---

## 🗂️ Architecture

```text
Frosty-Target-Rush/
├── index.html                  # Root entry (loads YT Playables SDK before dist/bundle.js)
├── dist/
│   └── bundle.js               # Minified ES module bundle (Three.js + game via esbuild)
├── assets/
│   ├── audio/                  # Winter BGM, sampled SFX & Yeti audio (.mp3 / .wav)
│   ├── backgrounds/            # Winter clearing & foreground snowdrift layers (.png)
│   ├── fonts/                  # Local ChakraPetch & VarelaRound fonts (.ttf + OFL.txt)
│   ├── models/                 # GLB targets, pine tree, cabin, ice pillar & yeti_boss.glb
│   ├── sprites/                # Snowball & target sprites (.png)
│   └── textures/               # PBR snow, ice & wood albedo/normal/roughness maps (.png)
├── src/
│   ├── main.ts                 # Boot entry point
│   ├── ytgame.d.ts             # YouTube Playables SDK v1 TypeScript declarations
│   ├── ytPlayables.ts          # Safe ytgame bridge (UTF-16/3 MiB checks, ads, health, locale)
│   ├── platform.ts             # Unified cloud save (YT Playables) & localStorage fallback
│   ├── game.ts                 # Simulation loop, physics, bosses, lifecycle & ad flow
│   ├── world3d.ts              # Three.js WebGL2 scene, GLTF loader & bloom composer
│   ├── audio.ts                # Web Audio SFX, chiptune BGM & spatial wind synthesis
│   ├── ui.ts                   # AR visor HUD, modals, armory, daily leaderboard & summary
│   ├── photomode.ts            # AR Polaroid photo composer & PNG exporter
│   ├── achievements.ts         # 9 badges, snowball skins & visor frame unlocks
│   ├── avatar.ts               # Snow avatar hats, costumes & Frost Spirit renderer
│   ├── daily.ts                # Seeded daily challenges, mutators & ghost rivals
│   ├── levels.ts               # 60 campaign stages across 6 themed winter zones
│   ├── rivals.ts               # Dynamic AR squad rival simulation & toast feed
│   ├── targets.ts              # Target specs & combo multiplier curves
│   ├── proceduralTextures.ts   # Procedural texture utilities
│   └── types.ts                # Shared TypeScript interfaces
├── package.json
├── tsconfig.json
├── .nojekyll
└── LICENSES.txt
```

---

## 🛠️ Local Development

```bash
# Install dependencies
npm install

# Type-check with TypeScript
npm run typecheck

# Rebuild minified dist/bundle.js
npm run build
```

Serve the project root with any static HTTP server (e.g. `npx serve .` or `python -m http.server 8080`). Outside YouTube Playables, the SDK acts as a no-op and saves automatically use `localStorage` (with an in-memory fallback for sandboxed iframes).

### Strict YouTube Playables CSP Verification

Override the `Content-Security-Policy` header on `index.html` in Chrome DevTools to verify zero violations:

```text
default-src 'none'; script-src 'report-sample' 'self' 'unsafe-eval' 'unsafe-inline' blob: https://www.youtube.com/game_api/v0 https://www.youtube.com/game_api/v0/ https://www.youtube.com/game_api/v1 https://www.youtube.com/game_api/v1/; object-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' data: https://fonts.googleapis.com https://fonts.gstatic.com; connect-src 'self' blob: data:; sandbox allow-pointer-lock allow-same-origin allow-scripts; base-uri 'self'; manifest-src 'self'; worker-src 'self' blob:
```

---

## 📜 Licenses & Credits

See [LICENSES.txt](LICENSES.txt) and [assets/fonts/OFL.txt](assets/fonts/OFL.txt) for asset, font, and library licenses.

<div align="center">
  <br />
  <sub>Crafted with ❄️ Three.js, TypeScript &amp; YouTube Playables SDK v1</sub>
</div>
