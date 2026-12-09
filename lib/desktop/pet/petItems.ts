import { modelBalanceSupports, modelToySupports, noFurnitureSupport, type ModelSupport } from './modelSupportProfiles';
import type { PetWorkshopItemManifest } from './workshop/types';

import { TASK_DESK_PROP_MODEL, TASK_DESK_PROP_ICON } from './taskDeskPropModel';

/** Unity definition ids are the stable inventory keys; desktop legacy toys are separate. */
export type WearSlot = 'head' | 'neck' | 'body' | 'held';
export type PropBehaviour = 'perch' | 'tunnel' | 'sniff' | 'pose' | 'admire' | 'camera';
export interface ToyTuning {
  size: number;
  restitution: number;
  minBounceSpeed: number;
  friction: number;
  spin: 'roll' | 'rock';
  anchor: readonly [number, number];
  /** Per-item play style hint forwarded to the brain; absent for legacy toys. */
  play?: 'dribble' | 'nudge';
  /** Number of bats/nudges for yarn-family toys; absent uses legacy default (5). */
  bats?: number;
}
export interface PetItem {
  id: string;
  displayName: string;
  group: 'toy' | 'place' | 'wear';
  behaviour: 'yarn' | 'feather' | 'treat' | PropBehaviour | WearSlot;
  glb: string;
  icon: string;
  /** Authored spawn multiplier for newly placed desktop copies. */
  defaultSize?: number;
  toy?: ToyTuning;
  workshopManifest?: PetWorkshopItemManifest;
  /** Conservative model-unit bounds while I1's measured manifest is unavailable. */
  bounds?: readonly [number, number, number];
  weight?: number;
  /**
   * A flat top other ITEMS can rest on (model units: top Y, half-width along X about the centre).
   * Measured from the GLB by ray cast (G:\lq-scratch\pet-mode\items\i5\measureSurfaces.mjs).
   * `petSurface` (where a dropped PET can land) sits beside this field; an item may have either.
   */
  surface?: ItemSurface;
  /**
   * Where a pet dropped by the owner can land (model units: top Y at the centre line, half-width along X).
   * Measured from the GLB by ray cast (G:\lq-scratch\pet-mode\items\i5b\measurePetSurfaces.mjs). Separate from
   * `surface`: the arch crest takes a pet but nothing stacks there.
   */
  petSurface?: ItemSurface;
  /** Small enough to be put on a surface. Fits when `footprint` <= 2 * surface.halfWidth. */
  stackable?: true;
  /** Model-unit X width of the base (items.json bbox X). Static so saves sanitize the same before the manifest loads. */
  footprint?: number;
  /** Food (N1): eaten like the fish treat; how filling it is and the fun reaction afterwards. */
  food?: FoodSpec;
  platforms?: readonly ('desktop' | 'unity')[];
  platformNote?: string | null;
}
/** What a pet does right after finishing a food (existing clips and fx only). */
export type FoodEffect = 'none' | 'sparkle_hop' | 'contented_sit' | 'zoomies' | 'sleepy' | 'hearts_hop' | 'jiggle';
export interface FoodSpec {
  /** Fullness added (0..1 scale) when Needs is on. */
  fullness: number;
  /** Energy added (may be negative) when Needs is on. */
  energy?: number;
  effect: FoodEffect;
  /** Rendered toy box at scale 1 (px). Square: the item snapshot is square and sits the food on its bottom edge. */
  size: readonly [number, number];
}
/** The fish treat's food entry (it keeps its legacy item id and its 10-minute cooldown). */
export const FISH_TREAT_FOOD: FoodSpec = Object.freeze({ fullness: .25, effect: 'none', size: [64, 44] as const });
export type ItemSurface = ModelSupport;
const yarn: ToyTuning = { size: 70, restitution: .45, minBounceSpeed: 140, friction: 2.2, spin: 'roll', anchor: [.5, .5] };
function item(short: string, displayName: string, group: PetItem['group'], behaviour: PetItem['behaviour'], extra: Partial<PetItem> = {}): PetItem {
  const id = `vivi-pet-${short}`;
  return { id, displayName, group, behaviour, glb: `/pets/items/${id}/model.glb`, icon: `/pets/items/${id}/icon.png`, ...extra };
}
function workshopToy(id: string, displayName: string, behaviour: 'yarn' | 'feather', toy: ToyTuning, icon = ''): PetItem {
  return { id: `workshop-${id}`, displayName, group: 'toy', behaviour, glb: `/pets/workshop/models/${id}.glb`, icon, toy };
}
function workshopPlace(id: string, displayName: string, behaviour: PropBehaviour, extra: Partial<PetItem>): PetItem {
  return { id: `workshop-${id}`, displayName, group: 'place', behaviour, glb: `/pets/workshop/models/${id}.glb`, icon: '', ...extra };
}
function workshopWear(id: string, displayName: string, behaviour: WearSlot): PetItem {
  return { id: `workshop-${id}`, displayName, group: 'wear', behaviour, glb: `/pets/workshop/models/${id}.glb`, icon: `/pets/workshop/icons/${id}.png` };
}
export const DEV_USAGE_BLOOM_ID = 'workshop-usage_bloom_dev';
const DEV_USAGE_BLOOM: PetItem = {
  id: DEV_USAGE_BLOOM_ID, displayName: 'Usage Bloom (Dev)', group: 'place', behaviour: 'admire',
  glb: '/api/dev/usage-bloom-model', icon: '', bounds: [1.45, .99, .86],
  defaultSize: 1.25, platforms: ['desktop'], stackable: true, footprint: 1.45,
};
export const isUsageBloomPropId = (id: string | undefined) => process.env.NODE_ENV === 'development' && baseItemId(id) === DEV_USAGE_BLOOM_ID;
export const DEV_TASK_DESK_ID = 'dev-task-desk';
const DEV_TASK_DESK: PetItem = {
  id: DEV_TASK_DESK_ID, displayName: 'Task Desk', group: 'place', behaviour: 'admire',
  glb: TASK_DESK_PROP_MODEL, icon: TASK_DESK_PROP_ICON, bounds: [1.4, 1.2, .65],
  platforms: ['desktop'],
};
export const PET_ITEMS: readonly PetItem[] = [
  {
    "id": "desk-yarn",
    "displayName": "Yarn ball",
    "group": "toy",
    "behaviour": "yarn",
    "glb": "/pets/little-vivi/toys/Yarn.glb",
    "icon": "",
    "toy": {
      "size": 70,
      "restitution": 0.45,
      "minBounceSpeed": 140,
      "friction": 2.2,
      "spin": "roll",
      "anchor": [
        0.5,
        0.5
      ]
    }
  },
  {
    "id": "desk-fish-treat",
    "displayName": "Fish treat",
    "group": "toy",
    "behaviour": "treat",
    "glb": "/pets/little-vivi/toys/FishTreat.glb",
    "icon": ""
  },
  {
    "id": "vivi-pet-peach-fetch-ball",
    "displayName": "Peach fetch ball",
    "group": "toy",
    "behaviour": "yarn",
    "glb": "/pets/items/vivi-pet-peach-fetch-ball/model.glb",
    "icon": "/pets/items/vivi-pet-peach-fetch-ball/icon.png",
    "toy": {
      "size": 56,
      "restitution": 0.3,
      "minBounceSpeed": 140,
      "friction": 2.2,
      "spin": "roll",
      "anchor": [
        0.5,
        0.5
      ],
      "play": "dribble",
      "bats": 8
    }
  },
  {
    "id": "vivi-pet-mushroom-hop-perch",
    "displayName": "Mushroom hop perch",
    "group": "place",
    "behaviour": "perch",
    "glb": "/pets/items/vivi-pet-mushroom-hop-perch/model.glb",
    "icon": "/pets/items/vivi-pet-mushroom-hop-perch/icon.png",
    "bounds": [
      1.4,
      0.8,
      1.2
    ],
    "weight": 1.2,
    "surface": {
      "topY": 0.8422,
      "halfWidth": 0.39
    },
    "petSurface": {
      "topY": 0.8422,
      "halfWidth": 0.42
    }
  },
  {
    "id": "vivi-pet-quilt-play-tunnel",
    "displayName": "Quilt play tunnel",
    "group": "place",
    "behaviour": "tunnel",
    "glb": "/pets/items/vivi-pet-quilt-play-tunnel/model.glb",
    "icon": "/pets/items/vivi-pet-quilt-play-tunnel/icon.png",
    "bounds": [
      1.8767,
      1.4736,
      1.5638
    ],
    "weight": 1.3,
    "surface": {
      "topY": 1.441,
      "halfWidth": 0.88
    },
    "petSurface": {
      "topY": 1.441,
      "halfWidth": 0.88
    }
  },
  {
    "id": "vivi-pet-clover-neckerchief",
    "displayName": "Clover neckerchief",
    "group": "wear",
    "behaviour": "neck",
    "glb": "/pets/items/vivi-pet-clover-neckerchief/model.glb",
    "icon": "/pets/items/vivi-pet-clover-neckerchief/icon.png"
  },
  {
    "id": "vivi-pet-strawberry-satchel",
    "displayName": "Strawberry satchel",
    "group": "wear",
    "behaviour": "body",
    "glb": "/pets/items/vivi-pet-strawberry-satchel/model.glb",
    "icon": "/pets/items/vivi-pet-strawberry-satchel/icon.png"
  },
  {
    "id": "workshop-orange_ball",
    "displayName": "Mikan",
    "group": "toy",
    "behaviour": "yarn",
    "glb": "/pets/workshop/models/orange_ball.glb",
    "icon": "",
    "toy": {
      "size": 64,
      "restitution": 0.72,
      "minBounceSpeed": 120,
      "friction": 1.4,
      "spin": "roll",
      "anchor": [
        0.5,
        0.5
      ],
      "play": "dribble",
      "bats": 8
    }
  },
  {
    "id": "workshop-yarn_ball",
    "displayName": "Pastel Yarn Sphere",
    "group": "toy",
    "behaviour": "yarn",
    "glb": "/pets/workshop/models/yarn_ball.glb",
    "icon": "",
    "toy": {
      "size": 68,
      "restitution": 0.48,
      "minBounceSpeed": 140,
      "friction": 2,
      "spin": "roll",
      "anchor": [
        0.5,
        0.5
      ],
      "play": "dribble",
      "bats": 6
    }
  },
  {
    "id": "workshop-feather_wand",
    "displayName": "Feather Teaser Wand",
    "group": "toy",
    "behaviour": "feather",
    "glb": "/pets/workshop/models/feather_wand.glb",
    "icon": "",
    "toy": {
      "size": 160,
      "restitution": 0.45,
      "minBounceSpeed": 140,
      "friction": 2.2,
      "spin": "roll",
      "anchor": [
        0.5,
        0.32
      ]
    }
  },
  {
    "id": "workshop-flopping_fish",
    "displayName": "Flopping Fish Toy",
    "group": "toy",
    "behaviour": "yarn",
    "glb": "/pets/workshop/models/flopping_fish.glb",
    "icon": "",
    "toy": {
      "size": 74,
      "restitution": 0.55,
      "minBounceSpeed": 140,
      "friction": 1.8,
      "spin": "rock",
      "anchor": [
        0.5,
        0.5
      ],
      "play": "nudge",
      "bats": 6
    }
  },
  {
    "id": "workshop-rubber_chicken",
    "displayName": "Screaming Rubber Chicken",
    "group": "toy",
    "behaviour": "yarn",
    "glb": "/pets/workshop/models/rubber_chicken.glb",
    "icon": "",
    "toy": {
      "size": 78,
      "restitution": 0.6,
      "minBounceSpeed": 140,
      "friction": 1.9,
      "spin": "rock",
      "anchor": [
        0.5,
        0.5
      ],
      "play": "nudge",
      "bats": 5
    }
  },
  {
    "id": "workshop-rubber_duck",
    "displayName": "Squeaky Rubber Duck",
    "group": "toy",
    "behaviour": "yarn",
    "glb": "/pets/workshop/models/rubber_duck.glb",
    "icon": "",
    "toy": {
      "size": 64,
      "restitution": 0.62,
      "minBounceSpeed": 140,
      "friction": 1.7,
      "spin": "rock",
      "anchor": [
        0.5,
        0.5
      ],
      "play": "nudge",
      "bats": 6
    }
  },
  {
    "id": "workshop-cat_tree",
    "displayName": "Cozy Pastel Cat Tree",
    "group": "place",
    "behaviour": "perch",
    "glb": "/pets/workshop/models/cat_tree.glb",
    "icon": "",
    "bounds": [
      1.16,
      1.351,
      1
    ],
    "weight": 1.5,
    "surface": {
      "topY": 1.27,
      "halfWidth": 0.45
    },
    "petSurface": {
      "topY": 1.27,
      "halfWidth": 0.56
    }
  },
  {
    "id": "workshop-cardboard_box",
    "displayName": "Cardboard Peek Box",
    "group": "place",
    "behaviour": "tunnel",
    "glb": "/pets/workshop/models/cardboard_box.glb",
    "icon": "",
    "bounds": [
      1.84,
      1.16,
      1.32
    ],
    "weight": 1.4,
    "petSurface": {
      "topY": 0.18,
      "halfWidth": 0.46
    }
  },
  {
    "id": "workshop-giant_keycap",
    "displayName": "Keyboard Fidget Keycap",
    "group": "place",
    "behaviour": "perch",
    "glb": "/pets/workshop/models/giant_keycap.glb",
    "icon": "",
    "bounds": [
      0.94,
      0.957,
      1.112
    ],
    "weight": 1,
    "surface": {
      "topY": 0.92,
      "halfWidth": 0.36
    },
    "petSurface": {
      "topY": 0.92,
      "halfWidth": 0.38
    },
    "stackable": true,
    "footprint": 0.94
  },
  {
    "id": "workshop-mini_shopping_cart",
    "displayName": "Mini Shopping Cart",
    "group": "place",
    "behaviour": "perch",
    "glb": "/pets/workshop/models/mini_shopping_cart.glb",
    "icon": "",
    "bounds": [
      1.22,
      1.12,
      1.12
    ],
    "weight": 1.3,
    "petSurface": {
      "topY": 0.56,
      "halfWidth": 0.36
    }
  },
  {
    "id": "workshop-retro_boombox",
    "displayName": "Retro Boombox",
    "group": "place",
    "behaviour": "admire",
    "glb": "/pets/workshop/models/retro_boombox.glb",
    "icon": "/pets/workshop/icons/retro_boombox.png",
    "bounds": [
      1.132,
      1.376,
      0.735
    ],
    "weight": 1.2,
    "stackable": true,
    "footprint": 1.132,
    "surface": {
      "topY": 1.1,
      "halfWidth": 0.58,
      "halfDepth": 0.26
    },
    "petSurface": {
      "topY": 1.1,
      "halfWidth": 0.58
    }
  },
  {
    "id": "workshop-traffic_cone",
    "displayName": "Traffic Cone",
    "group": "place",
    "behaviour": "admire",
    "glb": "/pets/workshop/models/traffic_cone.glb",
    "icon": "",
    "bounds": [
      0.91,
      1.275,
      0.91
    ],
    "weight": 0.9,
    "stackable": true,
    "footprint": 0.91
  },
  {
    "id": "workshop-xmas_tree",
    "displayName": "Holiday Tree (Cozy Felt)",
    "group": "place",
    "behaviour": "admire",
    "glb": "/pets/workshop/models/xmas_tree.glb",
    "icon": "/pets/workshop/icons/xmas_tree.png",
    "bounds": [
      0.753,
      1.262,
      0.788
    ],
    "weight": 1.4
  },
  {
    "id": "workshop-xmas_tree_2",
    "displayName": "Holiday Tree (Pastel Snow)",
    "group": "place",
    "behaviour": "admire",
    "glb": "/pets/workshop/models/xmas_tree_2.glb",
    "icon": "/pets/workshop/icons/xmas_tree_2.png",
    "bounds": [
      0.765,
      1.261,
      0.744
    ],
    "weight": 1.4
  },
  {
    "id": "workshop-xmas_tree_felt",
    "displayName": "DIY Felt Holiday Tree",
    "group": "place",
    "behaviour": "admire",
    "glb": "/pets/workshop/models/xmas_tree_felt.glb",
    "icon": "/pets/workshop/icons/xmas_tree_felt.png",
    "bounds": [
      0.745,
      1.326,
      0.749
    ],
    "weight": 1.4
  },
  {
    "id": "workshop-xmas_tree_snow",
    "displayName": "DIY Snowy Holiday Tree",
    "group": "place",
    "behaviour": "admire",
    "glb": "/pets/workshop/models/xmas_tree_snow.glb",
    "icon": "/pets/workshop/icons/xmas_tree_snow.png",
    "bounds": [
      0.786,
      1.326,
      0.819
    ],
    "weight": 1.4
  },
  {
    "id": "workshop-xmas_tree_pine",
    "displayName": "DIY Lush Pine Tree",
    "group": "place",
    "behaviour": "admire",
    "glb": "/pets/workshop/models/xmas_tree_pine.glb",
    "icon": "/pets/workshop/icons/xmas_tree_pine.png",
    "bounds": [
      0.742,
      1.331,
      0.75
    ],
    "weight": 1.4
  },
  {
    "id": "workshop-newyear_table",
    "displayName": "New Year Kotatsu Table",
    "group": "place",
    "behaviour": "perch",
    "glb": "/pets/workshop/models/newyear_table.glb",
    "icon": "/pets/workshop/icons/newyear_table.png",
    "bounds": [
      1.394,
      0.846,
      0.998
    ],
    "weight": 1.5,
    "surface": {
      "topY": 0.5,
      "halfWidth": 0.175,
      "halfDepth": 0.38,
      "centerX": 0.115
    },
    "petSurface": {
      "topY": 0.5,
      "halfWidth": 0.3
    }
  },
  {
    "id": "workshop-xmas_gift_box",
    "displayName": "Gift Box Popper",
    "group": "toy",
    "behaviour": "yarn",
    "glb": "/pets/workshop/models/xmas_gift_box.glb",
    "icon": "/pets/workshop/icons/xmas_gift_box.png",
    "toy": {
      "size": 108,
      "restitution": 0.56,
      "minBounceSpeed": 140,
      "friction": 1.8,
      "spin": "rock",
      "anchor": [
        0.5,
        0.5
      ],
      "play": "nudge",
      "bats": 6
    }
  },
  {
    "id": "workshop-newyear_popper",
    "displayName": "Celebration Party Popper",
    "group": "toy",
    "behaviour": "yarn",
    "glb": "/pets/workshop/models/newyear_popper.glb",
    "icon": "/pets/workshop/icons/newyear_popper.png",
    "toy": {
      "size": 100,
      "restitution": 0.58,
      "minBounceSpeed": 140,
      "friction": 1.8,
      "spin": "rock",
      "anchor": [
        0.5,
        0.5
      ],
      "play": "nudge",
      "bats": 5
    }
  },
  {
    "id": "workshop-santa_hat",
    "displayName": "Classic Santa Hat",
    "group": "wear",
    "behaviour": "head",
    "glb": "/pets/workshop/models/santa_hat.glb",
    "icon": "/pets/workshop/icons/santa_hat.png"
  },
  {
    "id": "workshop-orange_hat",
    "displayName": "Holiday Mikan Hat",
    "group": "wear",
    "behaviour": "head",
    "glb": "/pets/workshop/models/orange_hat.glb",
    "icon": "/pets/workshop/icons/orange_hat.png"
  },
  {
    "id": "workshop-party_hat",
    "displayName": "Celebration Party Hat",
    "group": "wear",
    "behaviour": "head",
    "glb": "/pets/workshop/models/party_hat.glb",
    "icon": "/pets/workshop/icons/party_hat.png"
  },
  {
    "id": "workshop-cozy_beanie",
    "displayName": "Winter Cozy Beanie",
    "group": "wear",
    "behaviour": "head",
    "glb": "/pets/workshop/models/cozy_beanie.glb",
    "icon": "/pets/workshop/icons/cozy_beanie.png"
  }
];
/** N1 foods: kept beside the Unity-id registry (they are desk-only, not inventory items). */
export const PET_FOODS: readonly PetItem[] = [
  {
    "id": "vivi-pet-food-cake",
    "displayName": "Strawberry cake",
    "group": "toy",
    "behaviour": "treat",
    "glb": "/pets/items/vivi-pet-food-cake/model.glb",
    "icon": "/pets/items/vivi-pet-food-cake/icon.png",
    "food": {
      "fullness": 0.3,
      "effect": "sparkle_hop",
      "size": [
        58,
        58
      ]
    }
  },
  {
    "id": "vivi-pet-food-milk",
    "displayName": "Milk bottle",
    "group": "toy",
    "behaviour": "treat",
    "glb": "/pets/items/vivi-pet-food-milk/model.glb",
    "icon": "/pets/items/vivi-pet-food-milk/icon.png",
    "food": {
      "fullness": 0.2,
      "energy": 0.15,
      "effect": "contented_sit",
      "size": [
        64,
        64
      ]
    }
  },
  {
    "id": "vivi-pet-food-cookie",
    "displayName": "Choco cookie",
    "group": "toy",
    "behaviour": "treat",
    "glb": "/pets/items/vivi-pet-food-cookie/model.glb",
    "icon": "/pets/items/vivi-pet-food-cookie/icon.png",
    "food": {
      "fullness": 0.15,
      "effect": "zoomies",
      "size": [
        52,
        52
      ]
    }
  },
  {
    "id": "vivi-pet-food-onigiri",
    "displayName": "Onigiri",
    "group": "toy",
    "behaviour": "treat",
    "glb": "/pets/items/vivi-pet-food-onigiri/model.glb",
    "icon": "/pets/items/vivi-pet-food-onigiri/icon.png",
    "food": {
      "fullness": 0.55,
      "effect": "sleepy",
      "size": [
        56,
        56
      ]
    }
  },
  {
    "id": "vivi-pet-food-strawberry",
    "displayName": "Strawberry",
    "group": "toy",
    "behaviour": "treat",
    "glb": "/pets/items/vivi-pet-food-strawberry/model.glb",
    "icon": "/pets/items/vivi-pet-food-strawberry/icon.png",
    "food": {
      "fullness": 0.12,
      "effect": "hearts_hop",
      "size": [
        48,
        48
      ]
    }
  },
  {
    "id": "vivi-pet-food-pudding",
    "displayName": "Caramel pudding",
    "group": "toy",
    "behaviour": "treat",
    "glb": "/pets/items/vivi-pet-food-pudding/model.glb",
    "icon": "/pets/items/vivi-pet-food-pudding/icon.png",
    "food": {
      "fullness": 0.2,
      "effect": "jiggle",
      "size": [
        56,
        56
      ]
    }
  }
];
const extraItems: PetItem[] = [];
/** Tests only: registers a fake item (e.g. a wide table) so the generic stacking rules can be exercised. */
export function registerPetItemForTests(item: PetItem): () => void {
  extraItems.push(item);
  return () => { const i = extraItems.indexOf(item); if (i >= 0) extraItems.splice(i, 1); };
}
/** Wearable compatibility for the selected companion. */
export function canWearPetItem(kind: string, id: string | undefined): boolean {
  return baseItemId(id) !== 'vivi-pet-strawberry-satchel' ||
    (kind !== 'creator-lifequest-vivi' && kind !== 'creator-lifequest-jingjing');
}

/** Strips `#2`, `#3` instance suffixes so multi-placed items share the same catalog definition. */
export function baseItemId(id: string | null | undefined): string {
  if (!id) return '';
  const hash = id.indexOf('#');
  return hash >= 0 ? id.slice(0, hash) : id;
}
/** True for placed prop ids (both legacy `vivi-pet-*` and Workshop `workshop-*` items). */
export function isPlacePropId(id: string | null | undefined): boolean {
  return Boolean(id && (id.startsWith('vivi-pet-') || id.startsWith('workshop-')));
}
/** True for open-top cardboard box props where pets jump IN from above instead of running through walls. */
export function isBoxPropId(id: string | null | undefined): boolean {
  return baseItemId(id) === 'workshop-cardboard_box';
}
/** True for the mechanical fidget keycap prop (supports click-to-press, switch sounds, and cap/switch colors). */
export function isKeycapPropId(id: string | null | undefined): boolean {
  return baseItemId(id) === 'workshop-giant_keycap';
}
/** True for the mini shopping cart prop (supports side-facing rotation, wheel driving, and carrying pets). */
export function isCartPropId(id: string | null | undefined): boolean {
  return baseItemId(id) === 'workshop-mini_shopping_cart';
}
/** True for traffic cone props (can be bumped by a moving cart). */
export function isConePropId(id: string | null | undefined): boolean {
  return baseItemId(id) === 'workshop-traffic_cone';
}
/** True for retro boombox radio player props (controls shared desktop background music). */
export function isBoomboxPropId(id: string | null | undefined): boolean {
  return baseItemId(id) === 'workshop-retro_boombox';
}
/** True for the 3 freely decoratable DIY holiday trees. */
export function isDecoratableTreePropId(id: string | null | undefined): boolean {
  const key = baseItemId(id);
  return (
    key === 'workshop-xmas_tree_felt' ||
    key === 'workshop-xmas_tree_snow' ||
    key === 'workshop-xmas_tree_pine'
  );
}
/** True for all 5 holiday trees (2 finished all-in-one + 3 DIY trees). */
export function isHolidayTreePropId(id: string | null | undefined): boolean {
  const key = baseItemId(id);
  return (
    key === 'workshop-xmas_tree' ||
    key === 'workshop-xmas_tree_2' ||
    isDecoratableTreePropId(key)
  );
}
/** True for wearables that support color and art customization (triangle scarf and head hats). */
export function isCustomizableWearId(id: string | null | undefined): boolean {
  const key = baseItemId(id);
  return key === 'vivi-pet-clover-neckerchief'
    || key === 'workshop-santa_hat'
    || key === 'workshop-orange_hat'
    || key === 'workshop-party_hat'
    || key === 'workshop-cozy_beanie';
}
export function nextPropInstanceId(baseId: string, existingIds: readonly string[]): string {
  if (!existingIds.includes(baseId)) return baseId;
  let n = 2;
  while (existingIds.includes(`${baseId}#${n}`)) n += 1;
  return `${baseId}#${n}`;
}
export function getPetItem(id: string | null | undefined): PetItem | undefined {
  const key = baseItemId(id);
  if (isUsageBloomPropId(key ?? undefined)) return DEV_USAGE_BLOOM;
  if (key === DEV_TASK_DESK_ID && process.env.NODE_ENV === 'development') return DEV_TASK_DESK;
  return PET_ITEMS.find((item) => item.id === key) ?? PET_FOODS.find((item) => item.id === key) ?? extraItems.find((item) => item.id === key);
}
/** Screen px per model unit at scale 1: the pet renderer's 28 deg camera at 3.05 m into a 240 px canvas (same as BED_PX_PER_METRE). */
export const ITEM_PX_PER_UNIT = 240 / (2 * 3.05 * Math.tan((14 * Math.PI) / 180));
/** Food data for a treat-kind toy: the item's own entry, or the fish treat for the legacy/null id. */
export function getFoodSpec(itemId: string | null | undefined): FoodSpec | undefined {
  if (!itemId || itemId === 'desk-fish-treat') return FISH_TREAT_FOOD;
  return getPetItem(itemId)?.food;
}
/** Only the fish treat has the 10-minute cooldown; the N1 foods can be put out any time. */
export function isFishTreat(itemId: string | null | undefined): boolean { return !itemId || itemId === 'desk-fish-treat'; }
/** The flat top an item offers to other items, or undefined. */
export function getItemSurface(id: string | null | undefined): ItemSurface | undefined {
  const item = getPetItem(id);
  return item && !noFurnitureSupport.has(item.id) ? item.surface : undefined;
}
/** Small-toy support can be smaller or at a different height than the furniture seating/stacking point. */
export function getItemToySupport(id: string | null | undefined): ItemSurface | undefined {
  const item = getPetItem(id);
  return item ? modelToySupports[item.id] ?? getItemSurface(id) : undefined;
}
/** The top a dropped pet can land on, or undefined. */
export function getItemPetSurface(id: string | null | undefined): ItemSurface | undefined {
  const item = getPetItem(id);
  return item ? modelBalanceSupports[item.id] ?? item.petSurface : undefined;
}
interface StackPose { id: string; size?: number; rotation?: number; rotationX?: number; rotationZ?: number }

/** Scaled half-width of a child's projected footprint, in item metres. */
export function stackFootprintHalfW(item: StackPose, relativeYaw = item.rotation ?? 0): number {
  const def = getPetItem(item.id);
  const a = relativeYaw * Math.PI / 180;
  const width = def?.footprint ?? def?.bounds?.[0] ?? 0;
  const depth = def?.bounds?.[2] ?? width;
  return (Math.abs(Math.cos(a)) * width + Math.abs(Math.sin(a)) * depth) * (item.size ?? 1) / 2;
}

/** x-offset room, in model metres at support size. Drop and reload must use the same rules. */
export function stackSupportRoom(item: StackPose, support: StackPose): number | null {
  const def = getPetItem(item.id);
  const surface = getItemSurface(support.id);
  if (!def?.stackable || !surface || item.id === support.id) return null;
  // A tilted platform isn't a flat landing surface for an upright prop.
  if ([item.rotationX, item.rotationZ, support.rotationX, support.rotationZ].some(a => Math.abs(a ?? 0) > .5)) return null;
  const supportSize = support.size ?? 1;
  const yaw = support.rotation ?? 0;
  const angle = yaw * Math.PI / 180;
  const relative = (item.rotation ?? 0) - (surface.halfDepth !== undefined ? yaw : 0);
  const spareX = surface.halfWidth - stackFootprintHalfW(item, relative) / supportSize;
  if (spareX < -1e-8) return null;
  if (surface.halfDepth === undefined) return Math.max(0, spareX); // legacy tops retain their authored 2D band
  const spareZ = surface.halfDepth - stackFootprintHalfW(item, relative + 90) / supportSize;
  if (spareZ < -1e-8) return null;
  const c = Math.abs(Math.cos(angle)); const s = Math.abs(Math.sin(angle));
  return Math.max(0, Math.min(c < 1e-8 ? Infinity : spareX / c, s < 1e-8 ? Infinity : spareZ / s));
}

export function itemFitsOnSurface(itemId: string, supportId: string): boolean {
  return stackSupportRoom({ id: itemId }, { id: supportId }) !== null;
}
/** Test mode: shared inventory projection plugs in here later (DESKTOP-UNITY-ITEM-BRIDGE-HANDOFF). */
export function getAvailablePetItems(): readonly PetItem[] { return extraItems.length ? [...PET_ITEMS, ...extraItems] : PET_ITEMS; }

export const PET_ITEM_PLATFORMS = ['desktop', 'unity'] as const;
export const PET_ITEM_CATALOG = [...PET_ITEMS, ...PET_FOODS].map((entry) => ({
  ...entry,
  food: entry.id === 'desk-fish-treat' ? FISH_TREAT_FOOD : entry.food,
  platforms: entry.platforms ?? PET_ITEM_PLATFORMS,
  platformNote: entry.platformNote ?? null,
}));

export function registerPetItem(entry: PetItem): () => void {
  const unregister = registerPetItemForTests(entry);
  const item = { ...entry, food: entry.food, platforms: ['desktop'] as const, platformNote: entry.platformNote ?? null };
  PET_ITEM_CATALOG.push(item);
  return () => {
    unregister();
    const index = PET_ITEM_CATALOG.indexOf(item);
    if (index >= 0) PET_ITEM_CATALOG.splice(index, 1);
  };
}

export function supportsPetItem(item: PetItem, platform: 'desktop' | 'unity'): boolean {
  return (item.platforms ?? PET_ITEM_PLATFORMS).includes(platform);
}
export interface ItemManifestEntry {
  displayName?: string;
  glb?: string;
  icon?: string;
  bboxMin: [number, number, number];
  bboxMax: [number, number, number];
  features?: Record<string, number | string | number[]>;
}
export interface ItemsManifest { version: number; items: Record<string, ItemManifestEntry> }
let manifest: ItemsManifest = { version: 1, items: {} };
let manifestPromise: Promise<ItemsManifest> | null = null;
export function getItemManifest(id: string): ItemManifestEntry | undefined { return manifest.items[baseItemId(id)]; }
export function loadItemsManifest(): Promise<ItemsManifest> {
  if (!manifestPromise) manifestPromise = (async () => {
    try {
      const manifestUrl = '/pets/items/items.json';
      const res = await fetch(manifestUrl);
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.items === 'object' && data.items) {
          // Hosted bundles scope asset requests; JSON still contains desktop asset paths.
          const assetPrefix = manifestUrl.slice(0, -('pets/items/items.json'.length + 1));
          if (assetPrefix) for (const entry of Object.values(data.items) as ItemManifestEntry[]) {
            for (const field of ['glb', 'icon'] as const) {
              const asset = entry?.[field];
              if (typeof asset === 'string' && asset.split('/')[1] === 'pets') entry[field] = assetPrefix + asset;
            }
          }
          manifest = data;
        }
      }
    } catch { /* Missing assets during parallel asset production are expected. */ }
    return manifest;
  })();
  return manifestPromise;
}
export function getToyTuning(kind: string, itemId?: string | null): ToyTuning {
  return getPetItem(itemId)?.toy ?? (kind === 'feather' ? { ...yarn, size: 130, anchor: [.36, .78] } : yarn);
}
/** Cursor/rotation origin in the snapshot. Moth snapshots use a front orthographic camera, 8% margin. */
export function getToyRenderAnchor(kind: string, itemId?: string | null): readonly [number, number] {
  if (itemId === 'vivi-pet-moth-teaser-wand') {
    const data = getItemManifest(itemId);
    const tip = data?.features?.lureTip;
    if (data && Array.isArray(tip) && tip.length >= 3 && tip.every(Number.isFinite)) {
      const size = Math.max(...data.bboxMax.map((v, i) => v - data.bboxMin[i]), .001) * 1.16;
      return [.5 + (tip[0] - (data.bboxMin[0] + data.bboxMax[0]) / 2) / size,
        .5 - (tip[1] - (data.bboxMin[1] + data.bboxMax[1]) / 2) / size];
    }
  }
  return getToyTuning(kind, itemId).anchor;
}
