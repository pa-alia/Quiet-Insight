# Quiet Insight changelog

📦 **[Quiet-Insight-1.5.9.zip](https://github.com/pa-alia/Quiet-Insight/releases/download/v1.5.9/Quiet-Insight-1.5.9.zip)**

📋 **[Quiet-Insight-1.5.9.md](https://github.com/pa-alia/Quiet-Insight/releases/download/v1.5.9/Quiet-Insight-1.5.9.md)**

26 December 2026 · [Read the release notes](notes/v1.5.9.md) · [Version archive](https://github.com/pa-alia/Quiet-Insight#version-archive) · [SHA-256 checksums](SHA256SUMS)

The eight preview entries below record how features developed between v1.5.0 and v1.5.9. The v1.5.9 installer includes them all. Only public builds have download links.

## v1.5.9 · Wine and tea badges on herb icons

Spot brewing ingredients in the market or your pouch before buying or selling. A **red wine glass** marks wine herbs. A **green teacup** marks tea herbs. **Mugwort Leaf, White Bone Flower and Vein Flower Grass** show both. The symbols work alongside the gear for tracked ingredients.

Tap the herb for the recipe, ingredients per batch and yield. For example, three Mugwort Leaves make two bottles of Hundred Flowers Spirit Wine. Two leaves make two servings of Clear Mist Spirit Tea. Keep five leaves for one batch of each.

Badges show which recipes accept the herb, even when you have too few for a batch. They appear automatically and never reserve or spend anything. Very small inline icons keep the details on the item card.

### Also new since the last public release, v1.5.0

- **Crafting and familiars.** Track a whole recipe or tap an ingredient to track it individually. Open **Tracker** to compare pouch counts with the amounts still needed for each recipe or familiar.
- **Shop delivery.** Visit a shop, pay in full and send eligible goods to your mansion stash or sect Quiet Room. Check **Tracker & delivery → Orders** for progress.
- **Manor and sect.** Choose crops, set up repeat brewing from your manor storehouse, and follow tending reports in the Journal. You can also automate sect stipends.
- **Travel and combat.** Find fishing spots you’ve visited, see how long ago you visited a place and use ×10 or ×20 Auto speed in eligible battles.
- **Apothecary and fields.** Check pill effects before ordering. Optional balanced pricing increases the cost of each extra herb bed by 750 spirit stones.

### Installation

Back up your save. Open **Settings → Mods → Install mod**, choose **Quiet-Insight-1.5.9.zip** without extracting it and reload. Keep a single copy of Quiet Insight. Open Mugwort Leaf to check both symbols.

**PvP Sparring** stays available with the new display features alone. Gameplay options such as delivery, family tending, automatic stipends, faster cave herbs and balanced bed prices can disable Sparring. Let pending deliveries finish before disabling delivery.

### Checks

The ZIP was tested in touch-enabled Chromium on game builds **0.3.4b** and **0.3.5e**, including an upgrade from **1.5.8-preview** on 0.3.5e. Badge checks covered 2,334 item definitions per build, including reused tiles. Four herbs qualified for wine alone, seven for tea alone and three for both. Layout checks covered widths from 320 to 1,024 pixels, including tracked and locked herbs.

The tests used sample characters and placeholder item artwork. The native Android app was not tested.

## Previous versions

The eight preview entries document changes included in v1.5.9. Older installation directions apply only to their original versions. Use the installation steps above for the current release.

## v1.5.8-preview · Time since your last visit

Select a place on the map to see **Last visit · 3 years, 5 months ago**. Both **Details** and **Compact** use the in-game calendar. The detailed card gives the visit its own line so you can distinguish it from the journey time.

- Visits in the current month show **this month**. Shorter intervals show just the unit you need, such as **1 month ago** or **2 years ago**.
- The interval counts changes of calendar month. A visit in month 12 of last year shows **1 month ago** in month 1 of this year.
- Older visits reconstructed from rounded travel logs show **≈** or **(estimated)**. The map still distinguishes your current location, places you haven't visited and visits with no recorded date.

The update reads existing history for this life on the same device. It doesn't change travel time or record visits when you browse the map.

### Install

Back up your save. In **Settings → Mods → Install mod**, select **Quiet-Insight-1.5.8-preview.zip** without extracting it, then reload. The new display is automatic.

### Checks

Tested the ZIP in touch-enabled Chromium on game builds 0.3.4b and 0.3.5e. Both map views fit **125 years, 11 months ago** at 360 and 393 pixels wide respectively. Upgrading from 1.5.7-preview on 0.3.5e kept the earlier visit timestamp. Separate checks covered year boundaries, cave records, rounded log entries, reloads, earlier saves and different lives.

The browser tests used test characters and placeholder icons. The native Android app and your save remain untested.

## v1.5.7-preview · Apothecary pill details and optional herb bed pricing

### Check a pill before ordering

At your **clan manor**, open **Trade** or **Business**, then choose **Order** at the Apothecary. Tap a pill to see its name, grade, effects and any cultivation warnings the game provides. The details appear below the icons, even when you cannot afford the pill. Scroll the card to read longer descriptions.

Tap another pill to compare, or use **Place Order** to pay for the selection. The game still sets the price and collection date. The preview is on automatically and adds no Sparring restriction.

### Balanced herb bed prices

The first three Spirit Field beds are included. In the original game, the price of each additional bed depends on the realm tier assigned to that upgrade. The first four prices rise steeply. Later manor upgrades return to earlier price tiers.

For a gentler progression, turn on **Settings → Mods → Quiet Insight → Balanced herb bed prices** and reload. The option starts off. It sets the first extra bed at 750 spirit stones and adds 750 for each subsequent bed at that property.

| Total beds after expansion | Original cost | Balanced cost |
| --- | ---: | ---: |
| 4 | 750 | 750 |
| 5 | 2,175 | 1,500 |
| 6 | 7,200 | 2,250 |
| 7 | 19,500 | 3,000 |
| 8 | 7,200 | 3,750 |
| 9 | 7,200 | 4,500 |
| 10 | 7,200 | 5,250 |
| 11 | 19,500 | 6,000 |
| 12 | 19,500 | 6,750 |
| 13 | 19,500 | 7,500 |

Each figure is the price of that one upgrade. The same setting applies to Spirit Fields in caves and at the manor. Realm and property limits still determine how many beds you can open. Expanding still takes half a year. Storage upgrades, herb growth and yields are unchanged.

Existing beds count towards the next price. There are no retroactive charges or refunds. Turn the option off and reload to return to standard prices for future upgrades. **PvP Sparring is unavailable while balanced prices are enabled.** Other gameplay settings can also restrict Sparring.

### Install

Back up your save, then open **Settings → Mods → Install mod**. Select **Quiet-Insight-1.5.7-preview.zip** without extracting it and reload. This updates your existing copy of Quiet Insight. You can use pill previews with standard bed prices.

### Checks

I tested the ZIP in Chromium with touch input on game versions 0.3.4b and 0.3.5e, including an upgrade from Quiet Insight 1.5.6-preview on 0.3.5e. All 12 pill selections showed the matching details. Browsing and cancelling left both balances unchanged. Ordering a Spring Return Pill transferred 18 stones to the storehouse once.

I checked the standard and balanced price schedules, bed limits, realm requirements and storage prices. On 0.3.5e, opening the sixth bed took half a year and cost 2,250 stones from the selected source in separate pouch and treasury tests.

The browser tests used placeholder artwork for unavailable icons. I haven’t tested the native Android app or your save.

## v1.5.6-preview · Wine and tea on spirit herb tooltips

Tap a spirit herb in your pouch, at a shop or in Crafting. A **red wine glass** marks wine recipes and a **green teacup** marks tea recipes. Each line shows the number of herbs needed for one batch, the drink you can make and how many you get.

Mugwort Leaf, White Bone Flower and Vein Flower Grass show both lines. Keep three for a batch of wine, two for tea, or five to make one batch of each.

| Drink | Eligible herbs | One batch |
| --- | --- | --- |
| Hundred Flowers Spirit Wine | Mortal or Yellow grade with Wood | 3 herbs → 2 wine |
| Clear Mist Spirit Tea | Mortal grade with Wood | 2 herbs → 2 tea |
| Cloud Mist Ancient Tea | Mystic grade with Wood or Water | 2 herbs → 1 tea |

The hints use the game's recipe checks, including secondary elements. On the tested builds, 14 herbs qualify. Four can make only wine, seven can make only tea and three can make both. Fish are excluded.

The indicators show what you can brew even when you have no stock. Manual brewing can combine compatible, available herbs from your pouch. Family repeat orders use your chosen herb from the mansion stash. Tracking, familiar and planting hints remain separate. No brew starts and no herb is reserved when you open a tooltip.

### Install

Back up your save. In **Settings → Mods → Install mod**, select **Quiet-Insight-1.5.6-preview.zip** without extracting it, then reload. This updates your existing copy of Quiet Insight. Tap **Mugwort Leaf** to see both indicators.

The hints are on automatically. This display change adds no gameplay setting or Sparring restriction. Any restrictions from gameplay options you already enabled still apply.

### Checks

I installed the preview in touch-enabled Chromium on **0.3.4b** and **0.3.5e**, including an upgrade from **1.5.5-preview** on **0.3.5e**. The indicators matched the game's brewing checks across all 2,334 item definitions on each build. The test left character data unchanged. I also checked the pouch, market and Crafting item cards, including tracking and untracking White Bone Flower.

Native Android and your own save remain untested.

## v1.5.5-preview · Ingredient tracking and shop delivery

Track a whole recipe or just the ingredient you keep forgetting. Check your pouch against all your recipes and familiar upgrades in one place. When you visit a shop, you can also pay in full to have eligible goods sent to your sect Quiet Room or mansion stash.

### Install

1. Back up your game. Open **Settings → Mods → Install mod** and select **Quiet-Insight-1.5.5-preview.zip** without extracting it. If the puzzle button overlaps Settings, drag it aside.
2. Reload and check that Quiet Insight shows **1.5.5-preview**. This updates your existing copy. Your previous craft targets appear as one-batch recipes on the same device.
3. Tracking works immediately. **Delivery starts off.** Enabling delivery saves and reloads the game and disables **PvP Sparring** while active.

### Track ingredients

- Open **Crafting** and select a recipe. Tap **Track recipe** to follow all its required materials. Use **Untrack recipe** to stop.
- Tap a main ingredient, such as **Mist Essence**, and use **Track ingredient** or **Untrack ingredient** on the item card. A partial selection applies only to this recipe. **Track all** restores its full list.
- If a recipe accepts several secondary ingredients, choose one in Crafting and tap **Pin** to follow that exact item. You can pin an optional catalyst too. Without a pin, the tracker estimates which single matching stack can cover each secondary slot.
- Open **Tracker** in Crafting or **🧩 → Tracker & delivery** on the map. Under **Tracked**, tap **Edit** on a recipe to change the number of batches or select individual materials. Use **Recipes** to search by ingredient or recipe across Alchemy, Talisman Making, Forging and Formations. **Learned only** hides recipes you have yet to learn.

### Read the shopping list

**Pouch / need** compares what you carry with each group's requirements. **Missing only** hides completed rows. Expand **Shopping list** for the combined shortfall across all groups, including groups outside your current filter.

For example, Earth Escape Talisman needs two Cinnabar and Displacement Talisman needs one. With two in your pouch, both recipes look possible separately. The tracker shows **Shared · 2 / 3 · Need 1**. Buy one more to make both.

- Bonded beasts and Gu appear automatically under **Familiars**. Select an evolution route where available to see its materials, ritual cost and any Human Form relic. A route selection only changes your plan.
- Stored goods and paid deliveries appear separately beside shortages. Move items into your pouch before crafting. The tracker never consumes or reserves items.
- When you track only selected ingredients, the list covers just those choices. For full recipes, it also counts the spirit stone cost. Equipment, location and realm requirements still apply.
- Your selections stay on this device for this life. Copies of the same life can share the list. Moving a save to another device or clearing app data may leave the list behind.

### Prepay at the counter

1. Open **🧩 → Tracker & delivery → Orders → Enable & reload**. You can also open **Delivery options** at an eligible shop.
2. Visit the shop and select the item and quantity. Under **Buy**, use **Buy & deliver…** for eligible stock. Under **Place Order**, use **Prepay & deliver…** for a special order the shop accepts. Normal buying and deposit-based pickup remain available.
3. Choose **Sect Quiet Room** or **Mansion stash**, check the destination, amount and arrival estimate, then tap **Pay … & deliver**. You pay the full item price once. There is no shipping fee.
4. Check **Orders** for progress and the **Journal** for arrival or refund messages. Collect your items from the chosen storage. You can be elsewhere when they arrive. Items in the Quiet Room are subject to the usual risk of theft during long absences.

Shelf purchases take **one in-game month**. Special orders use the shop's usual sourcing time and availability rules. The ordinary shop still needs the right connections. The delivery limit counts pending shop pickups too. Only eligible spirit-stone offers are supported. The normal purchase checks, including pouch space for an in-stock purchase, still apply.

If the shop cannot source the goods or you lose access to the destination, the payment is refunded in full when the parcel comes due. If storage is full, the parcel waits. Free a slot and advance time, or choose **Orders → Request refund** and confirm.

Paid parcels travel with the character save. Delivery activation is local to the device. Keep the mod enabled until pending deliveries finish. After moving a save, enable delivery again on the new device if needed. To turn it off, finish or resolve pending deliveries and choose **Disable & reload**. Other gameplay options can still restrict Sparring.

### Saved for later

VIP status at a particular shop could unlock remote ordering in a future version. This preview requires a visit to the shop for every purchase.

### Checks and limits

Tested in touch-enabled Chromium on **0.3.4b** and **0.3.5e** with test characters. Checks covered ingredient toggles in Alchemy and Talisman Making, shared stock, familiar requirements, shelf purchases and special orders. On **0.3.5e** I also checked the update from **1.5.4-preview**, batch edits, save and reload, manor delivery, full storage, failed sourcing, lost destinations and duplicate refunds. I also withdrew delivered goods into the pouch through the game’s own Quiet Room and mansion stash functions.

Native Android and your own save remain untested. If several recipes accept interchangeable secondary items, the shopping list estimates how to split the available stacks. Pin your chosen materials for exact totals.

## v1.5.4-preview · Faster battles

The battle speed button now goes up to **×10** and **×20** in ordinary PvE fights. Both speeds shorten combat animations and the wait between Auto actions. You can change speed while Auto is running. Your choice also applies to animations when you play manually.

### Install and try it

1. Back up your save. Open **Settings → Mods → Install mod** and select **Quiet-Insight-1.5.4-preview.zip** without extracting it. This updates the existing Quiet Insight mod. Keep one copy installed.
2. Reload and check that Quiet Insight shows **1.5.4-preview**.
3. Before or during a fight, tap **⚡ Auto** to open the controls. Tap the speed number to cycle through **×1 → ×2 → ×3 → ×5 → ×10 → ×20 → ×1**. From ×5, tap once for ×10 or twice for ×20.
4. Use the **Auto** toggle beside the speed number to start or stop automatic actions. The gear still opens your battle settings.

### What changes

- Quiet Insight remembers the extra speed on this device. While ×10 or ×20 is selected, the game keeps its own setting at ×5. Disabling the mod leaves you at ×5. Cycling back to ×1 clears the extra speed.
- The speed control leaves combat rules, skill priorities and item use settings alone. Battles still play out turn by turn. The existing **Auto Quick Battle when victory is certain** option works separately. There is no new instant mode.
- The extra speeds exclude PvP and spectator playback. The restrictions on Sparring from earlier gameplay options still apply.
- At ×20 you have less time to intervene. Try ×10 first for fights where you might want to take over. Phone performance can limit the speed you see.

### Checks

Installed the ZIP in a mobile-sized browser on **0.3.4b** and **0.3.5e**. Tested the full speed cycle, a reload at ×20, combat animation timing, Auto start and stop and the settings panel. The game scheduled the next Auto action after 70 ms at ×5, 35 ms at ×10 and 17.5 ms at ×20, in addition to time spent playing the action.

On **0.3.5e**, also checked an upgrade from **1.5.3-preview**, speed changes during Auto, manor planting, repeat brewing, pond and coop deliveries and save reloads. Native Android and your own save remain untested.

## v1.5.3-preview · Manor orders

Your family can keep tea and wine in production, tend the pond and coop, and grow a mix of herbs you choose. The Journal records what the family stores, plants and uses. The previous Brewing switch only collected finished batches. Existing switches still work, and no repeat brewing or crop changes start until you order them.

### Install

1. Back up your save. Go to **Settings → Mods → Install mod** and choose **Quiet-Insight-1.5.3-preview.zip** without extracting it. Keep a single copy of Quiet Insight installed.
2. Reload and check the version. As clan head or ancestor, open **Mountain Estate** at your clan manor.
3. Set your orders in the tabs below. If you see **Orders pending**, tap **Save and reload**. Wait for startup to finish. Advance game time, then check the manor storehouse and **Journal** for **Manor family** entries. Opening a tab or reloading alone never advances production.

### Spirit Field

- Turn on **Hand to family to tend**. With no crop plan, the original game keeps one herb from each harvest to replant the same crop. To choose an initial crop manually, use **Empty Bed → Plant** and select an herb from your pouch.
- Open **Plan crops → Add a spirit plant**. Use **+** and **−** to set how many beds to maintain for each herb. The list includes plants in your pouch, storehouse and current beds. Deposit one unlocked herb in the **manor storehouse** for each new planting. The family never takes seeds from your pouch.
- The family fills empty beds first. If all beds are busy, a new crop replaces a surplus crop only after the original one is harvested. You keep its full harvest. Other beds keep their existing plants. When the requested herb runs out, the family waits for stock.
- Turn off field tending to pause the plan. **Clear crop plan** removes the targets and leaves existing plants growing.

### Brewing

- Turn on **Hand to family to tend**. **Collect only** sends finished drinks to the storehouse and leaves the vessel empty.
- Expand **Repeat brewing**. Choose a recipe and one eligible herb for each wine jar or tea pan you want to keep running. Only that herb can be used. The number in brackets shows unlocked stock in the manor storehouse. Deposit supplies there first.
- For example, select **Wine · 3 × Mugwort Leaf** in one jar. Each full year produces two bottles of Hundred Flowers Spirit Wine. Six leaves can fund two batches. A new order on a busy vessel waits for the current batch to finish.
- Vessels share supplies in time order. Ties go to the lower vessel number. During a long retreat, herbs already in storage can fund several batches. Newly harvested herbs can start a batch at the end of that step. The family waits if the herb is locked, the supply is too low or the output has no storage space.
- Choose **Collect only** to cancel one repeat. Turning the Brewing switch off clears all repeat orders at that manor. A batch in progress stays in its vessel. The family makes no purchases and spends no spirit stones. Manual brewing still uses the pouch.

### Pond and Coop

Stock each pen yourself, then enable its tab’s switch. The family clears leaves or feeds the birds when the game offers those chores. Young fish and coop products move to manor storage. The breeding stock stays put. If storage fills up, the usual nest limits apply. A product can still join an existing stack.

### Compatibility and checks

Tested with the installed ZIP in a mobile-sized browser on **0.3.4b** and **0.3.5e**. Checks included a clan manor, time away from home, crop changes, recurring tea and wine, pond and coop deliveries, Journal entries and save reloads. Additional checks on **0.3.5e** covered the upgrade from **1.5.2-preview**, locked herbs, full storage, shared ingredients and seasonal chores. Native Android and your particular save remain untested.

Orders are local to the device, character and manor. Copies of the same life can share them. If you load an earlier save, reselect repeat orders that were set in a later year. Clearing orders through **🧩 → Tending status** clears all manor plans and extra tending switches across lives on this device. The original field switch is unchanged. The game disables PvP Sparring while modded gameplay rules are active. Clear manor and stipend orders, turn off Faster cave herbs and reload to remove Quiet Insight’s restriction.

## v1.5.2-preview · Automatic sect stipends

Collect your sect stipend as time passes, even while travelling or in seclusion. The switch starts off. You can still collect manually at the Deacon Hall.

### Install and enable

1. Back up your save. Choose **Settings → Mods → Install mod** and select **Quiet-Insight-1.5.2-preview.zip** without extracting it. The preview uses the existing Quiet Insight mod ID. Keep one version installed.
2. Reload and check that Quiet Insight shows **1.5.2-preview**.
3. Open **Character → Foundation**. Expand **Faction** and tap **Details**. In layouts with a clickable **Sect** row, tap that row instead. Choose the **Sect** tab if the panel has tabs.
4. Turn on **Auto-collect sect stipend** below **Rank**. Tap **Save and reload** if prompted. Check the **Journal** for payments as time advances.

### When you get paid

- Outer, Inner and True Disciples collect on the next time advance once a full year has accrued. Elders wait for at least two years so the first peak item can be included. Opening a panel or reloading never triggers a payment.
- The mod uses the Deacon Hall payout. The game calculates spirit stones, contribution, merit and any eligible attendant or peak rewards. Its rank caps, difficulty modifiers and whole-year rounding still apply. A long time jump pays once for the amount available. As with manual claims, a payment restarts the clock on the claim date.
- A manual claim resets the same clock, preventing a second payment for the same period. Sect leaders keep the game's own payment system. Guest and court stipends are unchanged.
- **You still need to return to your sect when required.** Remote collection does not count as a visit, complete duties or prevent expulsion.

### Controls and compatibility

- The switch follows your membership through promotions. A new life or membership starts off. Settings stay on this device and may be shared by copies of the same life.
- Switching off stops automatic claims immediately. To remove orders for past lives or sects, open **🧩 → Stipend status → Clear all stipend orders** and confirm. This leaves family tending alone.
- **PvP Sparring** is unavailable while collection rules are loaded. To restore eligibility, clear all stipend and family tending orders, turn off Faster cave herbs and reload. Other mods may also affect eligibility.
- Tested installation, the Sect switch, save and reload, payments at all four ranks and duplicate prevention in a mobile-sized browser on **0.3.4b** and **0.3.5e**. On **0.3.5e**, an existing test character also passed a save and reload check after upgrading from **1.5.1-preview**. The native Android app remains untested.

## v1.5.1-preview · Fishing spots

- Look for a teal fish beside a location you have visited. Tap the location itself to see the fishing activity and possible ordinary catches. The badge leaves the normal map controls and your own map notes intact.
- Fishing villages, ferry landings and wild marshes have different catches. The location's tier also matters. A village offering Silver Thread Fish will not start offering Ice Heart Fish just because your character advances.
- The card shows ordinary catch possibilities. Rare fish, catch probabilities, travel safety and the outcome of a fishing attempt are outside its scope.
- To search beyond your travels, try **Cultivators’ Market → Inquiries → Find item** and select the fish you want. A market lead and a visited fishing spot are separate markers.
- The fishing display reads the current character's discovery record. It adds no save data and changes no catch, feeding or pond production rules.

### Compatibility

Tested the preview ZIP, map badges and village catch card in a mobile-sized browser with game versions **0.3.4b** and **0.3.5e**. The native Android app remains untested. The public version is still **1.5.0**.

## v1.5.0 · Family tending, craft targets and master relationships

25 December 2026 · [Download ZIP](https://github.com/pa-alia/Quiet-Insight/raw/refs/heads/main/downloads/Quiet-Insight-1.5.0.zip)

### Upgrading an existing character

An upgrade from **1.4.2** passed save and reload tests on **0.3.4b** and **0.3.5e** in a mobile-sized browser. You can continue your character on those tested builds. The native Android app and other game versions remain unverified. Back up before updating. Allow startup to finish before reloading again. If the game temporarily disables mods after a restart, check **Manage mods** before entering seclusion.

### Family tending in Mountain Estate

- As clan head or ancestor, open the **Pond**, **Coop** or **Brewing** tab at your clan manor. Each unlocked facility has its own **Hand to family to tend** switch. All three start off. There is no Family collection switch in the mod settings.
- **Spirit Field** keeps the game’s original control. You can leave it off, automate the pond, and collect coop goods and brews yourself.
- **Pond** sends young fish to the manor storehouse. **Coop** sends produce there. Breeding fish and birds stay in place. Production intervals count during long retreats, including for slow-breeding fish.
- **Brewing** moves finished tea and wine into storage. Start each new batch yourself. Your family spends no ingredients on replacement batches.
- Choose the facilities you want, then tap **Save and reload** when prompted. After the game loads the collection rules, further changes take effect immediately. Turning a switch off stops collection for that facility. Goods already stored stay there.
- Leave room in the storehouse. Existing stacks can grow. Products without space wait at the facility, where normal nest limits still apply. Private caves and sect estates keep their normal rules.
- The game disables **PvP Sparring** when these collection rules or **Faster cave herbs** are active. Turn off all extra tending switches and faster herbs, then reload to remove Quiet Insight’s restriction. You can leave Spirit Field on. If a previous life or lost manor has active orders, **🧩 → Tending status** can clear all orders on this device.

### Craft targets

- Open **🧩 → Craft targets** on the map. You can drag the puzzle button aside if it covers another control.
- Search **Pills** and **Tools** by product, recipe or ingredient. Filter to **Learned only** or plan ahead. Tap a recipe to track it, tap again to remove it, or open **Tracked** to see your list.
- Cards show grade, learned status, stone cost where applicable and materials for one batch. **2/3** means two in your pouch and three needed.
- Look for ⚙ in the pouch, supported item lists, wild herb choices and visible demon hunt drops. It can appear beside a familiar badge. The marker identifies a use even when you have enough. It neither reserves an item nor prevents you from selling it.
- Alternatives are separate. Track the Mountain Ginseng recipe for Spring Return Pill and the Yellow Mud Loach alternative stays unmarked unless you need it for something else. Required secondary ingredients follow the type, grade and element requirements. Optional catalysts and hidden loot are excluded.

### Choosing a master

- Candidate cards now show relationship, attitude and signed favor before you commit. Hostile candidates have a red warning. Unknown relationships have a separate label.
- Candidates, their order and the requirements for taking a master stay the same.

### Foundation and local data

- **Time to next realm** appears beside the annual cultivation rate in the tile layout and directly below it in Compact view. Tap for details. The estimate assumes uninterrupted seclusion here, no pills and one successful breakthrough attempt, with bottlenecks and depleted Trials accounted for.
- Visit history, craft targets and family orders are stored locally per life. Orders also distinguish individual manors. These settings may stay behind when you transfer a save, and clearing app data can remove them. Copies of the same life on a device may share them.
- Familiar badges still identify evolution materials (**Evo**), optional supplies (**Aid**), preferred food (**Fav**), other usable food (**Feed**) and training items (**Train**).

## v1.4.2 · Trials during bottlenecks

23 December 2026 · [Download ZIP](https://github.com/pa-alia/Quiet-Insight/raw/refs/heads/main/downloads/Quiet-Insight-1.4.2.zip)

- Fixed the Trials meter disappearing when the **Bottleneck** bar appears. It now stays below **Longevity**.
- Avoided a duplicate meter when the game already shows Trials. Long warning text wraps on narrow screens.

## v1.4.1 · Spirit Stones at a glance

23 December 2026 · [Download ZIP](https://github.com/pa-alia/Quiet-Insight/raw/refs/heads/main/downloads/Quiet-Insight-1.4.1.zip)

- Moved the Spirit Stone icon and balance to the top right of the character card. The balance stays visible when you collapse the card.
- Kept the injury tooltip accessible in the expanded view.

## v1.4.0 · Trials meter

23 December 2026 · [Download ZIP](https://github.com/pa-alia/Quiet-Insight/raw/refs/heads/main/downloads/Quiet-Insight-1.4.0.zip)

- Added a Trials meter below **Longevity** on the map. It shows your current points, maximum points and estimated time left at full cultivation speed here.
- Check the meter before entering seclusion. Travel or win battles to replenish Trials.

## v1.3.1 · Herb growth compatibility

23 December 2026 · [Download ZIP](https://github.com/pa-alia/Quiet-Insight/raw/refs/heads/main/downloads/Quiet-Insight-1.3.1.zip)

- Added support for older versions of the manual planting system.
- Fixed the growth bonus for family-tended fields. The calculation now uses the field where the family replants, even while you’re away.

## v1.3.0 · Visit history and familiar badges in more places

23 December 2026 · [Download ZIP](https://github.com/pa-alia/Quiet-Insight/raw/refs/heads/main/downloads/Quiet-Insight-1.3.0.zip)

- Select a location on the map to check your last visit. The mod distinguishes unvisited places, known dates, approximate years and visits with no recorded date.
- Visit history stays on the device for each life. It may stay behind when you transfer a save.
- Familiar badges now appear in supported trading, hand-in and material selection screens. You can check an item’s uses before buying it or giving it away.

## v1.2.0 · Faster cave herbs

22 December 2026 · [Download ZIP](https://github.com/pa-alia/Quiet-Insight/raw/refs/heads/main/downloads/Quiet-Insight-1.2.0.zip)

- Added **Faster cave herbs**, an optional setting for new plantings. Herbs grow 10% faster in four-star caves and 25% faster in five-star caves. Existing crops keep their maturity dates.
- Check the growth bonus and estimated growing time before sowing. The setting defaults to off. Reload after changing it. Enabling it disables PvP Sparring.

## v1.1.0 · Cave star ratings

22 December 2026 · [Download ZIP](https://github.com/pa-alia/Quiet-Insight/raw/refs/heads/main/downloads/Quiet-Insight-1.1.0.zip)

- Compare visited sites on a 0–5 star scale. Zero marks an unavailable site. The speed comparison uses an ordinary cave with moderate qi as its reference.
- Expand **Details** to see the site and qi multipliers. The panel also flags locations where you cannot build.

## v1.0.1 · Location panel startup fix

22 December 2026 · [Download ZIP](https://github.com/pa-alia/Quiet-Insight/raw/refs/heads/main/downloads/Quiet-Insight-1.0.1.zip)

- Fixed a timing issue when continuing a saved game. The cave panel now waits for the map to load before reading the location.
- Moved **Time to next realm** directly below the annual cultivation rate in Foundation.

## v1.0.0 · Cave estimates, realm forecast and familiar badges

22 December 2026 · [Download ZIP](https://github.com/pa-alia/Quiet-Insight/raw/refs/heads/main/downloads/Quiet-Insight-1.0.0.zip)

- Check estimated cultivation per year at a cave site you’ve visited. Open the details to see how the site and its qi affect the estimate.
- In **Foundation**, tap **Time to next realm** for a breakdown. It accounts for bottlenecks and the slowdown after Trials run out. The forecast assumes uninterrupted seclusion here, no pills and one successful breakthrough attempt.
- See which items in your pouch can help your beasts and Gu. Open an item to check which familiar can use it and how.

The first release adds information to the English interface and leaves gameplay unchanged.
