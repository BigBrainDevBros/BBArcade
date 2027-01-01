#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const FACEOFF_DIR = path.resolve(ROOT, '..', 'FaceOff');
const BLADESHADOW_DIR = path.resolve(ROOT, '..', 'BladeShadow');

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  ok  ${name}`);
}

console.log('Developer Mode Unlock-All verification');

await test('platform: site-kit/bb-dev.js exposes isUnlockAllActive and unlock_all_active state', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'site-kit/bb-dev.js'), 'utf8');
  assert.match(src, /function isUnlockAllActive\(\)/, 'isUnlockAllActive helper missing');
  assert.match(src, /unlock_all_active:\s*isAuthorized\(\)/, 'unlock_all_active missing from getState()');
  assert.match(src, /isUnlockAllActive,/, 'isUnlockAllActive not exported on BB.dev');
  const uiSrc = fs.readFileSync(path.join(ROOT, 'site-kit/hub/bb-dev-ui.js'), 'utf8');
  assert.match(uiSrc, /Developer Unlock-All/, 'Developer Portal tests tab missing Unlock-All check');
});

await test('zhapiville: rules unlock all equipment, wardrobe, pets, mastery while preserving save progress', async () => {
  const rulesMod = await import(pathToFileURL(path.join(ROOT, 'games/zhapiville/src/rules/index.js')).href);
  const contentMod = await import(pathToFileURL(path.join(ROOT, 'games/zhapiville/src/data/content.js')).href);

  const st = rulesMod.newState({ name: 'Tester' });
  st.trial = null;
  st.coins = 432;
  st.xp = 120;
  st.inv.iron_axe = 3;

  // Normal mode: locked
  globalThis.BB = { dev: { isUnlockAllActive: () => false, isAuthorized: () => false } };
  assert.equal(rulesMod.devUnlockAll(), false);
  assert.equal(rulesMod.masters(st, 'cook'), false);
  const firstGear = Object.keys(contentMod.GEAR)[0];
  assert.equal(rulesMod.hasGear(st, firstGear), false);
  const normalWardrobe = rulesMod.wardrobeOf(st);
  assert.ok(normalWardrobe.shirt.length < contentMod.LOOK.shirt, 'normal shirt wardrobe should not be fully unlocked');

  // Developer Mode: everything unlocked on top of existing save
  globalThis.BB = { dev: { isUnlockAllActive: () => true, isAuthorized: () => true } };
  assert.equal(rulesMod.devUnlockAll(), true);
  assert.equal(rulesMod.masters(st, 'cook'), true);
  assert.equal(rulesMod.hasGear(st, firstGear), true);

  const devWardrobe = rulesMod.wardrobeOf(st);
  for (const k of ['shirt', 'pants', 'hat', 'acc']) {
    assert.equal(devWardrobe[k].length, contentMod.LOOK[k], `wardrobe ${k} should unlock all ${contentMod.LOOK[k]} variants`);
  }

  const hydrated = rulesMod.hydrateDevUnlocks(structuredClone(st));
  assert.equal(hydrated.coins, 432, 'coins must be preserved');
  assert.equal(hydrated.xp, 120, 'xp must be preserved');
  assert.equal(hydrated.inv.iron_axe, 3, 'existing higher item quantity must be preserved');

  for (const k of Object.keys(contentMod.GEAR)) assert.ok((hydrated.inv[k] || 0) >= 1, `missing gear ${k}`);
  for (const k of Object.keys(contentMod.WEAPONS)) assert.ok((hydrated.inv[k] || 0) >= 1, `missing weapon ${k}`);
  for (const k of Object.keys(contentMod.SHOES)) assert.ok((hydrated.inv[k] || 0) >= 1, `missing shoe ${k}`);
  for (const k of Object.keys(contentMod.CLOTHES)) assert.ok((hydrated.inv[k] || 0) >= 1, `missing cloth ${k}`);
  for (const k of Object.keys(contentMod.FURNITURE)) assert.ok((hydrated.inv[k] || 0) >= 1, `missing furniture ${k}`);

  const totalPetVariants = Object.values(contentMod.PETS).reduce((sum, p) => sum + (Number.isInteger(p && p.c) && p.c > 0 ? p.c : 1), 0);
  assert.ok(hydrated.pet.own.length >= totalPetVariants, 'all pet species and color variants should be unlocked');

  // Original state untouched & local.js hooks hydration
  assert.equal(st.inv[firstGear] || 0, 0, 'real state object must not be mutated');
  const localSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/net/local.js'), 'utf8');
  assert.match(localSrc, /hydrateDevUnlocks/, 'local.js must hydrate dev unlocks');
  delete globalThis.BB;
});

await test('changming: all 10 Ascensions unlocked in screens.js and hall.js without mutating profile.asc', async () => {
  const screensSrc = fs.readFileSync(path.join(ROOT, 'games/changming/screens.js'), 'utf8');
  const hallSrc = fs.readFileSync(path.join(ROOT, 'games/changming/hall.js'), 'utf8');
  assert.match(screensSrc, /const devUnlockAll =/, 'screens.js missing devUnlockAll helper');
  assert.match(screensSrc, /devUnlockAll\(\)\s*\?\s*10\s*:/, 'screens.js must unlock all 10 ascensions in Developer Mode');
  assert.match(hallSrc, /isUnlockAllActive/, 'hall.js must unlock all 10 ascensions in Hall of Records');
});

await test('faceoff: account.js unlocks all paints and knives when BB.dev.isUnlockAllActive() is active', async () => {
  if (!fs.existsSync(FACEOFF_DIR)) return;
  const accSrc = fs.readFileSync(path.join(FACEOFF_DIR, 'src/meta/account.js'), 'utf8');
  const skinsSrc = fs.readFileSync(path.join(FACEOFF_DIR, 'src/meta/skins.js'), 'utf8');
  const knifeSrc = fs.readFileSync(path.join(FACEOFF_DIR, 'src/meta/knife.js'), 'utf8');
  assert.match(accSrc, /bbDevUnlockAll/, 'FaceOff account.js missing bbDevUnlockAll');
  assert.match(accSrc, /BB\.dev\.onChange/, 'FaceOff account.js must subscribe to BB.dev.onChange');
  assert.match(skinsSrc, /M\.dev\.on\(\)/, 'FaceOff skins.js must respect M.dev.on()');
  assert.match(knifeSrc, /M\.dev\.on\(\)/, 'FaceOff knife.js must respect M.dev.on()');
});

await test('bladeshadow: skins, stages, legendary scrolls, bastion companions, and armory unlocked in Developer Mode', async () => {
  if (!fs.existsSync(BLADESHADOW_DIR)) return;
  const profSrc = fs.readFileSync(path.join(BLADESHADOW_DIR, 'src/game/05-ui/19-progress-02-profile.js'), 'utf8');
  const stageSrc = fs.readFileSync(path.join(BLADESHADOW_DIR, 'src/game/04-modes/07-story-stages.js'), 'utf8');
  const scrollSrc = fs.readFileSync(path.join(BLADESHADOW_DIR, 'src/game/04-modes/22-scrolls.js'), 'utf8');
  const bastionSrc = fs.readFileSync(path.join(BLADESHADOW_DIR, 'src/game/04-modes/22-modes-12-bastion/01-profile-gear.js'), 'utf8');
  const armorySrc = fs.readFileSync(path.join(BLADESHADOW_DIR, 'src/armory/01-skins-and-state.js'), 'utf8');

  assert.match(profSrc, /function bbDevUnlockAll\(\)/, 'BladeShadow profile missing bbDevUnlockAll');
  assert.match(profSrc, /function skinOwned\(k\)\s*\{[^}]*bbDevUnlockAll\(\)/, 'skinOwned must unlock in Developer Mode');
  assert.match(stageSrc, /bbDevUnlockAll\(\)/, 'stageOpen must unlock in Developer Mode');
  assert.match(scrollSrc, /bbDevUnlockAll\(\)/, 'scLegendUnlocked must unlock in Developer Mode');
  assert.match(bastionSrc, /bbDevUnlockAll\(\)/, 'bastionProfile must unlock companions in Developer Mode');
  assert.match(armorySrc, /const devUnlockOn =/, 'armory missing devUnlockOn helper');
  assert.match(armorySrc, /s\.petOwned\s*=\s*Object\.fromEntries/, 'armory unlock must grant immortal pets');
  assert.match(armorySrc, /s\.skillUnlocks\[id\]\s*=\s*\{\s*q:/, 'armory unlock must grant all skill variants');
  assert.match(armorySrc, /if \(devUnlockOn\(\)\) \{[\s\S]*?MODE = 'local';/, 'armory connect must stay in local sandbox mode when Developer Mode is active');
});

console.log(`\nPASS (${passed} checks)`);
