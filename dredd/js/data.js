// Game data: difficulty grades, Lawgiver ammunition, the Ma-Ma clan roster and the floors of Peach Trees.
'use strict';

const DIFFS = {
  rookie: { name: 'ROOKIE', desc: 'Marginal pass. Hostiles are sloppy, supplies are generous.', eHp: 0.75, eDmg: 0.5, eAcc: 0.7, loot: 1.4, react: 1.35 },
  street: { name: 'STREET JUDGE', desc: 'The standard assessment. Peach Trees as intended.', eHp: 1, eDmg: 1, eAcc: 1, loot: 1, react: 1 },
  senior: { name: 'SENIOR JUDGE', desc: 'Tougher gangers, sharper aim, thinner supplies.', eHp: 1.25, eDmg: 1.45, eAcc: 1.2, loot: 0.8, react: 0.8 },
  law: { name: 'I AM THE LAW', desc: 'Dredd-grade. Every mistake is a body bag.', eHp: 1.5, eDmg: 2, eAcc: 1.4, loot: 0.65, react: 0.6 }
};

// Lawgiver MK II ammunition modes
const MODES = [
  { id: 'std', name: 'RAPID FIRE', short: 'RAPID', dmg: 15, rate: 0.105, spread: 0.014, color: 0xffd27a, snd: 'shot_std', max: 240, give: 48, desc: 'Full-auto standard execution rounds.' },
  { id: 'stun', name: 'STUN', short: 'STUN', dmg: 5, rate: 0.45, spread: 0.004, color: 0x7ad0ff, snd: 'shot_stun', max: 20, give: 6, stun: 4.5, desc: 'Non-lethal payload. Drops a target where they stand for a few seconds.' },
  { id: 'ap', name: 'ARMOR PIERCING', short: 'A-P', dmg: 60, rate: 0.42, spread: 0.002, color: 0xffffff, snd: 'shot_ap', max: 40, give: 10, pierce: true, desc: 'Punches through body armour, cover and anyone standing behind it.' },
  { id: 'inc', name: 'INCENDIARY', short: 'INCEN', dmg: 22, rate: 0.4, spread: 0.006, color: 0xff7a2a, snd: 'shot_inc', max: 30, give: 8, burn: 5, desc: 'Ignites the target. Fire ignores armour and keeps burning.' },
  { id: 'hex', name: 'HIGH EXPLOSIVE', short: 'HI-EX', dmg: 130, rate: 0.9, spread: 0, color: 0xff4030, snd: 'shot_hex', max: 12, give: 4, proj: 'hex', radius: 5.5, desc: 'Mini-grenade. Clears a room. Mind the blast radius.' },
  { id: 'hot', name: 'HOT SHOT', short: 'HOT', dmg: 110, rate: 0.75, spread: 0, color: 0xff3df0, snd: 'shot_hot', max: 12, give: 4, proj: 'hot', desc: 'Heat-seeker. Locks to the nearest thermal signature and bends to follow it.' }
];
const START_AMMO = { ap: 16, inc: 12, hex: 6, hot: 6 };

// look: skin, top, legs, hair / helmet, pad colours
const ETYPES = {
  thug: { name: 'Ganger', hp: 30, speed: 2.7, dmg: 6, burst: 1, gap: 0.2, rate: 1.2, aim: 0.5, acc: 0.5, range: 17, pref: 9, snd: 'eshot', look: { skin: 0xb98a6a, top: 0x5a3b2c, legs: 0x23252b, hair: 0x1a1a1a, gun: 0.3 } },
  gunner: { name: 'Clan Gunner', hp: 45, speed: 2.9, dmg: 5, burst: 3, gap: 0.11, rate: 1.5, aim: 0.45, acc: 0.56, range: 21, pref: 11, snd: 'eshot', look: { skin: 0x9c7355, top: 0x3d4a35, legs: 0x1c1d20, hair: 0x8a1420, gun: 0.55 } },
  shotgun: { name: 'Clan Breacher', hp: 65, speed: 3.6, dmg: 5, pellets: 5, burst: 1, gap: 0.3, rate: 1.4, aim: 0.5, acc: 0.6, range: 8.5, pref: 4, snd: 'eshotgun', look: { skin: 0xc49a7a, top: 0x6b1a1f, legs: 0x2a2320, hair: 0x2a2a2a, gun: 0.6 } },
  heavy: { name: 'Clan Enforcer', hp: 160, armor: true, speed: 2.0, dmg: 8, burst: 4, gap: 0.12, rate: 1.7, aim: 0.55, acc: 0.62, range: 23, pref: 10, snd: 'eshot', look: { skin: 0x8a6a50, top: 0x2b2f36, legs: 0x1a1c20, helmet: 0x30343c, padL: 0x555a63, padR: 0x555a63, gun: 0.7, scale: 1.14 } },
  elite: { name: "Ma-Ma's Guard", hp: 95, speed: 3.5, dmg: 9, burst: 3, gap: 0.1, rate: 1.2, aim: 0.38, acc: 0.74, range: 25, pref: 12, snd: 'eshot', look: { skin: 0xa8846a, top: 0x15161a, legs: 0x15161a, hair: 0x101010, padL: 0x7a1030, padR: 0x7a1030, gun: 0.6 } },
  judge: { name: 'Corrupt Judge', hp: 260, armor: true, speed: 3.0, dmg: 11, burst: 3, gap: 0.12, rate: 1.3, aim: 0.4, acc: 0.76, range: 26, pref: 11, grenade: true, snd: 'eshot', look: { skin: 0xb08c70, top: 0x101216, legs: 0x101216, helmet: 0x0c0d10, visor: 0xa01018, padL: 0xb8962e, padR: 0x2f6b34, gun: 0.4, scale: 1.06 } },
  turret: { name: 'Rotary Cannon', hp: 220, armor: true, speed: 0, static: true, dmg: 4, burst: 16, gap: 0.06, rate: 2.4, aim: 0.85, acc: 0.5, range: 30, pref: 0, snd: 'minigun', spin: true, turret: true },
  // ---- bosses ----
  bigjoe: { name: 'BIG JOE', boss: true, hp: 700, speed: 3.3, dmg: 6, pellets: 6, burst: 2, gap: 0.45, rate: 1.3, aim: 0.5, acc: 0.62, range: 11, pref: 5, snd: 'eshotgun', look: { skin: 0x7a5a44, top: 0x4a2a12, legs: 0x1d1d1d, hair: 0x0a0a0a, padL: 0x3a3a3a, gun: 0.7, scale: 1.45 } },
  lex: { name: 'JUDGE LEX', boss: true, hp: 560, armor: true, speed: 3.2, dmg: 12, burst: 4, gap: 0.11, rate: 1.2, aim: 0.38, acc: 0.78, range: 28, pref: 11, grenade: true, snd: 'eshot', look: { skin: 0x9a7a60, top: 0x101216, legs: 0x101216, helmet: 0x0c0d10, visor: 0xc01020, padL: 0xb8962e, padR: 0x2f6b34, gun: 0.4, scale: 1.15 } },
  kaplan: { name: 'JUDGE KAPLAN', boss: true, hp: 460, armor: true, speed: 3.6, dmg: 14, burst: 2, gap: 0.2, rate: 1.0, aim: 0.34, acc: 0.82, range: 30, pref: 14, snd: 'eshot', look: { skin: 0xc8a288, top: 0x101216, legs: 0x101216, helmet: 0x0c0d10, visor: 0xc01020, padL: 0xb8962e, padR: 0x2f6b34, gun: 0.4, scale: 1.08 } },
  caleb: { name: 'CALEB', boss: true, hp: 1000, speed: 4.0, dmg: 10, burst: 5, gap: 0.09, rate: 1.1, aim: 0.36, acc: 0.76, range: 26, pref: 9, grenade: true, snd: 'eshot', look: { skin: 0x6a4a36, top: 0x1c1c22, legs: 0x23201c, hair: 0x050505, padL: 0x8a1420, padR: 0x8a1420, gun: 0.75, scale: 1.28 } },
  mama: { name: 'MA-MA', boss: true, hp: 1500, speed: 2.8, dmg: 5, burst: 22, gap: 0.055, rate: 1.9, aim: 0.8, acc: 0.52, range: 32, pref: 12, snd: 'minigun', spin: true, look: { skin: 0xc9a48c, top: 0x3a0d18, legs: 0x141014, hair: 0x2a0a10, padL: 0xb8962e, gun: 0.95, scale: 1.18 } }
};

const THOUGHTS = [
  "…she's just a rookie. No helmet. Easy…",
  "…Ma-Ma said a million credits for the Judges…",
  "…don't want to die in this block…",
  "…one more hit of Slo-Mo and I'm fine, I'm fine…",
  "…they skinned those three. That could be me…",
  "…is she… is she in my head?…",
  "…blast doors are down. Nobody's coming for them…",
  "…Caleb'll throw me off the balcony if I run…",
  "…never shot a Judge before…",
  "…I can hear her. Get out. GET OUT…"
];

const LEVELS = [
  {
    floor: 1, title: 'LOCKDOWN', sub: 'Ground Floor · Atrium Concourse', size: 29, rooms: 7, rmin: 3, rmax: 5, arena: 6,
    theme: { wall: 0x8f959c, light: 0xffc890, alt: 0x86b8ff, fog: 0x05070a, fogD: 0.034 },
    enemies: { thug: 10, gunner: 1 }, loot: { health: 3, armor: 2, ammo: 6, slomo: 1, upg: [] },
    dredd: true, music: { root: 38, bpm: 92, pat: 0 },
    brief: "Triple homicide in the atrium of Peach Trees — three bodies skinned and thrown from the upper tiers. Your assessor is Judge Dredd. One day in the field. Pass, or wash out.\n\nYou have barely stepped onto the concourse when every window, balcony and exit slams shut behind two-metre blast shields. Comms are dead. Somebody upstairs has declared war on the Law.",
    intro: [
      ['PA', 'Peach Trees. This is Ma-Ma. Somewhere in this block are two Judges. I want them dead.'],
      ['PA', "Until I get what I want, the block is locked down. Everybody else: clear the corridors and stay out of our way."],
      ['DREDD', "Blast shields. Comms are jammed. Looks like we're on our own, rookie."],
      ['ANDERSON', "I can feel them, sir. Dozens. They're all thinking the same thing."],
      ['DREDD', 'Then stop thinking about it. Sweep the concourse. Elevator is on the far side.']
    ],
    clear: [['DREDD', 'Concourse is clear. Elevator. Move.'], ['ANDERSON', 'She runs it all from the top floor. Two hundred levels up.']]
  },
  {
    floor: 39, title: 'THE SLUMS', sub: 'Level 39 · Residential, classified slum', size: 29, rooms: 8, rmin: 3, rmax: 5, arena: 6,
    theme: { wall: 0x9a8468, light: 0xffa24a, alt: 0xff6a3a, fog: 0x0a0705, fogD: 0.036 },
    enemies: { thug: 9, gunner: 5, shotgun: 2 }, loot: { health: 4, armor: 2, ammo: 8, slomo: 1, upg: ['u_ammo'] },
    dredd: true, npc: { type: 'kay', where: 'arena' }, need: 'kay', music: { root: 36, bpm: 98, pat: 1 },
    brief: "Level 39. Half the residential floors in this block are officially slums; this is one of the better ones.\n\nA Clan lieutenant called Kay ran the triple homicide from a Slo-Mo den on this floor. He is still here — and he knows exactly how Ma-Ma's operation is put together. Find him. You will not need to ask him twice.",
    intro: [
      ['DREDD', "Perp named Kay. He's on this floor. I want him breathing."],
      ['ANDERSON', "I'll know him when I feel him. His mind is… loud."],
      ['DREDD', 'Breachers on this level carry shotguns. Keep your distance.']
    ],
    npcLines: [
      ['ANDERSON', '(reading) …a room. Steel tables. Vats. The drug is made here — in the block. Upper floors.'],
      ['KAY', "Get out of my head, you mutie freak—"],
      ['ANDERSON', "Ma-Ma. Madeline Madrigal. Top floor. And a man called Caleb who does her killing. I have it all, sir."],
      ['DREDD', "Faster than an interrogation cube. We go up."]
    ],
    clear: [['DREDD', 'Floor is quiet. Get what you need out of Kay and we move.']],
    unlockAfter: null
  },
  {
    floor: 76, title: 'THE COURTYARD', sub: 'Level 76 · Open concrete plaza', size: 31, rooms: 6, rmin: 4, rmax: 6, arena: 8,
    theme: { wall: 0x7d8a96, light: 0xa8c8ff, alt: 0xffffff, fog: 0x06080c, fogD: 0.03 },
    enemies: { thug: 6, gunner: 7, shotgun: 4, turret: 2 }, boss: ['bigjoe'], loot: { health: 5, armor: 3, ammo: 10, slomo: 1, upg: ['u_dmg'] },
    dredd: true, unlock: ['ap'], music: { root: 41, bpm: 104, pat: 0 },
    brief: "Level 76 — the mid-tower plaza where the block's kids used to skate. Ma-Ma has hauled three belt-fed rotary cannons across the atrium and she does not care who is standing behind you.\n\nThe cannons are plated. So is the man guarding the elevator: Big Joe, six and a half feet of Clan muscle with a shotgun. Dredd has keyed Armor Piercing onto your Lawgiver.",
    intro: [
      ['PA', "Level seventy-six. They're on seventy-six. Light it up."],
      ['DREDD', 'Rotary cannons. Stay out of the firing lane until they spin down, then put A-P through the housing.'],
      ['ANDERSON', 'There are still families in these apartments.'],
      ['DREDD', "She knows."]
    ],
    bossIntro: [['BIG JOE', "Ma-Ma says I get a million creds for your head, little Judge."], ['ANDERSON', 'Negotiation is over. Sentence is death.']],
    clear: [['DREDD', "Joe's down. Good shooting."], ['ANDERSON', "Was that… approval, sir?"], ['DREDD', 'It was an observation.']]
  },
  {
    floor: 100, title: 'TRIAGE', sub: 'Level 100 · Medical station', size: 31, rooms: 8, rmin: 3, rmax: 6, arena: 6,
    theme: { wall: 0x93a39b, light: 0xc8ffe0, alt: 0x7affc0, fog: 0x050908, fogD: 0.034 },
    enemies: { thug: 4, gunner: 9, shotgun: 5, heavy: 3 }, loot: { health: 5, armor: 3, ammo: 11, slomo: 1, upg: ['u_armor'] },
    dredd: true, unlock: ['inc'], npc: { type: 'medic', where: 'start' }, music: { root: 38, bpm: 106, pat: 3 },
    brief: "Level 100. The block's only medical station — one paramedic, forty beds, seventy-five thousand patients.\n\nThe medic will not take sides, but he will patch a Judge who asks. The Clan has sent armoured Enforcers down from the upper tiers. Standard rounds will only annoy them: Incendiary is now unlocked. Fire does not care about armour.",
    intro: [
      ['MEDIC', "I don't want any trouble. I just keep people alive. …You're bleeding, Judge."],
      ['DREDD', 'Enforcers. Body armour. Burn them or pierce them.'],
      ['ANDERSON', "They're scared of her. More than they're scared of us."],
      ['DREDD', 'Then we have work to do.']
    ],
    npcLines: [['MEDIC', "Hold still. That's the best I can do — there's fresh plating in it for you too. Now please. Go."]],
    clear: [['DREDD', "Medical is secure. Fifty floors to her labs."]]
  },
  {
    floor: 127, title: 'BAD JUDGES', sub: 'Level 127 · Market tier', size: 31, rooms: 8, rmin: 3, rmax: 6, arena: 8,
    theme: { wall: 0x8c7c7c, light: 0xff5a4a, alt: 0xffb070, fog: 0x0a0505, fogD: 0.036 },
    enemies: { gunner: 7, shotgun: 5, heavy: 4, judge: 2 }, boss: ['lex', 'kaplan'], loot: { health: 6, armor: 4, ammo: 12, slomo: 2, upg: ['u_dmg', 'u_ammo'] },
    dredd: false, music: { root: 35, bpm: 110, pat: 1 },
    brief: "The blast shields opened for exactly ninety seconds. Four Judges walked in. Backup.\n\nExcept you can hear them, and they are not thinking about backup. They are thinking about a million credits each. Lex. Kaplan. Chan. Alvarez. Bought and paid for.\n\nDredd took a round through the side drawing them off. He's holding the stairwell. This floor is yours alone.",
    intro: [
      ['DREDD', "(radio) I'm hit. It's not bad. Four Judges on your level, rookie — they're not ours."],
      ['ANDERSON', "I know. I can hear what she paid them."],
      ['DREDD', "(radio) They wear the same armour you do. A-P, incendiary. Don't hesitate."],
      ['ANDERSON', "I won't, sir."]
    ],
    bossIntro: [['LEX', "Anderson, isn't it? The psychic. Go on, then — what am I thinking?"], ['ANDERSON', "That you can take me. You're wrong."], ['KAPLAN', "Should've worn the helmet, rookie."]],
    clear: [['ANDERSON', "Four Judges down, sir. I took their plating and their spare magazines."], ['DREDD', "(radio) Understood. I'll meet you at the top. Keep climbing."]],
    reward: 'u_armor'
  },
  {
    floor: 160, title: 'THE SLO-MO LABS', sub: 'Level 160 · Manufacturing', size: 33, rooms: 9, rmin: 3, rmax: 6, arena: 8,
    theme: { wall: 0x7a8f86, light: 0x7dffb0, alt: 0xc86bff, fog: 0x040907, fogD: 0.034 }, barrels: 3,
    enemies: { gunner: 7, shotgun: 5, heavy: 5, elite: 7 }, boss: ['caleb'], loot: { health: 6, armor: 4, ammo: 13, slomo: 3, upg: ['u_dmg'] },
    dredd: false, unlock: ['hex'], music: { root: 40, bpm: 112, pat: 2 },
    brief: "Level 160. This is what the whole block is for: steel vats, precursor drums and racks of inhalers. Every dose of Slo-Mo in Mega-City One is cooked on this floor.\n\nThe precursor drums are extremely volatile. So is Caleb — Ma-Ma's chief enforcer, the man who actually threw those three bodies. High Explosive rounds are now unlocked. Use them on something that deserves it.",
    intro: [
      ['ANDERSON', "The air tastes like the drug. Everything's… glittering."],
      ['DREDD', "(radio) Don't breathe deep. Those red drums are precursor — one round and they go up."],
      ['PA', "Caleb. She's on your floor. Bring me her badge."]
    ],
    bossIntro: [['CALEB', "Ma-Ma wants your badge. I want to see how long a psychic takes to fall two hundred floors."], ['ANDERSON', "You're afraid of her. Every second. I can feel it."], ['CALEB', "…Kill her."]],
    clear: [['ANDERSON', "Caleb is judged. The labs are finished."], ['PA', "…Caleb? …CALEB!"]]
  },
  {
    floor: 185, title: 'CONTROL', sub: 'Level 185 · Block systems & security', size: 33, rooms: 9, rmin: 3, rmax: 6, arena: 7,
    theme: { wall: 0x77859b, light: 0x6aa8ff, alt: 0x9be8ff, fog: 0x04060b, fogD: 0.034 },
    enemies: { shotgun: 5, heavy: 6, elite: 11, turret: 4 }, loot: { health: 7, armor: 4, ammo: 14, slomo: 2, upg: ['u_ammo', 'u_armor'] },
    dredd: false, unlock: ['hot'], npc: { type: 'techie', where: 'arena' }, need: 'techie', music: { root: 37, bpm: 114, pat: 3 },
    brief: "Level 185. The blast shields, the jammers, the cannons, every camera in the block — all of it runs through one room and one frightened man.\n\nMa-Ma took the Clan Techie's eyes and gave him machines instead. He does what she says because he has seen what happens otherwise. Reach him. He does not need a bullet. He needs a reason.\n\nHot Shot heat-seekers are now unlocked.",
    intro: [
      ['ANDERSON', "There's a mind up here that isn't like the others. Terrified. He's watching me on every screen."],
      ['DREDD', "(radio) The Techie. He controls the cannons. Get to him."],
      ['PA', "Every gun I have is on one-eight-five. You should have stayed in the Academy, little girl."]
    ],
    npcLines: [
      ['TECHIE', "Please — she'll kill me. You don't know what she does to people."],
      ['ANDERSON', "I do know. I've seen it. In your head. Every single time."],
      ['TECHIE', "…The penthouse code is 4-9-4-3-6. I'm killing the cannons. Just — let me walk away."],
      ['ANDERSON', "Go. Don't let me see you again."]
    ],
    clear: [['ANDERSON', 'Control is ours, sir. Penthouse elevator is open.'], ['DREDD', "(radio) On my way up. Don't start without me."]]
  },
  {
    floor: 200, title: 'MA-MA', sub: 'Level 200 · The Penthouse', size: 33, rooms: 7, rmin: 4, rmax: 6, arena: 9,
    theme: { wall: 0x8a7482, light: 0xff5ab8, alt: 0xffc060, fog: 0x08040a, fogD: 0.03 }, barrels: 1,
    enemies: { heavy: 6, elite: 11, turret: 2, shotgun: 3 }, boss: ['mama'], loot: { health: 8, armor: 5, ammo: 16, slomo: 3, upg: ['u_dmg'] },
    dredd: true, music: { root: 34, bpm: 118, pat: 2 },
    brief: "Level 200. Gold leaf over bare concrete, a command centre built into a crack den.\n\nMadeline Madrigal — Ma-Ma — clawed her way up from the pits of Sector 13, wiped out the Peyote Kings, the Red Dragons and The Judged floor by floor, and has ruled two hundred storeys ever since.\n\nShe has the last rotary cannon and nothing left to lose. Dredd is at your shoulder again.\n\nJudgement time.",
    intro: [
      ['DREDD', "You look ready."],
      ['ANDERSON', "I am ready, sir."],
      ['PA', "You think you've won something? This is MY block. You're just two more bodies for the atrium."],
      ['DREDD', "Ma-Ma. In case you've forgotten — this block is under new management."]
    ],
    bossIntro: [['MA-MA', "A rookie. They sent a rookie into my house."], ['ANDERSON', "Madeline Madrigal. Mass murder, narcotics manufacture, attempted murder of a Judge. How do you plead?"], ['MA-MA', "Come and find out."]],
    clear: [['ANDERSON', "Citizens of Peach Trees. This is Judge Anderson. Ma-Ma is not the law."], ['DREDD', "…I am the law. But that'll do."]]
  }
];
