import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

const petSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/rules/pet.js'), 'utf8');
assert.match(petSrc, /if \(out\.own\.length >= 2 && out\.out < 0 && !out\.stay\) out\.out = 0;/, 'default pet must follow when owning multiple pets');

const bikeSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/world/bike.js'), 'utf8');
assert.match(bikeSrc, /function summon\(\)/, 'bike.summon() must exist');
assert.match(bikeSrc, /summon: safe\(summon\)/, 'bike.summon must be exported');

const topbarSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/ui/topbar.js'), 'utf8');
assert.match(topbarSrc, /KeyV/, 'KeyV shortcut for bike summon must exist');
assert.match(topbarSrc, /f-bike/, 'bike summon button must exist in topbar');

const worldSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/world/index.js'), 'utf8');
assert.match(worldSrc, /cellAt\(wx, wy \+ 8\)/, 'mobile upward plant tap offset must exist');
assert.match(worldSrc, /s\.inv/, 'seed lookup must use s.inv');
assert.match(worldSrc, /devMove\(\)/, 'movement speed must use devMove()');
assert.match(worldSrc, /devReach\(\)/, 'interaction reach must use devReach()');
assert.match(worldSrc, /createDevAuto/, 'ZhapiVille devauto must be wired');

const coreSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/rules/core.js'), 'utf8');
assert.match(coreSrc, /devBagMult\(\)/, 'give/extraMut/coinsMut must scale backpack capacity');
assert.match(coreSrc, /Math\.min\(500, devMult\)/, 'XP multiplier must support up to 500x');

const farmSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/rules/farm.js'), 'utf8');
assert.match(farmSrc, /devSpeed\(\)/, 'crop growth must scale with devSpeed()');

const wildSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/rules/wild.js'), 'utf8');
assert.match(wildSrc, /devSpd/, 'fishing bite and minGameMs must scale with devSpd');

const chopSrc = fs.readFileSync(path.join(ROOT, 'games/zhapiville/src/world/chop.js'), 'utf8');
assert.match(chopSrc, /devSpd > 1/, 'instant resource gathering when dev speed active');

console.log('zhapiville-mobile.mjs: ALL CHECKS PASSED');
