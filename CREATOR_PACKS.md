# Creator packs

Creator packs are local data. Start with a self-contained GLB. The named clips and nodes in the GLB are referenced by the JSON manifest. Pack filenames have no effect on official LifeQuest inventory.

In the shared Companion build, open the Orb and select **Creator packs and
updates**. Import a pet GLB or `.petpack`, then choose it in the desktop pet's
right-click menu. Import a GLB or `.petitem` to add it to Inventory, or open
a `.lqpack` with **Import item collection** to install its items together.

## Pet manifest

The archive root contains `model.glb` and `pet.json`. Clip names are case-sensitive when mapped explicitly. A missing mapping uses a GLB clip with the action’s name when available, then falls back to `idle`.

```json
{
  "schemaVersion": "1.0",
  "id": "example.pip",
  "name": "Pip",
  "clips": { "idle": "breathing", "walk": "hop", "focus": "rest", "celebrate": "jump" }
}
```

Blender authors can use in-place animations. The Companion controls desktop movement. For the preview, leave the floor at model Y=0 in the exported GLB.

Optional `pet.json` expressions use an `expressions` object with the GLB material name in `material`, a `textures` map from face names to WebP filenames, a `clips` map from clip names to lists of timed `{ "t": seconds, "face": "face_name" }` beats, and `blink` settings with `face`, `durationSec`, `minGapSec`, and `maxGapSec`. Put WebP files in the pack at `expressions/`. The `face_open` expression uses the existing model texture.

For recorded calls, add an optional `voices` map to `pet.json`. The slots are
`voice`, `voice_question` and `voice_hop`. Each value names an OGG or MP3
file in the archive's `voices/` directory. For example, `"voices": {"voice": "hello.ogg"}`
uses `voices/hello.ogg` in the public timer's pet call.

## Item manifest

The archive root contains `model.glb` and optional `item.json`. A plain GLB gets the standard Workshop defaults. The desktop Companion plays `animations.onIdle` and switches to `animations.onInteractLoop` when the pet comes near. Other Workshop metadata can travel with the item for hosts that implement those features. The public [Workshop types](companion/src/workshop/types.ts) describe the existing fields.

```json
{
  "schemaVersion": "1.0",
  "id": "example.pinwheel",
  "name": "Pinwheel",
  "animations": { "onIdle": "turn_slowly", "onInteractLoop": "spin" }
}
```

The transfer archive `.lqcompanion` has `loadout.json` with `version` and `entries`, and one matching `pet.bin` or `item.bin` per entry. Each `filename` preserves the original `.glb`, `.petpack` or `.petitem` extension. Companion exports the chosen pet and item through **Export for Full Edition**.
Full Edition imports them from **Orb → Settings → Import Companion loadout**.
For the Windows Unity Garden, choose **Export for Unity Garden**, then copy the
downloaded loadout into the **Creator Packs** folder opened from Garden. The
export makes a separate copy, converts embedded WebP textures to PNG and keeps
at most 32 animations, with the mapped actions taking priority. Garden uses the
pet’s mapped idle clip and renders the item. Keep the desktop export for voice
and face effects.
