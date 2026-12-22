# Drill language

## Quick Drill and coach starts

Use [Quick Drill](quick-drill.json) for an adjustable Random, Home Base, Focus or Sequence station. Set `training.defaults` to choose a starting pattern and goal. The tool generates its own settings. In [Quick Drill scenarios](../../spec/training-tools.md#quick-drill) include the blue tap when required. Countdown scenarios begin on Go. For your own state machine see [choice settings](../../spec/format-4.md#choice-settings-and-readiness) and [Build a Route](build-a-route.json). Mark only a genuine unscored blue handoff as `"ready":true` so the coach can start it. A home touch that earns a point must still be tapped.

## Run a station

[Out or Slant](route-break.json) shows a timed source with an optional ready tap. [Double Move](double-move.json) uses a bounded set of plays and repeats it for open practice. Set `match.station` on repeatable single-score drills. Use its `ready` and optional `wait` fields to match first and later starts. Test the finite demo, pause before the first blue tap and cross the set boundary in simulation. [Block & Peel](block-and-peel.json) adds a blue gate only on the five-pod layout. A front light guides movement and never needs a tap. See the [field index](authoring.md#field-index).

## Create a Format 4 drill with AI

Open **Create with AI** in the library or **Remix with AI** on an existing drill. Describe the players, space, available pods and a single play. Copy the prompt or attach the same request using **Download prompt (.md)** in the browser. Paste the complete JSON reply and preview. A rejected draft offers **Copy feedback for AI**. Check all reported paths against the [field index](authoring.md#field-index). Recheck every court and example, including setting limits. Preview again after repair to run checks that depended on those fixes. Simulate a success, a miss and a reset before saving. **Edit drill → Advanced · Drill JSON** lets you inspect a saved copy.

A valid draft also gets **Drill review**. It compares signals with tap rules, ready taps with scoring, reset instructions with available time, and selected scoring and handoff rules across layouts. It replays scripted examples to inspect the lights just before a tap. **Copy review for AI** carries the draft, guide and specific suggestions into a new chat. Preserve intentional exceptions such as a steady, hardware-timed light. Recheck any changes in the simulator. The [catalog review](../../tasks/drill-quality-review.md) explains the pacing estimates.

Use steady lights for instructions and pulse only the inputs available now. See [Wall Ball Streak](wall-ball-streak.json). For a shared miss before reset use a short `miss` cue (300 ms) or the longer `timeout` (800 ms). For a lane with one hit target, send its miss to a timer-only pause of at least 300 ms to flash only that target when tap feedback is enabled. See [First Step Showdown](first-step-showdown.json). A transition straight to another target skips the flash. Separate the feedback interval from the time a player has to return home.

Use the [copyable guide](authoring.md) for exact syntax and [production reference](../../spec/format-4.md) for the execution model. A portable drill has `version: 4`. A rule such as `"when":"=pod == draw.target"` is a bounded expression. An instruction such as “Tap blue to start” is text. The app runs embedded scenarios on each court at import. Supported drills can use physical pods. Timing-only scoreboards remain simulator tests.

[Tap Green, Avoid Red](green-chase.json) runs independent lanes. [Beat the Handoff](rescue-relay.json) shares a timer across two cues. [Steal the Streak](steal-the-streak.json) remembers several taps with a simultaneous update. Choose the pattern that preserves the intended movement and scoring.

The [lighting example](authoring.md#default-light-feedback) shows how [Dive Before Dark](dive-before-dark.json) separates a direction signal, a scoring target, a timeout animation and an unscored ready tap. Verify the effect in live simulation as well as the outcome in the example steps. Keep automatic feedback out of a continuous effort when it would delay the next target.

## Game Tools and named presets

Use the dedicated tools for pickup scoring, quiz hosting and fastest-response competitions. Save a named setup from the app. The drill JSON remains unchanged. Presets cannot grant hardware access, change a running clock or add host commands.

For custom rules, [Call It First](coach-buzzer.json) is a playable two-player Format 4 example. Store the first pod, leave the locked state's tap handlers empty and route the award to the claimant's row. The example tests a late tap, an award and an Undo. For one-pod-per-lane counters, `training.defaults.guardMs` sets 300–3000 ms between taps. The clock keeps running.

## Training Tools

Start from [Finish Line](finish-line.json) to time a common start. For a team time, set `"training":{"type":"race","defaults":{"allTogether":true}}`. The last person sets the team time. Keep the per-person lanes. For individual starts see [Start to Finish](start-to-finish.json). For a shared station see [Time Trial](time-trial.json). Choose [Color Call](color-call.json) when the group only needs signals.

The [preset reference](authoring.md#training-settings) replaces explicit rules, scoreboard and settings. Use one layout per roster size or supported group pod count. Scenario choices can name enabled colors or exact wait durations. [The Chase](the-chase.json) shows the coach’s next race command. In [Keep Up](keep-up.json) allow a 300 ms reset for miss feedback between green windows.

See [Best of Five](best-of-five.json) for an odd `bestOf` series and [Last One Standing](last-one-standing.json) for lives. Both require at least two players. [Beat Your Best](beat-your-best.json) measures personal progress over a session. [Every Minute](every-minute.json) starts a new set every `seconds`, even if a player missed the previous set. Use Work and Rest for fixed work periods without a finish tap.

## Coaching and demonstration conventions

The base URL opens the library. Use **Pod diagnostics** for classic examples. Teach a play with its starting point, decisions, goal and recovery. Skip boilerplate precautions and explanations of routine hit flashes, dark inputs and finish lights. Keep cues like the blue reset or a yellow return when they change the next action.

Prefer a useful length and one difficulty option with playable defaults. Coaches set these before starting and on replay. [First Step Showdown](first-step-showdown.json) separates the set delay from the target deadline, [Moving Target](switch-chase.json) has a switch slider and [Bank or Bust](bank-or-bust.json) uses adjustable rotations. See the [control rules](../../spec/format-3.md#coach-settings).

The coach advances one step at a time. In a demonstration show the target first. Pair the arrival position with the tap on the same step. The display holds the previous result until movement finishes. Use a separate step for a mid-run target switch. Captions describe what just happened.

### Travel, reset and scoring

[Double Cut](double-cut.json) offers fixed reps and timed matches through [match.repSet](../../spec/format-4.md#pace-and-visible-outcomes). Hold the target until tapped. A slower trip takes longer. With a dedicated home, dim white means restart the unfinished trip, while green and blue remain course touches. Show both in the demo. [Split Step Start](split-step-start.json) has no dedicated home, so a missed contact simply leaves the target available. Keep recovery outside the rep clock.

Give the library card one action with a reason. Use `instructions` for a short explanation of one exchange and how to win. Save exceptions and detail for the coach guide. A result report can lead straight to a timed recovery, as in [Read the Changeup](read-the-changeup.json). Offer a boolean wait for self-paced play. Keep home taps that teach positioning and waits for a partner or a real ball.

For timing controls, opt each relevant integer setting into Pace with `"pace":[5500,2000]` for a 3000 ms default. Relaxed comes first. Standard uses the default. Intense comes last. Give movement and recovery separate bounds. Keep clocks, pitch flight, tactical locks and intentional rhythm independent. The coach can always override an individual setting in Advanced timing.

Use `presentation.lives` to name a public count. For a bankable pot, show points, name a numeric extra in `spotlight`, and list the decision states in `bankStates`. See [Bank or Bust](bank-or-bust.json). The display computes a possible total only for the current decision. The drill still owns every award. Credit the outgoing seat, hold it through a 1750 ms bonus cue and only then advance or finish. Use `presentation.liveOnly` for temporary secondary extras like the current attacker. For whole trips, mark the first actionable cue with `rep: "start"`, a completed return with `rep: "finish"` and a miss with `rep: "cancel"`. The board shows each active split and retains completed times automatically.

### Match length

Reference an integer setting in `match.durationSeconds` for a coach-adjustable clock. The coach can type any valid number of seconds. A quick slider offers the minimum, multiples of 15 and the smaller of the maximum and 120 seconds, when at least two choices fit. Starter clocks support exact entry through 300 seconds.

## Adaptable games

In the coach library, **Edit drill** opens a working copy. **Edit details** changes prose and **Advanced · Drill JSON** exposes the entire document. Preview before playing. **Save changes** retains earlier personal versions. Use **Save as new** to branch. Earlier fixed definitions still work.

Use the optional [practice contract](../../spec/format-3.md#adaptive-practice). For example, [First Step Showdown](first-step-showdown.json) keeps two lanes by default. Its one-lane variant keeps the same home and wing rules and supplies a new diagram, directions and replay. Three players can take turns on that row, or opt into heats on two rows. The [AI example](authoring.md#working-example) does the same with two pods per lane. Keep only sizes that preserve the purpose of the drill. Names, assignments, heat order and results stay out of portable JSON.

## Shared games for six pods

One court can support two rivals or an entire group. Decide how a tap earns credit and show that rule in the first exchange. A device only identifies its location. Use [the authoring guide](authoring.md#shared-matches-with-advanced-actions) for syntax and [Format 4](../../spec/format-4.md) for timing and limits.

| Playable example | Mechanic to borrow |
| --- | --- |
| [Steal the Streak](steal-the-streak.json) | One uninterrupted pair changes the public ×2 label and the points awarded. |
| [Defend the Castle](defend-the-castle.json) | Five independent gate locks and a clock for each half. |
| [Build a Route](build-a-route.json) | Append player choices to a private pod list. Reveal it on replay. |
| [Hit the Jackpot](hit-the-jackpot.json) | Vary pulse speed with the value of each light, then change who can collect it. |
| [Fire Department](fire-department.json) | Use the expiring pod to select only free neighbors in a ring. |
| [The Floor Is Lava](the-floor-is-lava.json) | Start all six timers at Go. Refill one and shorten its opposite. |
| [Beat the Clock Together](beat-the-clock-together.json) | Earn time with a shrinking bonus and a hard finish. |
| [Musical Lights](musical-lights.json) | Bind group size to setup and replay a disputed round without eliminating anyone. |

## Indoor agility examples

The [coach catalog](../starter-library.js) lists JSON files independently of the classic test buttons. Use a stable ID for a built-in drill. Open it with `?coach&drill=four-corners`, for example. All six have a 12 × 10 ft solo layout.

- [Short Shuttle](short-shuttle.json) times complete trips for one player or two side by side on a 26 × 10 ft floor. A missed trip requires a reset. [T Shuttle](t-shuttle.json) waits for the correct location until the match ends.
- [Home Base Dash](four-corners.json) shuffles a set of two to five destinations so a missed trip can retry the same one. The last return pays a bonus.
- [Moving Target](switch-chase.json) and [Tap the Odd Color](odd-one-out.json) reuse the same fan. One switches a cue. The other draws three locations and two colors.
- [Repeat the Route](repeat-the-route.json) remembers two clues. The blue handoff starts a countdown in group play. Blue during play means watch.

## Softball examples

[Read the Changeup](read-the-changeup.json) draws once at release with weights 3 and 2. At release, set the interval from `=setting.fast` and add `=setting.delay` only on a changeup. Each of the five timed steps uses this same interval. With `unit: "ms"` and `intervals: 5`, the coach slides the full flight time while rules use one step. The delay's `addedTo: "fast"` shows the resulting total. See [coach settings](../../spec/format-3.md#coach-settings). Test both speeds just before and at arrival. Do not score taps during the flight. Cycle through the pitches after recovery. Wait for a player judgment only with Score reps on.

[Wall Ball Streak](wall-ball-streak.json) shows one side directly or both for middle. The calls rotate automatically unless the player opts into reporting. [Pitcher's Corners](pitchers-corners.json) lets a coach request the sign and optionally grade the pitch without moving the catcher. In [Outfield Relay](outfield-relay.json) the cutoff reads the cue and calls Home or Hold before the coach rolls. Include recovery and retrieval in the reset. Tag required gear only.

## Flag football examples

[Out or Slant](route-break.json) reveals the route after a timed stem. Use a sideline hold as a coaching variation. [QB Pocket Escape](pocket-escape.json) shows two neutral exits so the player has to read the rusher. Keep a moving player's marker within 2 ft of the target on the tap step.

Outdoor games default to practice. Enable Score reps for either of these approaches. [Rollout Pass](rollout-pass.json) gives the QB a separate reporting step. [Option Route](option-route.json) lets a coach show the cue and grade a pass. [Flag Pull Alley](flag-pull-alley.json) also allows an unscored replay. Include all participants and the ball on the map. Only count an actual catch or pull when someone reports it.

## Indoor soccer examples

[Follow Green](diamond-dribble-no-taps.json) offers 2–12 active pods. Its single shared state draws from `"=all"` with `noRepeat: true`, so two pods alternate and larger sets never repeat a target immediately. Up to 11 variants can supplement a base layout. Use fractional feet for even spacing around a circle. The Pods selector offers Auto and manual sizes that fit the connected kit. Simulation offers every supported size. An independent `moveMs` slider appears with the pod count on both screens when practice is enabled. Pace-managed timings stay in setup. The countdown follows the adjustable interval. No input handler is needed. A counter of cues shown gives players a reference without inferring success. In turn-taking drills with a practice metric and no input handlers, that counter is unranked.

[Diamond Dribble](diamond-dribble.json) uses three lane states to give every third consecutive hit a bonus. [V-Pull and Return](v-pull-and-return.json) awards the point on the return and uses a yellow reset after a missed deadline. [Shoulder Check](shoulder-check.json) draws a hidden side, then shows the matching color behind the player. [Press and Cut](press-and-cut.json) uses a weighted feint and [Save the Rebound](save-the-rebound.json) adds a possible second save.

Use `designedFor:["Soccer"]` and `equipment:["Soccer ball"]` when a ball is needed. In the demonstration, include the player's position on every tap, even at the starting spot. Move the ball independently and leave enough space between the markers for a phone screen. A diagram can teach a technique that the pods cannot measure.

## Practice pace

Time a trip between the farthest pods and include the return to stance. Let the coach extend that window without changing the round length. [Diamond Dribble](diamond-dribble.json) gives the coach time per corner. In [The Floor Is Lava](the-floor-is-lava.json), Island life changes how far apart the first saves fall, how long yellow lasts and when purple appears. Try the busiest stretch with one person, then check that letting every light expire still loses even on the shortest, slowest round.

## Coach guide

Use “tap” when either hand or foot works. Teach a light foot tap for upright agility and soccer, using the free foot when controlling a ball. Let a player mime a save or make an actual catch without touching a floor pod. When technique determines the score, ask for a judgment after the play only in scored mode. Keep cues consistent across layouts.

Keep the core rules in `instructions`. The optional [guide](authoring.md#coach-guide) adds a searchable summary, players, objective, setup, briefing, example, coaching and variation. For example, Tap Green, Avoid Red explains how a streak changes the time limit. A spoken briefing can leave the numbers to the coach. The app shows only the sections you supply. These notes travel with your drill when you copy it, save it or ask for a remix. Keep personal details out. Use a state’s `instruction` for a short public message during play.

### Teaching a new game

Assume the reader knows the sport and has never used a pod. In `guide.overview`, introduce the people and lights, then walk through one complete play and the ending. Add `equipment`, `scoring` and written `adaptation` advice. Keep `instructions` self-contained for the manual simulator. Setup, play and scoring appear on the drill page. **Coach guide** opens the complete reference in a single panel.

Use [setup markers and tags](../../spec/format-3.md#illustrated-setup-and-discovery) to describe who starts where, the direction each person faces, the paths through the space and who waits. Markers belong to `layout`. Artwork on a library card is separate. Use `tags.designedFor` for intended sports, `alsoFor` for meaningful transfers or `general: true` for general games. An unclassified saved drill remains available with no sport filter.

### Walkthroughs and regression examples

[Ground Ball Decisions](late-call.json) demonstrates an incoming ball, a switch and a frozen decision. [Tap Green, Avoid Red](green-chase.json) demonstrates one and two independent rows. Each built-in layout opens on its first demonstration frame, so show a useful game cue before the first action. Keep extra checks without captions for other paths. In [scenarios](../../spec/format-3.md#engine-scenarios), supply actions and expected outcomes. Each caption describes one snapshot from the normal game engine. The app advances a virtual clock and compares results before accepting a draft. It never sends example inputs to connected pods. A movement annotation illustrates a person or piece of equipment and cannot prove a physical action happened.

If the app reports a failed scenario, check the step index (starting at zero), delay, random choices, settings and expected result. Use **Copy feedback for AI** to repair the example while preserving the intended rules. Recheck the cover, stance, distances and captions yourself. The engine can verify the light and score, but it cannot judge the accuracy of prose or the safety of a space.

## Library covers

Built-in starters and saved Format 4 drills use the same [illustration fields](../../spec/format-3.md#library-illustrations). The optional top-level `illustration` object sets a background, court markings, ink, lit pods, player starts and movement arrows. **Preview draft** shows the cover above the simulator. Remove `illustration` for an automatic cover based on the layout. Choose `grid` or `plain` unless the field matches `tags.designedFor`. An `alsoFor` sport alone never enables markings. The artwork stays with copied and saved JSON. The setup diagram and live lights follow the actual rules.

## Arena and sound

Format 4 drills get Arena automatically in the coach app. Use optional [presentation fields](../../spec/format-3.md#live-presentation) for a featured score, set progress, streaks, accent, a pot or a match state sound. The [pitch drill](read-the-changeup.json) cues release once and leaves the rest of the flight silent. Put required instructions in public text and lights. Players can mute either sound category or both.

### Shared courts

Use the [concurrent match guide](../../spec/format-3.md#concurrent-shared-games) for shared courts, possession time, per-pod expiry and team goals. [Steal the Streak](steal-the-streak.json) handles two taps without a court-wide feedback pause. [Color Takeover](three-flags.json) scores each of four or six pods independently. [Clear the Lights](high-water.json) keeps earlier deadlines active when a new target lights.

### Sharing a court

Decide who gets credit before assigning pods. In a match, a lane groups locations. Players can share the whole lane. For a cooperative game, give both partners one row as in [Clear the Lights](high-water.json). For a race with separate reaction timers use independent lanes. The pod cannot tell you who tapped.

[Color Takeover](three-flags.json) uses one court, two score rows and one zone per pod. `initialOwners` names a row for every zone. A tap with `{"claim":"=event.zone","owner":"=event.otherOwner","lockMs":2000}` flips ownership. Each captured pod immediately stays dim in its new color until it can change hands again. At unlock it snaps to full brightness. Explain what happens on a mistaken tap. A fixed row ID also works as owner. Use `=event.lane` only when the location determines the score row. See [rules and limits](../../spec/format-3.md#concurrent-shared-games).

Use `"effect":"dim"` on a shared target that must wait, such as the blue cooling period in [Fire Department](fire-department.json). Guard the tap separately and test one early attempt and one after the wait. Direct zone lights handle protection automatically. Keep actionable deadlines fading, bonus pulses playable and signals like a throw direction easy to see.

## Classic test formats

The following examples are for the Classic test page at `?classic`. Use Format 4 for the coach library.

## Read Team Chase

Open [Team Chase](team-chase.json). Its two lanes own A–C and D–F. Each starts in the state named `chase`. The complete behavior of that state is:

```json
{
  "light": "randomOther",
  "on": { "targetTap": { "record": "hit", "points": 1, "go": "chase" } },
  "after": { "ms": 2000, "record": "miss", "go": "chase" }
}
```

Tapping the lit pod gives that team one point and starts its next cue. A timeout records a miss and also starts its next cue. The other team's cue and deadline continue independently. Both lanes stop at the document’s 30-second deadline.

Try changing `points` to 3, `durationMs` to 10000 and `name` to "Ten-second chase". Run it and tap one lit pod. Its team's score becomes three. No registration or build step is needed to play a pasted definition.

## The four v1 lane definitions

| Definition | How it uses the language |
| --- | --- |
| [Random](random.json) | One player and five attempts. A delayed cue can end in a hit, a false start or a timeout. A timer starts the next attempt. |
| [Best Reaction](best-reaction.json) | Two players share a pod and alternate after each recorded attempt. The coach advances the ready state. Lowest valid reaction time wins. |
| [Team Chase](team-chase.json) | Two lanes run concurrently, with independent random cues, points and a shared match clock. |
| [Read, Shuffle, Reset](softball.json) | Two players share four floor pods. A wrong pod ends the turn. After a set, a rest timer leads to a coach handoff. The existing softball editor supplies the name, set size and timings for the executable document. It keeps positions and coaching notes in the saved layout. |

## Vocabulary

| Field | Meaning |
| --- | --- |
| `version`, `name`, `instructions` | Use version 1 and a display name. Instructions are optional. |
| `lanes` | Each lane has nonempty `players` and `pods` lists and an optional six-digit hex `color`. Player labels and pod IDs are unique across lanes. Listed players rotate after a recorded outcome. Each lane receives its own pod taps. |
| `start`, `states` | Every lane starts in the named state. State names begin with a letter and may include letters, digits, hyphens and underscores. Authors choose the names. |
| `light`, `prompt` | A state can light a named pod, a `random` pod, or a `randomOther` pod different from the lane’s previous target. The last option needs at least two pods per lane. Omitting the light makes the lane dark. An optional prompt appears while the state is active. |
| `on` | Map events to transitions. `targetTap` and `otherTap` distinguish lit and unlit targets within a lit lane. `tap` catches any remaining tap in that lane, including in a dark state. `ready` is a coach action delivered to every lane listening for it. Unhandled events do nothing. |
| `after` | A timed transition with `ms` as a duration or a uniform random range such as `[650, 1900]`. Times are in milliseconds. Leaving the state cancels its pending timer. |
| `go`, `record`, `points` | Each transition enters a named state or ends its lane with `"$end"`. It may record one outcome (`hit`, `miss`, `early` or `wrong`) and add or subtract whole points for the current player. A hit records milliseconds since the light came on. Returning to the same state issues a fresh cue. |
| `turns` | Optional. Set `perPlayer` and optionally `sets` and a `betweenSets` state. Each record consumes one attempt. Completing the final set ends the lane. Completing an earlier set can redirect to the designated rest state. |
| `durationMs` | Optional shared match deadline. The run finishes at that deadline or when all lanes have ended. The match deadline takes priority over a lane deadline, which takes priority over an input at the same instant. A suspended timer issues one replacement cue when resumed. |
| `scoreboard` | Optional. `show` lists metrics in display order from `points`, `hits`, `early`, `wrong`, `misses`, `attempts` and `bestMs`. Optional `rankBy` chooses highest points or lowest valid bestMs. Equal scores share the lead. |

## Try a different game

Use this document in the Classic test editor. Tap A to light B. Tapping B ends the run and earns two points. Both states use fixed pod names. This example also works if you rename both states and their references.

```json
{
  "version": 1,
  "name": "Relay A to B",
  "lanes": [{ "players": ["Runner"], "pods": ["A", "B"] }],
  "scoreboard": { "show": ["points", "bestMs"] },
  "start": "first",
  "states": {
    "first": { "light": "A", "on": { "targetTap": { "go": "second" } } },
    "second": { "light": "B", "on": { "targetTap": { "record": "hit", "points": 2, "go": "$end" } } }
  }
}
```

## Shared match rules and buzzer setup

[Open the buzzer in Chrome](http://localhost:8765/?drill=buzzer) or inspect its [executable JSON](buzzer.json). Version 2 currently supports `scope: "match"` in the simulator. All teams follow one match state. The four lane drills continue to use version 1.

Each match lane has one scoring entry and one or more pods. An optional `setup.playerCount` makes the roster adjustable before play. Its value selects the first entries in `lanes`, from one through the number of lanes the author provides. The sample offers twelve players and starts with two. The runner accepts taps and shows scores only for the selected roster. A match with no setup field uses all listed lanes. A match state can light `all` pods or just the `claimed` team's pods. The top-level `controls` names the coach buttons. Each state's `on` table lists its accepted events. The browser delivers taps in order. The first accepted tap claims a team with `"claim": "tapper"` and enters a state that ignores further taps.

A coach event such as `coach.award` can add whole `points` to the claimant. `saveCall` keeps the state, claim and totals from just before that decision. `undoCall` restores them once within the same question when its `go` target matches the saved state. Each accepted transition supersedes the previous undo opportunity. Ignored events leave it available. A `question` value of `next` advances the question number. The definition clears the claimant when opening that question. Stop and play again starts a new match.

**Try six players.** Choose 6, open the first question, and press F followed by A. Orange holds the floor. Award a point, then use Undo to restore the claim and the previous score. Stop the match to choose a new roster.

## Comparing fixed sets

A stopwatch course may set one of two optional fields inside match.repSet. With `accuracy: true` every start is a single decision. A wrong tap cancels its timer and consumes an attempt. Compare completed turns by correct count then total successful time, equivalent to comparing averages at equal accuracy. With `routes: [["B","C","A"],["B","D","A"]]` each path follows one guarded target per step from the sole start to finish. Use plain draws, no counts, weights or noRepeat. A last-tap exclusion between distinct consecutive stops is allowed. List up to 32 routes of up to 32 stops. Repeat the list to the selected count then shuffle independently per turn. A home retry repeats the assigned path. Timed mode keeps ordinary draws and counts finishes. See Short or Deep and Green Among Red.

### Optional leg deadlines

A timed lane match can set `match.deadlines` to a boolean setting reference such as `=setting.deadlines`. Use held or countdown targets, never a device-timed light. When false, drawn targets stay steady and wait for the tap. The match clock and recovery delays continue. Use this on a trip like Short Shuttle where a slower finish is still useful. Keep a true response deadline when reacting before time expires is the skill. Do not combine this option with repSet or parallel.

### Optional human grading

In a single-row shared match use `match.grading` with `{"enabled":"=setting.scoreReps","counter":"play"}`. Declare the boolean setting (Score reps, default false) and a public integer memory counter starting at zero with a nonnegative minimum. Optional `scoredOnly` and `practiceOnly` arrays name distinct non-Pace supporting settings to hide in the other mode. The switch itself stays visible.

Practice shows reps and skips score accumulation, goals and standings. Author the transitions too. Increment the counter once per rep, skip report states and guard grade controls. Never use attempts to end an ungraded path. Preserve readiness before real throws or partner restarts. Use fixed sets for graded calls. Let genuine game taps keep deciding play. Lead with a practice demo, then show scoring separately. See [Block or Receive](block-or-receive.json) and [Ground Ball Decisions](late-call.json).
