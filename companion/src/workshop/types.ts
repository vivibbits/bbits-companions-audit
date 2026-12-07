import type * as THREE from 'three';

export type WorkshopCategory = 'toy' | 'furniture' | 'prop' | 'lure' | 'gag';
export type WorkshopSurface = 'taskbar_floor' | 'cursor_lure' | 'wall_edge' | 'free_float';
export type WorkshopApproachMode = 'walk_to' | 'jump_arc' | 'chase_moving' | 'cursor_follow';
export type WorkshopVfxType =
  | 'sparkles'
  | 'hearts'
  | 'zzz'
  | 'music_notes'
  | 'bonk_stars'
  | 'splash';

export type UniversalPetVerb =
  | 'pet_sit'
  | 'pet_sleep'
  | 'pet_hide_peek'
  | 'pet_bat'
  | 'pet_pounce'
  | 'pet_press'
  | 'pet_dance'
  | 'pet_bonked'
  | 'pet_carry'
  | 'pet_push'
  | 'pet_eat_sniff'
  | 'pet_admire';

export interface WorkshopInteractionSlot {
  id: string;
  label: string;
  socket: string;
  lookAtSocket?: string | null;
  approachMode: WorkshopApproachMode;
  attachToSocket: boolean;
  petVerb: UniversalPetVerb | string;
  itemClip?: string | null;
  vfxSocket?: string | null;
  vfxType?: WorkshopVfxType | null;
  durationRange: [number, number];
  priorityWeight: number;
  cooldownSeconds?: number;
  moodDelta?: {
    happiness?: number;
    energy?: number;
  };
}

export interface WorkshopCharacterOverride {
  preferredInteraction?: string;
  priorityMultiplier?: number;
  overridePetVerb?: string;
  overrideSfx?: string;
}

export interface PetWorkshopItemManifest {
  schemaVersion: '1.0';
  id: string;
  name: string;
  category: WorkshopCategory;
  tags: string[];
  placement: {
    surface: WorkshopSurface;
    draggable: boolean;
    throwable: boolean;
    carryPetsWhenDragged: boolean;
    defaultScale: number;
  };
  physics: {
    mass: number;
    bounciness: number;
    friction: number;
    rollRadius?: number;
    squashOnImpact: boolean;
    wobbleOnPetInteract: boolean;
    hitSparkles: boolean;
  };
  animations: {
    onIdle?: string | null;
    onInteractStart?: string | null;
    onInteractLoop?: string | null;
    onInteractEnd?: string | null;
    onImpact?: string | null;
    onMove?: string | null;
    moveReferenceSpeed?: number;
  };
  sfx: {
    onImpact?: string | null;
    onInteractStart?: string | null;
    onInteractLoop?: string | null;
  };
  sockets?: string[];
  interactions: WorkshopInteractionSlot[];
  characterOverrides?: Record<string, WorkshopCharacterOverride>;
}

export interface WorkshopNodeIndex {
  sockets: Map<string, THREE.Object3D>;
  colliders: Map<string, THREE.Object3D>;
  wheels: THREE.Object3D[];
  springs: THREE.Object3D[];
  glows: THREE.Object3D[];
  hinges: THREE.Object3D[];
}

export interface WorkshopValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  triangleCount: number;
  maxTextureSize: number;
  animatedNodeCount: number;
  pivotNormalized: boolean;
}

export interface WorkshopLoadedAsset {
  manifest: PetWorkshopItemManifest;
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  nodes: WorkshopNodeIndex;
  bounds: THREE.Box3;
  size: THREE.Vector3;
  validation: WorkshopValidationResult;
  customSfxBlobs?: Map<string, string>;
  iconUrl?: string;
}
