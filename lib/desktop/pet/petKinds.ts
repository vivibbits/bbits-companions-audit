import castInteractionExtents from './castInteractionExtents.json';
import viviClips from '../../../public/pets/little-vivi/clips.json';
import doroClips from '../../../public/pets/doro/clips.json';
import viviExpressions from '../../../public/pets/little-vivi/expressions/expressions.json';
import doroExpressions from '../../../public/pets/doro/expressions/expressions.json';

export type BuiltInPetKind = 'little-vivi' | 'doro';
export type CreatorPetKind = `creator-${string}`;
export type PetKind = BuiltInPetKind | CreatorPetKind;

export interface CreatorPetVisual {
  label: string;
  glbUrl: string;
  faceMaterialName: string;
  desktopFit?: { scale: number; groundOffset: number };
  unityAnimationPreview?: boolean;
  faceMorph?: { name: string; weights: Readonly<Record<string, number>> };
  expressions: {
    textures: Record<string, string>;
    clips: Readonly<Record<string, readonly { t: number; face: string }[]>>;
    blink: { face: string; halfFace?: string; minGapSec: number; maxGapSec: number; durationSec: number };
  };
  actions: Readonly<Partial<Record<'idle' | 'walk' | 'focus' | 'celebrate', string>>>;
}

const creatorPets = new Map<CreatorPetKind, CreatorPetVisual>();

let availablePetKinds: readonly PetKind[] = ['little-vivi', 'doro'];
export function getAvailablePetKinds(): readonly PetKind[] { return availablePetKinds; }
export function setAvailablePetKinds(kinds: readonly PetKind[]): void { availablePetKinds = kinds; }

export function isAvailablePetKind(value: unknown): value is PetKind {
  return typeof value === 'string' && availablePetKinds.includes(value as PetKind);
}

export function registerCreatorPet(kind: CreatorPetKind, visual: CreatorPetVisual): () => void {
  creatorPets.set(kind, visual);
  if (!availablePetKinds.includes(kind)) availablePetKinds = [...availablePetKinds, kind];
  return () => {
    if (creatorPets.get(kind) !== visual) return;
    creatorPets.delete(kind);
    availablePetKinds = availablePetKinds.filter(candidate => candidate !== kind);
  };
}

export function builtInPetGeometry(kind: PetKind): BuiltInPetKind {
  return kind === 'doro' ? 'doro' : 'little-vivi';
}

export function getCreatorPet(kind: PetKind): CreatorPetVisual | undefined {
  if (kind === 'little-vivi' || kind === 'doro') return undefined;
  return creatorPets.get(kind);
}

export function getPetKind(kind: PetKind) {
  const creator = getCreatorPet(kind);
  const geometry = PET_KINDS[builtInPetGeometry(kind)];
  // A Little Vivi-sized meeting gap leaves visible air between the smaller
  // cast actors. These reaches are measured from their own animated skin.
  const cast = kind === 'creator-lifequest-jingjing' ? castInteractionExtents.jingjing :
    kind === 'creator-lifequest-gugugaga' ? castInteractionExtents.gugugaga : undefined;
  return creator ? { ...geometry, ...cast, ...creator, expressionsBaseUrl: '' } : geometry;
}

export const PET_KINDS = {
  'little-vivi': {
    label: 'Little Vivi',
    // Posed 24 fps CSS-pixel extents at scale 1; see measureProfileExtents.mjs.
    profileFrontPx: 102.4545,
    profileBackPx: 77.5936,
    profileClipFrontPx: {
      idle: { right: 93.4116, left: 93.9001 },
      pet_chin: { right: 96.3868, left: 95.9032 },
      pet_head: { right: 96.5754, left: 96.971 },
      groom: { right: 101.4145, left: 107.3922 },
      look_around: { right: 85.0371, left: 84.4208 },
      // Contact-window maxima (24-40 nose, 20-56 other contacts); jump/roll: whole clip.
      social_nose_touch: { right: 108.2427, left: 109.2862 },
      social_sniff: { right: 117.7119, left: 119.6209 },
      social_cheek_rub: { right: 106.3679, left: 106.3492 },
      social_receive: { right: 89.1326, left: 86.4476 },
      social_groom_other: { right: 114.6533, left: 115.2416 },
      social_startle_jump: { right: 104.0855, left: 104.6459 },
      social_play_roll: { right: 196.7071, left: 182.9995 },
    },
    sleepProfileFrontPx: { right: 113.4187, left: 106.7391 },
    sleepQuarterPx: {
      right: { front: 86.8884, back: 94.727 },
      left: { front: 114.5883, back: 99.0899 },
    },
    glbUrl: '/pets/little-vivi/LittleVivi.glb',
    clipsManifest: viviClips,
    expressions: viviExpressions,
    expressionsBaseUrl: '/pets/little-vivi/expressions/',
    faceMaterialName: 'tripo_mat_09a8b5b3',
  },
  doro: {
    label: 'Doro',
    // Posed 24 fps CSS-pixel extents at scale 1; see measureProfileExtents.mjs.
    profileFrontPx: 111.3888,
    profileBackPx: 65.8737,
    profileClipFrontPx: {
      idle: { right: 104.7163, left: 104.3614 },
      pet_chin: { right: 99.2476, left: 93.9275 },
      pet_head: { right: 106.9815, left: 107.2032 },
      groom: { right: 112.5151, left: 110.9936 },
      look_around: { right: 96.2894, left: 99.9945 },
      // Contact-window maxima (24-40 nose, 20-56 other contacts); jump/roll: whole clip.
      social_nose_touch: { right: 124.1763, left: 125.9487 },
      social_sniff: { right: 134.466, left: 132.3228 },
      social_cheek_rub: { right: 120.2404, left: 120.2631 },
      social_receive: { right: 103.4466, left: 104.5092 },
      social_groom_other: { right: 119.4597, left: 124.9284 },
      social_startle_jump: { right: 113.6754, left: 112.5991 },
      social_play_roll: { right: 165.8608, left: 151.3575 },
    },
    sleepProfileFrontPx: { right: 118.1567, left: 111.9604 },
    sleepQuarterPx: {
      right: { front: 102.3211, back: 67.1357 },
      left: { front: 101.3763, back: 66.7277 },
    },
    glbUrl: '/pets/doro/Doro.glb',
    clipsManifest: doroClips,
    expressions: doroExpressions,
    expressionsBaseUrl: '/pets/doro/expressions/',
    faceMaterialName: 'DR_Face',
  },
} as const;
