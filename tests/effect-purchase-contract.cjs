/* Isolated memory stub. No IAP bridge, external requests, or real player storage. */
const assert = require('node:assert/strict');
const { OfflineStorage } = require('../src/services/OfflineStorage.ts');
const { HIT_EFFECT_CATALOG } = require('../src/config/gameConfig.ts');
const before = { gems: 600, highScores: { st01_funky_overdrive: 9087 }, clearedStages: [1, 2],
  equippedHitEffect: 'gold_fireworks', unlockedHitEffects: ['neon_ring', 'gold_fireworks'] };
let saved = JSON.stringify(before);
let fault = true;
Object.defineProperty(globalThis,'localStorage',{value:{
  getItem: () => saved,
  setItem: (_, value) => { if (fault) throw new Error('quota'); saved = value; }
}});
const shop = new OfflineStorage();
assert.equal(shop.buyOrEquipNoteSkin('crystal_glass',250).ok,false);
assert.equal(shop.getSave().equippedNoteSkin,'classic_neon');
assert.equal(shop.getSave().gems,600);
const buy = (id, account = shop) => account.buyOrEquipHitEffect(id, HIT_EFFECT_CATALOG.find(e=>e.id===id).priceGems);
assert.equal(buy('stellar_wings').ok, false, 'storage failure cannot complete an equip or purchase');
assert.equal(shop.getSave().gems, before.gems);
assert.deepEqual(shop.getSave().unlockedHitEffects, before.unlockedHitEffects);
assert.equal(shop.getSave().equippedHitEffect, before.equippedHitEffect);
assert.equal(shop.buyOrEquipBeamShape('lightning_bolt',300).ok, false, 'failed save must not equip a beam');
assert.equal(shop.getSave().gems, before.gems);
assert.equal(shop.getSave().equippedBeamShape, 'classic_beam');
fault = false;
assert(buy('stellar_wings').ok);
assert.equal(shop.getSave().gems, 80);
assert.equal(buy('holo_shockwave').ok,false);
const reloaded = new OfflineStorage();
assert.equal(reloaded.getSave().equippedHitEffect, 'stellar_wings');
for (const id of ['neon_ring','gold_fireworks','stellar_wings','stellar_wings']) assert(buy(id, reloaded).ok);
assert.deepEqual(reloaded.getSave().highScores,before.highScores);
assert.deepEqual(reloaded.getSave().clearedStages,before.clearedStages);
assert.equal(reloaded.getSave().gems,80);
assert.equal(reloaded.buyOrEquipBeamShape('lightning_bolt',300).ok,false);
assert.equal(reloaded.getSave().gems,80);
assert.equal(reloaded.getSave().unlockedHitEffects.length,3);
reloaded.activateVipPass(0);
assert.equal(reloaded.getSave().equippedHitEffect, 'holo_shockwave');
reloaded.activateConcertPack(0);
assert.equal(reloaded.getSave().equippedHitEffect, 'gold_fireworks');
assert.equal(reloaded.getSave().gems,80);
saved = JSON.stringify(before);
const beamAccount = new OfflineStorage();
assert(beamAccount.buyOrEquipBeamShape('lightning_bolt',300).ok);
assert.equal(beamAccount.getSave().gems, 300);
const beamReload = new OfflineStorage();
assert.equal(beamReload.getSave().equippedBeamShape, 'lightning_bolt');
assert(beamReload.buyOrEquipBeamShape('classic_beam',0).ok);
assert(beamReload.buyOrEquipBeamShape('lightning_bolt',300).ok);
assert.equal(new OfflineStorage().getSave().gems, 300);
assert.deepEqual(beamReload.getSave().highScores, before.highScores);
assert.deepEqual(beamReload.getSave().clearedStages, before.clearedStages);
console.log('FX storage failure, gems, re-equip, existing VIP and Concert unlocks and reload passed');

const earned=new OfflineStorage();
const wallet=earned.getSave().gems;
assert(earned.restoreServerCosmetics(['eq_pulse','stellar_wings','taiko_drum','holo_rainbow']));
assert(earned.restoreServerCosmetics(['eq_pulse','stellar_wings','taiko_drum','holo_rainbow']));
const inventory=new OfflineStorage().getSave();
assert.equal(inventory.gems,wallet);
for(const [key,item] of [['unlockedRailEqs','eq_pulse'],['unlockedHitEffects','stellar_wings'],
  ['unlockedHitSounds','taiko_drum'],['unlockedNoteSkins','holo_rainbow']]){
  assert.equal(inventory[key].filter(v=>v===item).length,1);
}
console.log('League cosmetics restored once without charging gems');

saved=JSON.stringify(before);
const notes=new OfflineStorage();
assert.equal(notes.buyOrEquipNoteSkin('star_jewel',1).ok,false);
assert(notes.buyOrEquipNoteSkin('star_jewel',450).ok);
assert(notes.buyOrEquipNoteSkin('classic_neon',0).ok);
assert(notes.buyOrEquipNoteSkin('star_jewel',450).ok);
assert.equal(notes.getSave().gems,150);
assert.equal(new OfflineStorage().getSave().equippedNoteSkin,'star_jewel');
console.log('Note skins use the catalog price and persist once, with no debit on a failed save.');

const wings=['stellar_wings','phoenix_wings','prism_wings','eclipse_wings'];
saved=JSON.stringify({ ...before,gems:4000 });
const wardrobe=new OfflineStorage();
let coins=4000;
for(const id of wings){
  const price=HIT_EFFECT_CATALOG.find(x=>x.id===id)?.priceGems;
  assert(price>0,'missing wing price '+id);
  assert(!wardrobe.buyOrEquipHitEffect(id,0).ok,'price cannot be forged');
  assert(buy(id,wardrobe).ok);
  coins-=price;
  assert.equal(wardrobe.getSave().gems,coins);
  assert.equal(wardrobe.getSave().equippedHitEffect,id);
}
const again=new OfflineStorage();
for(const id of wings){
  assert(buy(id,again).ok);
  assert.equal(again.getSave().unlockedHitEffects.filter(k=>k===id).length,1);
}
assert.equal(again.getSave().gems,coins);
saved=JSON.stringify(before);
const restoredWings=new OfflineStorage();
assert(restoredWings.restoreServerCosmetics([...wings,...wings]));
assert(wings.every(id=>restoredWings.getSave().unlockedHitEffects.includes(id)));
assert.equal(restoredWings.getSave().gems,before.gems);
console.log('4 wings: catalogue price, unique purchase, free switching, restoration');

// A success message must mean the new balance and the selection survived a reload.
for (const [method, id, price, key] of [
  ['buyOrEquipHitSound', 'mech_blue', 200, 'equippedHitSound'],
  ['buyOrEquipTitle', 'neon_rookie', 180, 'equippedTitle'],
]) {
  saved = JSON.stringify(before);
  fault = true;
  const store = new OfflineStorage();
  const initial = store.getSave()[key];
  assert.equal(store[method](id, price).ok, false, method + ' cannot claim success on a failed save');
  assert.equal(store.getSave().gems, before.gems);
  assert.equal(store.getSave()[key], initial);
  fault = false;
  assert.equal(store[method](id, 0).ok, false);
  assert(store[method](id, price).ok);
  assert(store[method](id, price).ok);
  const loaded = new OfflineStorage().getSave();
  assert.equal(loaded[key], id);
  assert.equal(loaded.gems, before.gems - price);
}
saved = JSON.stringify({ ...before, seasonXp:1000, seasonPassPremium:true });
const passStore = new OfflineStorage();
fault = true;
assert.equal(passStore.claimSeasonTier(5, true).ok, false);
assert.equal(passStore.getSave().gems, before.gems);
assert(!passStore.getSave().claimedPremTiers.includes(5));
fault = false;
assert(passStore.claimSeasonTier(5, true).ok);
assert(!passStore.claimSeasonTier(5, true).ok);
assert.equal(new OfflineStorage().getSave().gems, before.gems + 250);
assert.equal(new OfflineStorage().getSave().equippedNoteSkin, 'holo_rainbow');
console.log('Sound, title and premium claim failure, retry, reload and single charge passed.');
saved = JSON.stringify(before);
const accentStore = new OfflineStorage();
fault = true;
assert(!accentStore.unlockOrEquipSkin('neon_cat',180));
assert.equal(accentStore.getSave().gems,600);
fault = false;
assert(!accentStore.unlockOrEquipSkin('neon_cat',0));
assert(accentStore.unlockOrEquipSkin('neon_cat',180));
assert.equal(new OfflineStorage().getSave().gems,420);
assert(!accentStore.buyOrEquipBeamShape('lightning_bolt',0).ok);
assert(accentStore.buyOrEquipBeamShape('lightning_bolt',300).ok);
assert.equal(new OfflineStorage().getSave().gems,120);
console.log('Stage accent and beam price checks passed.');
saved = JSON.stringify(before);
const pack = new OfflineStorage();
fault = true;
assert.equal(pack.creditGemPack(200), null);
assert.equal(pack.getSave().gems,600);
assert(!pack.getSave().firstGemPurchaseDone);
fault = false;
assert.deepEqual(pack.creditGemPack(200), {isFirst:true,awarded:400});
assert.deepEqual(new OfflineStorage().creditGemPack(200), {isFirst:false,awarded:200});
assert.equal(new OfflineStorage().getSave().gems,1200);
console.log('First gem bonus and balance commit together in local storage.');
