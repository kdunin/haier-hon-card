# AGENTS.md

## Repository snapshot
Home Assistant Lovelace custom cards for Haier hOn appliances: washing machine/dryer, dishwasher, climate (AC/fridge/wine cellar), oven, hob, air purifier and hood. A single ES-module bundle (`dist/haier-hon-card.js`) registers seven `custom:hon-*-card` types. Users install it through HACS (`hacs.json`) or by copying the bundle into `<config>/www/`. When a GitHub release is published, a workflow attaches the built bundle to it. The cards only read entity IDs from the YAML config, so they don't depend on the `haier_hon` integration at runtime.

## Stack
- TypeScript 5 (`strict`, `noUnusedLocals`, `noUnusedParameters`, `experimentalDecorators`, `useDefineForClassFields: false`)
- Lit 3 (`lit` ^3.1.4, locked 3.3.3) with `@customElement` / `@property` / `@state` decorators
- `custom-card-helpers` 1.9.0 for the `HomeAssistant`, `LovelaceCard` and `LovelaceCardConfig` types
- Vite 5 in library mode: ES format, target es2021, minified, dynamic imports inlined
- ESLint 8 with `@typescript-eslint` 7 (legacy `.eslintrc.cjs`)
- npm (`package-lock.json`); CI uses Node 20

## Layout
```
src/
  index.ts                         bundle entry: side-effect imports of every card module
  haier-hon-washing-machine-card.ts  washing-machine card (sits at the root, not in cards/)
  base/
    cycle-card-base.ts             status/program/phase/remaining time + selects/toggles (washer, dishwasher)
    climate-card-base.ts           1-3 climate zones with target-temp stepper (climate, oven)
    sensor-card-base.ts            tiles + mode select + toggles (air purifier, hood, hob)
  cards/                           thin @customElement subclasses of a base
  util/card-ui.ts                  renderHeader (badge, pill, chevron), renderProgress, renderTiles, renderChips, cardStyles
  util/controls.ts                 toggleEntity, selectOption, fireMoreInfo, select-field/switch-row renderers, controlStyles
  util/dialog.ts                   renderDialog, renderSection, renderStepper, renderNumberSteppers, renderActions, renderNote, dialogStyles
  util/format.ts                   formatMinutes()
  const.ts                         STATUS_META (machine status -> label/pill tone), UNAVAILABLE_STATES
  types.ts                         one config interface per card
  global.d.ts                      window.customCards typing
.github/workflows/                 ci.yml (typecheck, lint, build), release.yml (attach dist/haier-hon-card.js)
```

## Commands
```bash
npm ci                # install
npm run dev           # vite build --watch (rebuilds dist/haier-hon-card.js)
npm run build         # vite build -> dist/haier-hon-card.js
npm run typecheck     # tsc --noEmit
npm run lint          # eslint src --ext .ts
```
There is no test suite. CI runs `npm ci`, `typecheck`, `lint` and `build`, so run all three checks before you finish.

## Conventions
- **Adding a card:** if the appliance fits an existing shape, add `src/cards/<name>-card.ts` that extends the matching base. `dishwasher-card.ts` is the smallest example. Every card module must:
  - decorate the class with `@customElement("hon-<name>-card")`
  - implement `static getStubConfig()` and `_defaultName()`, and return the base's exported styles (`cycleCardStyles` / `climateCardStyles` / sensor styles) from `static get styles()`
  - add the tag to `HTMLElementTagNameMap` with `declare global`
  - push an entry to `window.customCards` (`window.customCards = window.customCards ?? []`)
  - be imported from `src/index.ts`, or it won't be in the bundle
- Add the card's config interface to `src/types.ts` and document its YAML in the README's Usage section.
- **Re-rendering is gated by `shouldUpdate`:** a card only re-renders when one of its tracked entity states changes. Any new entity-ID config field must be tracked, or the card goes stale:
  - cycle base: return the config keys from `_extraTrackedKeys()`
  - climate and sensor bases: return the IDs from `_extraTrackedIds()`
- Put appliance-specific UI in the `_renderExtraRows()` extension point rather than copying base render code. Build card content from `util/card-ui.ts` (header, progress, tiles, chips) so every card matches the design; set a card's badge with `_defaultIcon()` / `_defaultAccent()` (`ACCENTS`).
- `setConfig` throws an `Error` for missing required fields: `status_entity` (cycle), `zones` (climate), `tiles` (sensor), and `zones` or `tiles` (hob).
- Make service calls and open dialogs through `util/controls.ts`:
  - `toggleEntity` calls `<domain>.toggle`
  - `selectOption` calls `select.select_option`
  - `fireMoreInfo` dispatches `hass-more-info`; it is a no-op when no entity ID is set, so wire it to clickable headers, rows and tiles unconditionally
- Use HA theme CSS variables with fallbacks (`var(--warning-color, #ff9800)`) and HA elements (`ha-card`, `ha-icon`) instead of hard-coded colours or custom widgets.
- Name unused parameters with a leading `_`; ESLint only ignores args matching `^_`, and tsc fails on unused locals/params.
- `dist/` is build output and git-ignored; don't commit it. The release workflow builds it.
- `package.json` is at version 0.4.0, but the `package-lock.json` root still says 0.1.0. If you bump the version, update both.
- Commits in history use a plain, capitalised, imperative summary ("Add oven and hob cards, ...") with an explanatory body, not Conventional Commits. All work so far has been committed directly to `main`.
