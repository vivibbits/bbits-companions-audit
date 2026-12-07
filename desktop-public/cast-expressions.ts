import type { CreatorPetVisual } from '../lib/desktop/pet/petKinds';

type ActingTextures = CreatorPetVisual['expressions']['textures'];

/** Pair a face with the behavior, even when the body uses a fallback animation. */
export function companionExpressions(textureNames: ActingTextures): CreatorPetVisual['expressions'] {
  const has = (name: string) => Object.hasOwn(textureNames, name);
  const open = 'face_open';
  const happy = has('face_happy') ? 'face_happy' : open;
  const startled = has('face_startled') ? 'face_startled' : open;
  const annoyed = has('face_annoyed') ? 'face_annoyed' : open;
  const relaxed = has('face_relaxed') ? 'face_relaxed' : happy;
  const clip = (face: string) => [{ t: 0, face }];
  return {
    textures: textureNames,
    clips: {
      pet_head: clip(happy), pet_chin: clip(relaxed), pet_back: clip(relaxed), happy_hop: clip(happy),
      social_cheek_rub: clip(relaxed), social_groom_other: clip(relaxed),
      held: clip(annoyed), boop: clip(startled), social_startle_jump: clip(startled),
      lie_down: [{ t: 0, face: has('face_yawn') ? 'face_yawn' : 'face_half' }, { t: 1.05, face: 'face_sleep' }],
      sleep: clip('face_sleep'),
      wake_up: [{ t: 0, face: 'face_half' }, { t: .65, face: open }],
    },
    blink: { face: 'face_blink', halfFace: 'face_half', minGapSec: 3.6, maxGapSec: 7.4, durationSec: .21 },
  };
}

export const companionFaceTextures = (kind: 'jingjing' | 'gugugaga', faces: readonly string[]) =>
  Object.fromEntries(faces.map(face => [face, `/pets/lifequest-cast/${kind}-faces/${face}.png`]));
