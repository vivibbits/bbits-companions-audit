import { registerCreatorPet, type CreatorPetKind, type CreatorPetVisual } from '../lib/desktop/pet/petKinds';
import { companionExpressions, companionFaceTextures } from './cast-expressions';
import castAssets from './public-cast-assets.json';

const originalCast = [
  ['vivi', 'Vivi', { scale: .76, groundOffset: -.055 }],
  ['jingjing', 'Jingjing', { scale: 1, groundOffset: -.035 }],
  ['gugugaga', 'Gugugaga', { scale: 1, groundOffset: -.035 }],
] as const;

const acting: Partial<Record<typeof originalCast[number][0], Pick<CreatorPetVisual, 'faceMaterialName' | 'expressions' | 'faceMorph'>>> = {
  jingjing: {
    faceMaterialName: 'Jingjing Face Details',
    expressions: companionExpressions(companionFaceTextures('jingjing', castAssets.jingjing)),
  },
  gugugaga: {
    faceMaterialName: 'Mouth Color',
    faceMorph: { name: 'Blink', weights: { face_blink: 1, face_half: .54, face_sleep: 1, face_yawn: .7 } },
    expressions: companionExpressions(companionFaceTextures('gugugaga', castAssets.gugugaga)),
  },
};

/** Official desktop actors. Little Vivi stays the default; models load only when selected. */
export function registerPublicCast(selected?: readonly string[]): void {
  for (const [id, label, desktopFit] of originalCast) {
    if (selected && !selected.includes(id)) continue;
    const kind: CreatorPetKind = `creator-lifequest-${id}`;
    const actions: CreatorPetVisual['actions'] = { idle: 'idle', walk: 'walk' };
    registerCreatorPet(kind, {
      label, glbUrl: `/pets/lifequest-cast/${id}.glb`, actions, desktopFit, unityAnimationPreview: true, faceMaterialName: '',
      expressions: { textures: {}, clips: {}, blink: { face: 'face_open', minGapSec: 4, maxGapSec: 9, durationSec: 0.2 } },
      ...acting[id],
    });
  }
}
