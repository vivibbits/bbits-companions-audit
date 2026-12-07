# BBits Companions v0.1.7: illustrated Windows guide

Start with Little Vivi, add a second pet, and make a little corner of your desktop your own. The GIFs show the released **Windows v0.1.7** app. Every step is written out too.

[Install](#1-install-and-open) · [Add and dress pets](#2-add-switch-or-dress-a-pet) · [Custom pet packs](#3-import-a-custom-pet) · [Toys and furniture](#4-place-toys-food-and-furniture) · [Focus timer](#5-start-a-focus-timer) · [Sound and music](#6-set-the-timer-sound-and-play-music) · [Settings](#7-make-it-yours)

## 1. Install and open

1. Open the [official v0.1.7 release](https://github.com/vivibbits/bbits-companions-audit/releases/tag/v0.1.7). Under **Assets**, choose **BBits.Companions_0.1.7_x64-setup.exe**. The source ZIP is not the installer.
2. Run Setup and then open **BBits Companions** from the Start menu. No extra download is needed for Little Vivi or the built-in items.
3. If protection software reports a specific threat, leave the file blocked and report the exact alert. See [the installer and antivirus notes](../README.md#if-windows-or-your-antivirus-warns-you).

The **Orb** is the circular focus timer. Drag its body to move it. If a pet or item menu opens in your way, use its **Move menu** handle.

## 2. Add, switch, or dress a pet

![Little Vivi is right-clicked, then a second Little Vivi is added from Add a pet.](media/add-a-pet.gif)

- **Add another:** Right-click a pet, scroll to **Add a pet**, and click **Add** for the character you want. You can keep up to four at a time.
- **Switch this pet:** Under **Pet** in the same menu, choose a character name without the word **Add**. This changes the selected pet rather than adding a copy.
- **Resize or dress:** Use the pet's size slider. Under **Wear**, click an accessory to put it on or take it off. Supported accessories show fit or style controls after you equip them.
- **Remove a copy:** Right-click that pet and choose **Remove this pet**. This button appears when more than one pet is on screen. To switch your only pet, use **Pet** instead.
- **Play:** Click or drag your pet and try setting it near a toy or bed. Some interactions depend on the pet or toy. For a quiet desktop, open **Orb → Companions** and choose **Rest**; use **Wake up** to bring pets back to activity.

You can also get to these controls from **Orb → Companions → choose the pet to edit**. In v0.1.7, the **Add a pet** list is inside a pet's controls.

## 3. Import a custom pet

![Orb is opened, Pebble-Example.petpack is imported, and Add Pebble places it on the desktop.](media/import-pebble.gif)

1. [Download Pebble-Example.petpack](https://raw.githubusercontent.com/vivibbits/bbits-companions-audit/main/guide/examples/Pebble-Example.petpack) to try the flow. **Pebble** is a simple original example with a looping idle animation. Leave the file intact; do not unzip it.
2. Click the **Orb → Creator packs and updates → Import custom pet**. Select **Pebble-Example.petpack**.
3. When the app says **Pet added**, close the panel. Right-click a pet and choose **Add Pebble** under **Add a pet**, or select **Pebble** under **Pet** to replace the one you clicked.

To use your own model, choose an embedded-texture **GLB** or a **.petpack** with optional animations, face textures, and voice clips. [Creator pack format and model limits](../CREATOR_PACKS.md). Imports stay local to the app. Only use files you have permission to use.

## 4. Place toys, food, and furniture

![Opening the Orb companion menu and browsing Inventory.](media/inventory-and-workshop.gif)

- From **Orb → Companions**, open **Toys & food** for play items and treats. Treats can have a cooldown, and toys may be unavailable during a focus session.
- Open **Inventory** to browse your items and use the available placement or customization buttons. **Item shop** shows the available catalog. Try **Ash Bed** or the **Giant Fidget Keycap**.
- Drag a placed object to move it. Right-click it for available **Size**, **Fine rotation**, **Spawn another**, or **Put away** controls. The controls depend on the item.
- For supported furniture, right-click a placed copy → **Placement Workshop**. Adjust on-screen position, try **Advanced rotation** for extra axes, and use **Companion on item** when offered. Preview changes, then choose **Apply** to save or **Cancel** to leave that copy unchanged.
- **Workshop Studio** is separate: use it for supported outfit and accessory fit controls. To change a fidget keycap's sound or colors, right-click the keycap instead.
- Import a custom object through **Creator packs and updates → Import item** with a **.glb** or **.petitem**. For several items packaged together, choose **Import item collection** and a **.lqpack**. The imported items appear in Inventory.

## 5. Start a focus timer

![The Orb opens, a 15-minute preset is picked, and Start begins the countdown.](media/focus-timer.gif)

1. Click the Orb and pick a preset or enter your own **Timer length (minutes)**.
2. Click **Set timer**, then **Start** on the Orb.
3. Use the Orb to pause, resume, or reset. If a session is already active, **Replace timer** switches to the new duration.

## 6. Set the timer sound and play music

![Opening Timer sound and music, choosing a pet call, and finding the Add music button.](media/timer-sound-and-music.gif)

Open **Orb → Timer sound and music**.

- Under **When the timer ends**, choose an alarm, music, a pet call, or silence. **Preview alarm** or **Preview pet call** lets you hear it before starting.
- Use **Upload an alarm sound** for your own alarm file. For a pet without a recorded voice, the app can use a chirp.
- Under **Music player**, choose **Add music**, pick your own files, then choose a **Track** and **Play music**. Music volume and timer-sound volume are separate. The desktop radio item also exposes playback controls when placed.

## 7. Make it yours

- **Orb → Appearance** changes the look of the app.
- **Orb → Companions → Settings** is where you can adjust cursor following, pets playing together, quiet mode, needs, sound, overall size, new toy size, and brightness.
- **Creator packs and updates → Export for Full Edition** packages compatible custom pets and items for LifeQuest. This is optional and not needed to run BBits Companions. See [the transfer formats](../CREATOR_PACKS.md#item-manifest).

[Back to the project](../README.md) · [Windows download](https://github.com/vivibbits/bbits-companions-audit/releases/tag/v0.1.7)
