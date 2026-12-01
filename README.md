# oneshot
A collection of games and other applications, build with a single prompt


## Takeover prompt

I have attached an original Commodore 64 game file, as well as an annotated version which explains how it works.
Can you please create an HTML, CSS, and JavaScript version that works in a browser. It also needs to replace the ascii text-based interface with a graphical layout - for example the building squares need to have images that reflect the building they represent. Also I would like the the streets to be graphical and actually look like roads and intersections etc. What would be awesome if the building takeover animations actually showed an attack sequence with soldiers and amoured units attacking and defending. Any appropriate sounds and video would be great.
The scenario setup screens need to have a nice graphical theme that reflects the concept of the game.
When the game is finished, we need an victory/defeat animation and closeout screen.

## Judge Dredd prompt

I have attached a synopsis of the Peach Trees building in Judge Dredd.
Please create a 3D shooter game that works in the browser (your choice in how to build it), which the user plays the part of Cassandra Anderson (as described in the file), who has to clear out the building of the Ma Ma gang. We don't need to go through all 200 levels, but some kind of story line would  be good. The enemies can start off basic in the first levels, and become much harder with various bosses along the way. Guns, armour, and ammo upgrades along the way are provided, along with health kits.

The theme should be gritty and cinematic, with appropriate sounds and music.

### Follow-on prompt 1

Is it possible to improve the quality of the graphics (especially the enemy characters) so it's less blocky? Also, add a pyschic ability to Cassandra so she can detect enemies nearby.

### Follow-on prompt 2

Is it possible to include the highres 3d models you mentioned? And make all the textures higher quality

### Follow-on prompt 3

The enemy character graphics are a bit basic, can you make them photorealistic please

## Super Monkey Ball

Are you familiar with Super Monkey Ball and in particular the Monkey Target party game?
I need a detailed synopsis of the gameplay and mechanics.

### response

Yes, Monkey Target is the gliding party game from the original *Super Monkey Ball* (GameCube, 2001), remade as Monkey Target 2 in the sequel and again in *Banana Mania*. I checked the item and hazard details against fan wikis; the flight feel and target point values below are from memory, so treat exact numbers as approximate.

## Core loop

Each turn is one flight in four phases:

1. **Ramp.** Your monkey, sealed in its ball, rolls down a long ski-jump ramp. You only steer left and right; speed builds on its own, and the ramp curves upward at the end to launch you over open ocean.
2. **Open.** Pressing A in mid-air splits the ball into two halves that act as wings. The timing matters: opening at the top of the launch arc converts the most speed into glide.
3. **Glide.** You steer toward targets floating in the sea, collecting bananas hanging in the air on the way.
4. **Drop.** Pressing A again closes the ball, which ends the glide. You fall ballistically with your remaining momentum, land, bounce and roll.

You score for wherever the ball comes to rest, not where it first touches down. Ending up in the water scores zero for that flight.

## Flight model

- **Pitch trades speed for height.** Pushing forward dives and gains speed; pulling back climbs and bleeds speed.
- **Stalling.** If you pull back too long, you run out of airspeed and drop.
- **Banking.** Left and right turn you, and turning costs some height.
- **Wind.** Each round has a wind direction and strength shown on the HUD, which pushes you during both the glide and the final drop.
- **HUD.** It shows altitude, speed and wind, which you read to judge the approach.
- **No re-opening.** Once you close the ball you are committed, so the skill is arriving low and slow before you close.

## Targets and scoring

- Targets are islands painted with scoring zones, each zone a different colour and value.
- Large, easy zones are worth little (tens of points); small or awkward zones are worth a lot (hundreds, with the smallest spots at the top of the scale).
- Layouts vary by round: classic bullseyes, rings with holes, narrow strips, clusters of tiny pads, and distant islands that need a near-perfect glide.
- The central tension is the landing roll: high-value zones are small, and a fast approach bounces or rolls you off them.
- A game runs a set number of rounds (flights), and the highest total wins.

## Bananas and items

- Bananas float in lines and arcs along the flight path. In the original they give small points (10 for a single, 20 for a bunch), but mainly they earn items.
- Items affect the landing or the score:
  - **Brake Ball:** the ball barely rolls after landing.
  - **Magnet Ball:** the ball sticks where it touches down.
  - **Weight Ball:** a heavier ball that resists wind and bouncing (from memory, not confirmed by the wikis).
  - **Double / Triple Score:** multiplies that flight's landing score.
  - **No wind:** removes wind for the round (confirmed for *Banana Mania*).
- In *Banana Mania*, the item you get depends on the banana count: one removes wind, two gives Brake, three Double Score, four Magnet, five Triple Score, and going past five cycles the meter back down. So you sometimes skip bananas on purpose.

## Wheel of Danger

A roulette spins before the flight and you stop it with A. It adds a modifier for that round:

- **Bombs** floating in the air; touching one zeroes your flight.
- **Mines or spike balls** on the targets, which punish landing on them.
- **Clouds** that hide the targets.
- Later versions add positive slots such as more bananas or a 10% landing-score boost.

## Version differences

| Version | Turn structure | Notable changes |
|---|---|---|
| Monkey Target (SMB1) | Players take turns, one flight each | Wheel of Danger, banana-earned items |
| Monkey Target 2 (SMB2) | Up to four players fly at once | Easier targets, pickups in the sky worth 10 points, multi-ball formation modes |
| Banana Mania | Combines layouts from both | Banana-count item meter, ten-slot wheel |

## Why it works

- A single flight takes about 30 seconds and has one irreversible decision: when to close the ball.
- The energy management is readable: height and speed are visibly traded against each other.
- Risk scales with greed: the bananas pull you off the ideal line, and the best zones are the easiest to roll off.

If this is groundwork for building something, I can make an original glide-and-land target game using these kinds of mechanics, but not a recreation of Monkey Target itself (its monkeys, target layouts, look or name).

Sources:
- [Monkey Target — Bananapedia](https://bananapedia.wiki.gg/wiki/Monkey_Target)
- [Monkey Target 2 — Bananapedia](https://bananapedia.wiki.gg/wiki/Monkey_Target_2)
- [Monkey Target (Banana Mania) — Bananapedia](https://bananapedia.wiki.gg/wiki/Monkey_Target_(Banana_Mania))
- [Monkey Target guide — ludo.guide](https://www.ludo.guide/guide/banana-2/monkey-target)
- [Super Monkey Ball — Giant Bomb](https://www.giantbomb.com/super-monkey-ball/3030-7247/)

## I said

build an original glide-and-land target game with these mechanics. The gameplay needs to be super-smooth, but with high-quality graphics.
