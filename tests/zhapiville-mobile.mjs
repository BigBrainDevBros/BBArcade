import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

// 1. Verify default pet following when owning >= 2 pets
const petSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/rules/pet.js'), 'utf8');
assert.match(petSrc, /if \(out\.own\.length >= 2 && out\.out < 0\) out\.out = 0;/, 'default pet must follow when owning multiple pets');

// 2. Verify bike summon anywhere outdoors
const bikeSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/world/bike.js'), 'utf8');
assert.match(bikeSrc, /function summon\(\)/, 'bike.summon() must exist');
assert.match(bikeSrc, /summon: safe\(summon\)/, 'bike.summon must be exported');

const topbarSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/ui/topbar.js'), 'utf8');
assert.match(topbarSrc, /KeyV/, 'KeyV shortcut for bike summon must exist');
assert.match(topbarSrc, /f-bike/, 'bike summon button must exist in topbar');

// 3. Verify mobile plant tapping & smart tool switching
const worldSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/world/index.js'), 'utf8');
assert.match(worldSrc, /cellAt\(wx, wy \+ 8\)/, 'mobile upward plant tap offset must exist');
assert.match(worldSrc, /v\.tilled && v\.crop && !v\.wet/, 'direct tap on dry crop must auto-water');
assert.match(worldSrc, /createDevAuto/, 'ZhapiVille devauto must be wired');

// 4. Verify 500x XP multiplier hook
const coreSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/rules/core.js'), 'utf8');
assert.match(coreSrc, /xpMultiplier\(\)/, 'addXp must query BB.dev.xpMultiplier()');
assert.match(coreSrc, /Math\.min\(500, devMult\)/, 'XP multiplier must support up to 500x');

console.log('zhapiville-mobile.mjs: ALL CHECKS PASSED');
