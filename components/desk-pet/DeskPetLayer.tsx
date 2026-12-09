import { TaskAgentStage, useTaskAgentStage } from './TaskAgentStage';
import { isStagePetId, placeStagePets, stageRows, stageTaskEvidence } from '../../lib/desktop/pet/taskAgentStage';
import { TaskCompanionControls, TaskWorkSignal, taskCompanionCue, taskCompanionPhase, useTaskCompanionScene, type TaskCompanionMode } from './TaskCompanionScene';
import { UsageBloomPanel } from './UsageBloomPanel';
import type { UsageBloomDisplaySource } from '../../lib/desktop/pet/usageBloomProp';
import { bodyHitProps, toyBodyHitShape } from '../../lib/desktop/pet/bodyHitProfiles';
import { UsageBloomStyleControls } from './UsageBloomStyleControls';
import { CompanionMenuArt, type MenuArtKind } from './CompanionMenuArt';
import { PlacedItemsMenu, type PlacedItemRow } from './PlacedItemsMenu';
import { getRadioAppearance } from '../../lib/desktop/pet/radioAppearance';
import { RadioMobilePlayer } from './RadioMobilePlayer';
import { RadioAppearanceControls } from './RadioAppearanceControls';
import { RadioBladeControls } from './RadioBladeControls';
import { DeskPetProps, type PropsStageHandle } from './DeskPetProps';
import { MailboxToy, useMailboxToyScene, type MailboxToyOptions } from './MailboxToy';
import { ChevronRight, PawPrint, Timer, X } from 'lucide-react';
import { WorkshopToyCanvas } from './WorkshopLiveCanvas';
import { ThreadedToy, type ThreadedToyHandle } from './ThreadedToy';
import { toyThreadStyle } from '../../lib/desktop/pet/toyThreadArt';
import { baseItemId, canWearPetItem, DEV_TASK_DESK_ID, DEV_USAGE_BLOOM_ID, isUsageBloomPropId, getAvailablePetItems, getFoodSpec, getItemPetSurface, getPetItem, getToyRenderAnchor, isBoomboxPropId, isBoxPropId, isCartPropId, isCustomizableWearId, isDecoratableTreePropId, isHolidayTreePropId, isKeycapPropId, nextPropInstanceId, PET_FOODS, supportsPetItem, type PetItem, type WearSlot } from '../../lib/desktop/pet/petItems';
import { applyPetItemCustomization, migratePetInventory, savePetItemCustomization, unlockPetItem, usePetInventory, type PetItemCustomization } from '../../lib/desktop/pet/sharedInventory';
import { usePetMusicBridge } from '../../lib/desktop/pet/sharedMusic';
import { DeskPetInventoryMenu } from './DeskPetInventoryMenu';
import { DeskPetTreeDecorPanel } from './DeskPetTreeDecorPanel';
import { DeskPetTreeStudioWindow } from './DeskPetTreeStudioWindow';
import { DeskPetWearFitPanel } from './DeskPetWearFitPanel';
import { DeskPetWearStyleControls } from './DeskPetWearStyleControls';
import { DeskPetWorkshopWindow } from './DeskPetWorkshopWindow';
import { PlacedItemWorkshop, type PlacedItemTransform } from './PlacedItemWorkshop';
import { PlacedItemYawPreview } from './PlacedItemYawPreview';
import { PlacedItemLiveYaw } from './PlacedItemLiveYaw';
import {
  advanceBackgroundMusic,
  getDesktopAudioState,
  hydrateDesktopAudioState,
  pauseBackgroundMusic,
  playBackgroundMusic,
  previousBackgroundMusic,
  readDesktopAudioSettings,
  saveBackgroundMusic,
  stopBackgroundMusic,
  subscribeDesktopAudio,
  updateDesktopAudioSettings,
  type DesktopAudioSettings,
  type DesktopAudioState,
} from '../../lib/desktop/desktopAudio';
import {
  DEFAULT_KEYCAP_CAP_COLOR,
  DEFAULT_KEYCAP_SOUND_PROFILE,
  DEFAULT_KEYCAP_SWITCH_COLOR,
  KEYCAP_CAP_COLOR_PRESETS,
  KEYCAP_SOUND_PROFILES,
  KEYCAP_SWITCH_COLOR_PRESETS,
  playKeycapSound,
  preloadKeycapProfile,
  type KeycapSoundProfileId,
} from '../../lib/desktop/pet/keycapAudio';
// N1: energy and hunger (the brain steps them; the layer restores, saves and shares).
import { clamp01, foodShare, needsEnabled, restoreNeeds, shareTargets } from '../../lib/desktop/pet/petNeeds';
import { getPropDimensions, layoutProps, placeNewProp, removeProp, setPropHovering, settleProps, type PetPropInput } from '../../lib/desktop/pet/placedProps';
import { perchSpot } from '../../lib/desktop/pet/propPlay';
import type { PetPreviewOptions } from '../../lib/desktop/pet/petPreview';
import React from 'react';
import { createSocialState, socialSnapshot, stepPetSocial, type SocialPlayKind } from '../../lib/desktop/pet/petSocial';
import { DeskPetActor, createPetActor, paintPetActor, actorZ, type PetActor } from './DeskPetActor';
import { CallCursorBadge, type CallCursorBadgeHandle } from './CallCursorBadge';
import type { CallBadgeEvent } from '../../lib/desktop/pet/callBadge';
import { getAvailablePetKinds, getPetKind, type PetKind } from '../../lib/desktop/pet/petKinds';
import {
  CLIP_DURATIONS_SEC,
  getCatDimensions,
  petIgnoresFood,
  stepPetBrain,
  type OrbRectInput,
  type PetClipName,
  type PetModeState,
  type PetYawMode,
} from '../../lib/desktop/pet/petBrain';
import { monitorAt, nearestWorkArea, type WorkAreaRect, type WindowRect } from '../../lib/desktop/pet/perch';
import {
  PET_CANVAS_ANCHOR, PET_CANVAS_H, PET_CANVAS_W,
  type PetRendererMetrics,
} from '../../lib/desktop/pet/petRenderer';
import {
  BOX_LABEL_COLOR_PRESETS,
  BOX_TEXTURE_PRESETS,
  canUseTreat,
  formatTreatCooldown,
  getTreatCooldownRemainingMs,
  MAX_DESK_PET_SCALE,
  MAX_DESK_PETS,
  newDeskPetEntry,
  MIN_DESK_PET_SCALE,
  MIN_OBJECT_SIZE,
  MAX_OBJECT_SIZE,
  clampObjectSize,
  getPetItemSpawnSize,
  getDevItemSizeDefault,
  saveDevItemSizeDefault,
  normalizePropRotation,
  MIN_TOY_SIZE,
  MAX_TOY_SIZE,
  MIN_BRIGHTNESS,
  MAX_BRIGHTNESS,
  clampWearArtScale,
  DEFAULT_WEAR_ART_SCALE,
  sanitizeWearCustomText,
  tryConsumeTreat,
  useDeskPetSettings,
  type BoxTextureId,
  type PlacedProp,
  type WearStyle,
} from '../../lib/desktop/pet/settings';
import { createTauriPetSignals, type CursorPoint, type PetSignals } from '../../lib/desktop/pet/signals';
import {
  applyToyReaction,
  createInitialToyState,
  getToyDimensions,
  selectToy,
  stepToy,
  toPetToyInput,
  type ToyKind,
  type ToyOutput,
  type ToyPointerInput,
  type ToyState,
} from '../../lib/desktop/pet/toys';
import {
  getFallbackToySnapshots,
  loadToySnapshot,
  type RenderableToyKind,
} from '../../lib/desktop/pet/toySnapshots';
import {
  BED_KINDS,
  BED_SPECS,
  bedInstanceId,
  getBedDimensions,
  placeNewBed,
  settleBedOnFloor,
  toPetBedInputs,
  type BedKind,
  type PlacedBed,
} from '../../lib/desktop/pet/beds';
import { bedSnapshotKey, getFallbackBedSnapshots, loadBedSnapshot, retryBedSnapshot, type BedSnapshot } from '../../lib/desktop/pet/bedSnapshots';
import { loadPropSnapshot } from '../../lib/desktop/pet/propSnapshots';
// SFX1: pet sound effects (sound only; nothing in it feeds back into behaviour).
import { createDeskPetSounds } from '../../lib/desktop/pet/petSound';
import { fitMenuToScreen, fitMovedMenu, type MenuAvoidRect } from '../../lib/desktop/pet/menuFit';
import { getItemManifest } from '../../lib/desktop/pet/petItems';
import { DEFAULT_SOUND_VOLUME, DEFAULT_SOUNDS_ON, MAX_PLACED_BEDS } from '../../lib/desktop/pet/settings';

export interface DeskPetDebugSnapshot {
  id: string;
  kind: PetKind;
  pets?: DeskPetDebugSnapshot[];
  mode: PetModeState;
  clip: PetClipName;
  x: number;
  y: number;
  hidden: boolean;
  fullscreen: boolean;
  affection: number;
  joy: number;
  bondLevel: number;
  activeToy: ToyKind;
  treatCooldownSec: number;
  /** The bed she is in (or hopping into / out of), else null. */
  bedId: string | null;
  supportYawDeg?: number;
  social?: { kind: SocialPlayKind; beat: number; a: string; b: string } | null;
  /** N1 needs (0..1). */
  energy?: number;
  fullness?: number;
  metrics: PetRendererMetrics;
}

/** Picks the nearest free pet to come play with a clicked prop. */
export function pickNearestFreePet(
  pets: readonly { id: string; x: number; y: number; mode: PetModeState; propId?: string | null }[],
  prop: { x: number; y: number },
): string | null {
  const blocked = (m: PetModeState) => m === 'held' || m === 'petted' || m === 'fall' || m === 'hidden' || m === 'social' || m === 'hop_up';
  const eligible = pets.filter((p) => !blocked(p.mode));
  if (!eligible.length) return null;
  const idlePool = eligible.filter((p) => !p.propId);
  const pool = idlePool.length ? idlePool : eligible;
  let best = pool[0];
  let bestDist = Math.hypot(best.x - prop.x, best.y - prop.y);
  for (let i = 1; i < pool.length; i++) {
    const d = Math.hypot(pool[i].x - prop.x, pool[i].y - prop.y);
    if (d < bestDist) {
      best = pool[i];
      bestDist = d;
    }
  }
  return best.id;
}

function windowAreaFallback(): WorkAreaRect[] {
  if (typeof window === 'undefined') return [{ x: 0, y: 0, w: 1280, h: 760 }];
  return [{ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight }];
}

export interface RequestedPreviewClip {
  clip: PetClipName | null;
  loop?: boolean;
  nonce: number;
}

export interface DeskPetLayerProps {
  /** Signal source override; defaults to Tauri overlay events. */
  signals?: PetSignals;
  /** Orb rect in overlay-relative CSS px + whether fan/panel is open. */
  orbRect?: OrbRectInput | null;
  /** Whether a focus session is actively running. */
  focusRunning?: boolean;
  /** Set true on the frame/render where a focus block finishes. */
  focusJustCompleted?: boolean;
  /** A timer call celebrates with one pet. The timer owns playback of its voice. */
  timerPetCall?: { id: string; nonce: number } | null;
  orbMenuRequest?: { anchor: MenuAvoidRect; nonce: number; close?: boolean } | null;
  onOpenTimerOptions?: () => void;
  enableCompanionOrders?: boolean;
  onOpenCreatorPacks?: (anchor?: DOMRect) => void;
  creatorPackLabel?: string;
  showCreatorPackOnMainMenu?: boolean;
  taskDeskAddon?: React.ReactNode;
  taskCompanionMode?: TaskCompanionMode;
  mailboxAddon?: React.ReactNode;
  /** A local, opted-in mail delivery. No message details are passed to the pet layer. */
  mailboxDeliveryNonce?: number | null;
  mailboxToy?: MailboxToyOptions;
  onOrbMenuVisibility?: (visible: boolean) => void;
  /** Optional external toy selection trigger (e.g. `/dev/pet-preview` toolbar). */
  requestedToy?: { kind: ToyKind; itemId?: string | null; nonce: number } | null;
  preview?: PetPreviewOptions | null;
  /** Optional dev-preview clip override trigger (plays the requested clip directly). */
  requestedClip?: RequestedPreviewClip | null;
  requestedInteraction?: { kind: SocialPlayKind; nonce: number } | null;
  /** Optional dev-preview trigger to call the nearest free pet to play with a placed prop. */
  requestedPropPlay?: { propId: string; nonce: number } | null;
  /** Dev preview (N1): set every pet's energy and/or fullness. */
  requestedNeeds?: { energy?: number; fullness?: number; nonce: number } | null;
  /** Optional debug callback for dev preview telemetry. */
  onDebugSnapshot?: (snapshot: DeskPetDebugSnapshot) => void;
}

/**
 * Interactive desktop pet overlay mounted inside DeskOrb (`/window/orb`) and
 * `/dev/pet-preview`. Drives Little Vivi via a single shared rAF loop and
 * exposes a tight `.tauri-interactive` hitbox so the rest of the desktop
 * stays click-through.
 */
function previewYawModeForClip(clip: PetClipName): PetYawMode {
  if (clip === 'walk' || clip === 'trot' || clip === 'run' || clip === 'run_stop' || clip === 'crouch_wiggle' || clip === 'pounce' || clip === 'jump_up' || clip === 'land_ledge' || clip === 'hop_down') {
    return 'profile';
  }
  if (clip === 'held') {
    return 'held';
  }
  return 'three_quarter';
}

export const DeskPetLayer: React.FC<DeskPetLayerProps> = ({
  signals: injectedSignals,
  orbRect = null,
  focusRunning = false,
  focusJustCompleted = false,
  timerPetCall = null,
  orbMenuRequest = null,
  onOpenTimerOptions,
  enableCompanionOrders = false,
  onOpenCreatorPacks,
  creatorPackLabel = 'Import a custom pet…',
  showCreatorPackOnMainMenu = false,
  taskDeskAddon,
  taskCompanionMode,
  mailboxAddon,
  mailboxDeliveryNonce = null,
  mailboxToy,
  onOrbMenuVisibility,
  requestedToy = null,
  preview = null,
  requestedClip = null,
  requestedInteraction = null,
  requestedPropPlay = null,
  requestedNeeds = null,
  onDebugSnapshot,
}) => {
  const stored = useDeskPetSettings();
  const updateSettings = React.useCallback((patch: Parameters<typeof stored.updateSettings>[0]) => {
    const clean = { ...patch };
    if (clean.pets) clean.pets = clean.pets.filter(p=>!isStagePetId(p.id));
    if (clean.petNeeds) clean.petNeeds = Object.fromEntries(Object.entries(clean.petNeeds).filter(([id])=>!isStagePetId(id)));
    return stored.updateSettings(clean);
  },[stored.updateSettings]);
  const [sizeCalibration, setSizeCalibration] = React.useState(false);
  const [sizeComparisonRight, setSizeComparisonRight] = React.useState(false);
  const [sizeCalibrationNotice, setSizeCalibrationNotice] = React.useState('');
  const calibration = process.env.NODE_ENV === 'development' && sizeCalibration;
  const [previewPlacement, setPreviewPlacement] = React.useState<{ source: readonly PlacedProp[]; props: PlacedProp[] }>();
  const inventory = usePetInventory();
  const syncedSettings = React.useMemo(() => ({
    ...stored.settings,
    props: stored.settings.props?.map((prop) => ({
      ...applyPetItemCustomization(prop, inventory),
      // Placed facing belongs to this copy; the inventory angle is only its spawn default.
      ...(prop.rotation !== undefined ? { rotation: prop.rotation } : {}),
      // A calibrated catalog default must not resize existing placed copies.
      ...(getDevItemSizeDefault(prop.id) !== undefined ? { size: prop.size ?? 1 } : {}),
    })),
  }), [stored.settings, inventory]);
  const regularSettings = preview ? { ...stored.settings, ...(preview.scale !== undefined ? { scale: preview.scale } : {}),
    ...(preview.props ? { props: previewPlacement?.source === preview.props ? previewPlacement.props : preview.props } : {}),
    pets: stored.settings.pets.map((p, i) => i === 0 ? { ...p, ...(preview.kind ? { kind: preview.kind } : {}), ...(preview.wear ? { wear: preview.wear } : {}) } : p) } : syncedSettings;
  const taskScene = useTaskCompanionScene(taskCompanionMode);
  const agentStageMode = process.env.NODE_ENV === 'development' ? taskCompanionMode : undefined;
  const agentStage = useTaskAgentStage(agentStageMode);
  const rosterRows = stageRows(agentStage.prefs,taskScene.tasks,taskScene.stale);
  const stageCast = placeStagePets(rosterRows,agentStageMode?agentStage.prefs:{...agentStage.prefs,on:false},
    regularSettings.pets,new Set(Object.keys(taskScene.links)),getAvailablePetKinds());
  const settings = stageCast.extra.length ? {...regularSettings,pets:[...regularSettings.pets,...stageCast.extra]} : regularSettings;
  React.useEffect(()=>{if(agentStageMode&&agentStage.prefs.on)taskScene.activate();},
    [agentStageMode,agentStage.prefs.on,taskScene.activate]);
  const workRole = (id:string) => {
    const link=taskScene.links[id], roster=stageCast.seat.get(id);
    if (link?.show) return {task:taskScene.taskFor(id),stale:taskScene.stale,difficulty:link.difficulty,agent:undefined,workers:undefined,fingerprint:link.taskId};
    if (roster) return {...stageTaskEvidence(roster.representative,taskScene.stale),difficulty:undefined,agent:roster.slot.name.trim()||'Agent',workers:roster.activeWorkers,fingerprint:'slot-'+roster.slot.id+':'+(roster.representative?.id??'')+':'+roster.activeWorkers};
    return null;
  };
  const workCues = React.useRef(new Map<string,{clip:PetClipName;until:number}>());
  const previousWork = React.useRef(new Map<string,string>());
  React.useEffect(()=>{
    if (!taskCompanionMode) return;
    const current = new Map<string,string>();
    for (const pet of settings.pets) {
      const role=workRole(pet.id);
      if (!role) {workCues.current.delete(pet.id);continue;}
      const phase=taskCompanionPhase(role.task,role.stale,taskCompanionMode==='demo');
      const fingerprint=role.fingerprint+':'+phase;
      current.set(pet.id,fingerprint);
      if (previousWork.current.get(pet.id)===fingerprint) continue;
      workCues.current.delete(pet.id);
      const clip=taskCompanionCue(phase);
      if (clip && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) workCues.current.set(pet.id,{clip,until:performance.now()+Math.min(2400,CLIP_DURATIONS_SEC[clip]*1000)});
    }
    previousWork.current=current;
  },[taskCompanionMode,settings.pets,taskScene.links,taskScene.tasks,taskScene.stale,agentStage.prefs]);
  usePetMusicBridge(!preview && settings.enabled);
  React.useEffect(() => {
    if (!preview) void migratePetInventory(
      (stored.settings.props ?? []).map(({ rotation: _placedRotation, ...prop }) => prop),
      stored.settings.pets.flatMap((pet) => Object.values(pet.wear ?? {})),
    );
  }, [preview, stored.settings.props, stored.settings.pets]);
  const previewRef = React.useRef(preview); previewRef.current = preview;
  const propsStageRef = React.useRef<PropsStageHandle>(null);
  const cameraRef = React.useRef<{ id: string; nonce: number; x: number; y: number; sourcePetId?: string } | null>(null);
  const playPropRef = React.useRef<{ id: string; petId?: string; nonce: number; ownerOrder?: 'bed' | 'prop' } | null>(null);
  const orderPropsRef = React.useRef<readonly PetPropInput[]>([]);
  const pendingOrderRef = React.useRef<{ petId: string; nonce: number; text: string; x: number; y: number; untilMs: number } | null>(null);
  const [commandPetId, setCommandPetId] = React.useState<string | null>(null);
  const [commandCue, setCommandCue] = React.useState<{ text: string; x: number; y: number; accepted: boolean } | null>(null);
  const [commandHover, setCommandHover] = React.useState<{ text: string; x: number; y: number } | null>(null);
  const commandCueTimer = React.useRef<number | undefined>(undefined);
  const showCommandCue = React.useCallback((text: string, x: number, y: number, accepted: boolean) => {
    window.clearTimeout(commandCueTimer.current);
    setCommandCue({ text, x, y, accepted });
    commandCueTimer.current = window.setTimeout(() => setCommandCue(null), 1800);
  }, []);
  React.useEffect(() => () => window.clearTimeout(commandCueTimer.current), []);
  React.useEffect(() => {
    if (!commandPetId) return;
    const clearSelection = () => {
      setCommandPetId(null);
      setCommandHover(null);
    };
    const clear = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clearSelection();
    };
    const timeout = window.setTimeout(clearSelection, 8000);
    window.addEventListener('keydown', clear);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('keydown', clear);
    };
  }, [commandPetId]);
  const cartCrashRef = React.useRef<{ cartId: string; dir: -1 | 1; hard: boolean; nonce: number } | null>(null);
  /** A pet knocked an item off a surface: nearby pets turn to look (one broadcast per knock). */
  const lookAtRef = React.useRef<{ nonce: number; x: number; y: number; sourcePetId?: string } | null>(null);
  const [draggingProp, setDraggingProp] = React.useState(false);
  const [usageBloomAnchor, setUsageBloomAnchor] = React.useState<{ rect: MenuAvoidRect; source: UsageBloomDisplaySource; id: string } | null>(null);
  const [radioMobile, setRadioMobile] = React.useState<{ id: string; anchor: DOMRect } | null>(null);
  const boomboxFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [audioSettings, setAudioSettings] = React.useState<DesktopAudioSettings>(() => readDesktopAudioSettings());
  const [audioState, setAudioState] = React.useState<DesktopAudioState>(() => getDesktopAudioState());
  React.useEffect(() => {
    const unsub = subscribeDesktopAudio((s, st) => {
      setAudioSettings(s);
      setAudioState(st);
    });
    void hydrateDesktopAudioState().catch(() => {});
    return unsub;
  }, []);
  const handleBoomboxAction = (action: 'toggle' | 'stop' | 'prev' | 'next') => {
    if (action === 'toggle') {
      if (audioState.musicPlaying) pauseBackgroundMusic();
      else void playBackgroundMusic();
    } else if (action === 'stop') {
      stopBackgroundMusic();
    } else if (action === 'prev') {
      void previousBackgroundMusic();
    } else if (action === 'next') {
      void advanceBackgroundMusic(1);
    }
  };
  const defaultSignals = React.useMemo(() => createTauriPetSignals(), []);
  const signals = injectedSignals ?? defaultSignals;

  const actorsRef = React.useRef(new Map<string, PetActor>());
  const spawnPositionsRef = React.useRef(new Map<string, { x: number; y: number }>());
  // Settings sanitization creates new entries; retain actors by id so their renderers survive.
  for (const [index, entry] of Array.from(settings.pets.entries())) {
    if (!actorsRef.current.has(entry.id)) {
      const first = actorsRef.current.values().next().value as PetActor | undefined;
      const position = spawnPositionsRef.current.get(entry.id) ?? (index > 0 && first ? { x: first.state.x + 180 * index, y: first.state.y } : undefined);
      const actor = createPetActor(entry.id, index === 0, position);
      // N1: saved needs plus the capped time away (frozen, no gap, while Needs is off).
      const saved = settings.petNeeds?.[entry.id];
      const needs = needsEnabled(settings) ? restoreNeeds(saved, Date.now()) : saved ?? restoreNeeds(undefined, 0);
      actor.state = { ...actor.state, energy: needs.energy, fullness: needs.fullness };
      actorsRef.current.set(entry.id, actor);
      spawnPositionsRef.current.delete(entry.id);
    }
  }
  for (const id of Array.from(actorsRef.current.keys())) {
    if (!settings.pets.some((pet) => pet.id === id)) actorsRef.current.delete(id);
  }
  const [menuPetId, setMenuPetId] = React.useState(settings.pets[0].id);
  /** Which page of the menu is showing; an object menu (bed or item) replaces the pages. */
  const [menuPage, setMenuPage] = React.useState<'main' | 'pet' | 'pet-kind' | 'wear' | 'add-pet' | 'toys' | 'settings' | 'inventory' | 'shop' | 'placed' | 'task-stage'>('main');
  const [editingFromInventory, setEditingFromInventory] = React.useState(false);
  const [menuObject, setMenuObject] = React.useState<{ type: 'bed'; kind: BedKind; id?: string } | { type: 'prop'; id: string } | { type: 'toy'; uid?: string } | null>(null);
  const [fineYaw, setFineYaw] = React.useState<{ type: 'bed' | 'prop'; id: string; rotation: number; committed?: boolean } | null>(null);
  const [liveBedYawReady, setLiveBedYawReady] = React.useState(false);
  const [bedYawFrontCanvas, setBedYawFrontCanvas] = React.useState<HTMLCanvasElement | null>(null);
  const [wearEditor, setWearEditor] = React.useState<{ itemId: string; mode: 'fit' | 'style' } | null>(null);
  const [itemSection, setItemSection] = React.useState<string | null>(null);
  const [placementWorkshop, setPlacementWorkshop] = React.useState<{
    type: 'bed' | 'prop';
    id: string;
    itemLabel: string;
    value: PlacedItemTransform;
    defaults: PlacedItemTransform;
    bounds: { minX: number; maxX: number; minY: number; maxY: number };
    previewSrc?: string;
    previewUrl?: string;
    companionLabel?: string;
    showCompanion: boolean;
  } | null>(null);
  const [workshopState, setWorkshopState] = React.useState<{ kind: PetKind; itemId: string | null; petId?: string } | null>(null);
  const [treeStudioPropId, setTreeStudioPropId] = React.useState<string | null>(null);
  const [menuAnchorRect, setMenuAnchorRect] = React.useState<MenuAvoidRect | null>(null);
  const [menuCustomPos, setMenuCustomPos] = React.useState<{ left: number; top: number } | null>(null);
  const menuCustomPosRef = React.useRef<{ left: number; top: number } | null>(null);
  menuCustomPosRef.current = menuCustomPos;
  const menuDragRef = React.useRef<{ pointerId: number; startX: number; startY: number; origLeft: number; origTop: number; w: number; h: number } | null>(null);
  // A new page starts at its top (the Back button), not at the previous page's scroll position.
  React.useEffect(() => {
    setWearEditor(null);
    setItemSection(null);
    if (menuScrollRef.current) menuScrollRef.current.scrollTop = 0;
  }, [menuPage, menuObject, menuPetId]);
  const menuPetIdRef = React.useRef(menuPetId);
  menuPetIdRef.current = menuPetId;
  const contextActor = () => actorsRef.current.get(menuPetIdRef.current) ?? actorsRef.current.get(settingsRef.current.pets[0].id)!;
  const socialRef = React.useRef(createSocialState());
  const requestedInteractionRef = React.useRef(requestedInteraction);
  requestedInteractionRef.current = requestedInteraction;
  const lastInteractionNonceRef = React.useRef<number | null>(null);
  const toyOwnerRef = React.useRef<string | null>(null);
  const toyTargets = React.useRef(new Map<string, string>());
  const toyWrapRef = React.useRef<HTMLDivElement | null>(null);
  const toyImgRef = React.useRef<HTMLImageElement | null>(null);
  const toyThreadRef = React.useRef<ThreadedToyHandle | null>(null);
  const toyStateRef = React.useRef<ToyState>(
    createInitialToyState({
      treatCooldownSec: getTreatCooldownRemainingMs(settings, Date.now()) / 1000,
    }),
  );
  const extraToysRef = React.useRef<Array<{
    uid: string;
    stateRef: { current: ToyState };
    wrap: HTMLDivElement | null;
    img: HTMLImageElement | null;
    thread: ThreadedToyHandle | null;
    pending: ToyPointerInput[];
  }>>([]);
  const [extraToys, setExtraToys] = React.useState<Array<{
    uid: string;
    kind: Exclude<ToyKind, 'none'>;
    itemId: string | null;
    interactive: boolean;
    dragging: boolean;
  }>>([]);
  const cursorRef = React.useRef<CursorPoint | null>(null);
  const callBadgeRef = React.useRef<CallCursorBadgeHandle | null>(null);
  const windowsRef = React.useRef<WindowRect[]>([]);
  const workAreasRef = React.useRef<WorkAreaRect[]>([]);
  const fullscreenRef = React.useRef(false);
  // TEMP diagnostics (Tauri only): counters so a missing cat can be explained on screen.
  const diagRef = React.useRef({ cursorEv: 0, windowsEv: 0, areasEv: 0, mode: '', outX: 0, outY: 0, outHidden: false });
  const [diagText, setDiagText] = React.useState('');
  const pendingToyPointerRef = React.useRef<ToyPointerInput[]>([]);
  const [toySizes, setToySizes] = React.useState<Partial<Record<string, number>>>({});
  const toySizesRef = React.useRef(toySizes);
  toySizesRef.current = toySizes;

  // Beds: live positions (moved while dragging), persisted to settings on drop.
  const bedsRef = React.useRef<PlacedBed[]>(settings.beds ?? []);
  const bedDragRef = React.useRef<{ id: string; kind: BedKind; offX: number; offY: number; x: number; y: number; ordering: boolean; moved: boolean } | null>(null);
  const bedBackRefs = React.useRef<Partial<Record<string, HTMLDivElement | null>>>({});
  const bedFrontRefs = React.useRef<Partial<Record<string, HTMLDivElement | null>>>({});
  const [draggingBed, setDraggingBed] = React.useState(false);
  const [bedSnapshots, setBedSnapshots] = React.useState(() => getFallbackBedSnapshots());
  const [angledBeds, setAngledBeds] = React.useState<Record<string, BedSnapshot>>({});
  const [bedRetry, setBedRetry] = React.useState(0);
  const rotatedBeds = (settings.beds ?? []).filter(b => b.rotation || b.rotationX || b.rotationZ);
  const bedAngles = Array.from(new Set(rotatedBeds.map(b => bedSnapshotKey(b.kind, b.rotation, b.rotationX, b.rotationZ)))).sort().join('|');
  React.useEffect(() => {
    if (!settings.enabled || !bedAngles) return;
    let active = true;
    const unique = new Map(rotatedBeds.map(b => [bedSnapshotKey(b.kind, b.rotation, b.rotationX, b.rotationZ), b]));
    for (const [key, bed] of Array.from(unique)) {
      void loadBedSnapshot(bed.kind, bed.rotation, bed.rotationX, bed.rotationZ)
        .then(snapshot => { if (active) setAngledBeds(old => ({ ...old, [key]: snapshot })); });
    }
    return () => { active = false; };
  }, [settings.enabled, bedAngles, bedRetry]);
  const bedSnapshot = (b: PlacedBed) =>
    ((b.rotation || b.rotationX || b.rotationZ) ? angledBeds[bedSnapshotKey(b.kind, b.rotation, b.rotationX, b.rotationZ)] : undefined) ?? bedSnapshots[b.kind];
  React.useEffect(() => {
    if (!bedDragRef.current) bedsRef.current = settings.beds ?? [];
  }, [settings.beds]);
  // Beds come from localStorage, so draw them only after mount (the server render has none).
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const placedBedKinds = Array.from(new Set((settings.beds ?? []).map(b => b.kind))).sort().join('|');
  React.useEffect(() => {
    if (!settings.enabled || (!placedBedKinds && menuPage !== 'inventory')) return;
    let alive = true;
    const kinds = menuPage === 'inventory' ? BED_KINDS : placedBedKinds.split('|') as BedKind[];
    for (const kind of kinds) {
      void loadBedSnapshot(kind).then(snapshot => {
        if (alive) setBedSnapshots(old => ({ ...old, [kind]: snapshot }));
      });
    }
    return () => {
      alive = false;
    };
  }, [settings.enabled, placedBedKinds, menuPage, bedRetry]);
  const retryBed = (bed: PlacedBed) => {
    retryBedSnapshot(bed.kind, bed.rotation, bed.rotationX, bed.rotationZ);
    if (bed.rotation || bed.rotationX || bed.rotationZ) {
      const key = bedSnapshotKey(bed.kind, bed.rotation, bed.rotationX, bed.rotationZ);
      setAngledBeds(old => ({ ...old, [key]: { ...getFallbackBedSnapshots()[bed.kind], loadStatus: 'loading' } }));
    } else {
      setBedSnapshots(old => ({ ...old, [bed.kind]: getFallbackBedSnapshots()[bed.kind] }));
    }
    setBedRetry(n => n + 1);
  };

  const settingsRef = React.useRef(settings);
  settingsRef.current = settings;
  React.useEffect(() => {
    // Promote an existing Fan radio saved before hover was linked to Fan. Respect manual furniture,
    // a physical stack, or a locked prop; changing its mode is still an explicit choice.
    const areas = workAreasRef.current.length ? workAreasRef.current : windowAreaFallback();
    const original = settings.props ?? [];
    let next = original;
    for (const prop of original) {
      if (!isBoomboxPropId(prop.id) || prop.on || prop.hovering || prop.locked) continue;
      const look = getRadioAppearance(prop.id);
      if (look.motion !== 'fan' || look.placementOverride === 'furniture') continue;
      if (original.some(other => other.on === prop.id && other.locked)) continue;
      next = setPropHovering(next, prop.id, true, areas, settings.scale);
    }
    if (next !== original) updateSettings({ props: next });
  }, [settings.props, settings.scale, updateSettings]);
  const orbRectRef = React.useRef(orbRect);
  orbRectRef.current = orbRect;
  const focusRunningRef = React.useRef(focusRunning);
  focusRunningRef.current = focusRunning;
  const pendingFocusCompleteRef = React.useRef(false);
  const prevFocusCompletedPropRef = React.useRef(false);
  if (focusJustCompleted && !prevFocusCompletedPropRef.current) {
    pendingFocusCompleteRef.current = true;
  }
  prevFocusCompletedPropRef.current = focusJustCompleted;

  const mailCarrier = mailboxToy?.placed ? settings.pets.find((p) => p.kind === 'little-vivi')?.id ?? null : null;
  const timerPetCallRef = React.useRef(timerPetCall);
  timerPetCallRef.current = timerPetCall;
  const lastTimerPetCallRef = React.useRef<number | null>(null);

  const onDebugRef = React.useRef(onDebugSnapshot);
  onDebugRef.current = onDebugSnapshot;

  const [petsHidden, setHidden] = React.useState(false);
  const hidden = petsHidden || !settings.enabled;
  const mailScene = useMailboxToyScene({
    options: mailboxToy, event: mailboxDeliveryNonce,
    blocked: hidden || focusRunning || settings.rested || !mounted,
    hasCarrier: !!mailCarrier,
    areas: workAreasRef,
    getDistances: point => {
      const state = mailCarrier ? actorsRef.current.get(mailCarrier)?.state : null;
      const orb = orbRectRef.current;
      if (!state || state.mode === 'held') return { nearToy: false, nearOrb: false };
      return {
        nearToy: Math.abs(state.x - (point.x - 40)) <= 28 && Math.abs(state.y - point.y) <= 40,
        nearOrb: !!orb && Math.abs(state.x - (orb.x + orb.w / 2)) <= 50 && !state.perchedWindowId,
      };
    },
  });
  const mailRef = React.useRef({ carrier: mailCarrier, toy: mailScene.toy, point: mailScene.point });
  mailRef.current = { carrier: mailCarrier, toy: mailScene.toy, point: mailScene.point };
  const ordersAvailable = enableCompanionOrders && !hidden && !settings.rested && !focusRunning;
  const selectedForOrder = ordersAvailable && settings.pets.some(p => p.id === commandPetId) ? commandPetId : null;
  React.useEffect(() => {
    if (selectedForOrder !== commandPetId) {
      setCommandPetId(null);
      setCommandHover(null);
    }
    if (!ordersAvailable) {
      pendingOrderRef.current = null;
      if (playPropRef.current?.ownerOrder) playPropRef.current = { id: '', nonce: playPropRef.current.nonce };
      setCommandCue(null);
    }
  }, [ordersAvailable, selectedForOrder, commandPetId]);
  const [draggingCarry, setDraggingCarry] = React.useState(false);
  const [draggingToy, setDraggingToy] = React.useState(false);
  const [activeToy, setActiveToy] = React.useState<ToyKind>('none');
  const [activeItemId, setActiveItemId] = React.useState<string | null>(null);
  const [toyInteractive, setToyInteractive] = React.useState(false);
  const [toySnapshots, setToySnapshots] = React.useState<Record<string, string>>(
    () => getFallbackToySnapshots(),
  );
  const [menuPos, setMenuPos] = React.useState<{ x: number; y: number } | null>(null);
  const activeFineYaw = fineYaw && (fineYaw.committed || (
    menuPos && (menuObject?.type === 'bed' || menuObject?.type === 'prop') &&
    menuObject.type === fineYaw.type && menuObject.id === fineYaw.id
  )) ? fineYaw : null;
  const fineYawRef = React.useRef(activeFineYaw);
  fineYawRef.current = activeFineYaw;
  React.useEffect(() => {
    if (!activeFineYaw && fineYaw) setFineYaw(null);
  }, [fineYaw, activeFineYaw]);
  const [orbMenu, setOrbMenu] = React.useState(false);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const menuScrollRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (!orbMenuRequest) return;
    if (orbMenuRequest.close) {
      setMenuPos(null);
      return;
    }
    const { anchor } = orbMenuRequest;
    setOrbMenu(true);
    setMenuPage('main');
    setMenuObject(null);
    setWearEditor(null);
    setEditingFromInventory(false);
    setMenuAnchorRect(anchor);
    setMenuCustomPos(null);
    setMenuPos({ x: (anchor.left + anchor.right) / 2, y: (anchor.top + anchor.bottom) / 2 });
  }, [orbMenuRequest]);
  const orbMenuVisible = orbMenu && Boolean(menuPos);
  React.useEffect(() => { onOrbMenuVisibility?.(orbMenuVisible); }, [onOrbMenuVisibility, orbMenuVisible]);
  React.useEffect(() => {
    if (!menuPos) return;
    menuRef.current?.querySelector<HTMLElement>(menuPage === 'main'
      ? '[data-orb-add-pet], [data-orb-enable-pets], [data-ui=pet-primary]' : '[data-ui="pet-back"]')?.focus({ preventScroll: true });
  }, [menuPage, menuPos]);
  React.useLayoutEffect(() => {
    if (!menuPos) return;
    // Fit to the screen the menu opened on, not the overlay (it spans every monitor's bounding box).
    const fitMenu = () => {
      const menu = menuRef.current;
      if (!menu) return;
      const rect = menu.getBoundingClientRect();
      const body = menuScrollRef.current;
      const contentHeight = rect.height + (body ? Math.max(0, body.scrollHeight - body.clientHeight) : 0);
      const custom = menuCustomPosRef.current;
      if (custom) {
        const place = fitMovedMenu(custom, { w: rect.width || menu.offsetWidth || 224, h: Math.max(contentHeight, 80), compact: true }, workAreasRef.current,
          { w: window.innerWidth, h: window.innerHeight });
        menu.style.maxHeight = `${place.maxHeight}px`;
        menu.style.left = `${place.left}px`;
        menu.style.top = `${place.top}px`;
        return;
      }
      const place = fitMenuToScreen(
        menuPos,
        { w: rect.width, h: contentHeight, compact: true },
        workAreasRef.current,
        { w: window.innerWidth, h: window.innerHeight },
        menuAnchorRect,
      );
      menu.style.maxHeight = `${place.maxHeight}px`;
      menu.style.left = `${place.left}px`;
      menu.style.top = `${place.top}px`;
    };
    fitMenu();
    window.addEventListener('resize', fitMenu);
    // Re-fit when the menu's content changes height (sections, food list).
    const observer = typeof ResizeObserver !== 'undefined' && menuRef.current?.firstElementChild
      ? new ResizeObserver(fitMenu) : null;
    if (observer && menuRef.current) for (const child of Array.from(menuRef.current.children)) observer.observe(child);
    if (observer && menuScrollRef.current?.firstElementChild) observer.observe(menuScrollRef.current.firstElementChild);
    return () => {
      window.removeEventListener('resize', fitMenu);
      observer?.disconnect();
    };
  }, [menuPos, menuPage, menuObject, wearEditor, itemSection, focusRunning, menuAnchorRect, menuCustomPos]);
  const menuOpenRef = React.useRef(false);
  const menuOpenedAtRef = React.useRef(0);
  React.useEffect(() => {
    menuOpenRef.current = menuPos !== null;
    if (menuPos) menuOpenedAtRef.current = performance.now();
  }, [menuPos]);
  const [menuNowMs, setMenuNowMs] = React.useState(() => Date.now());
  // Sync persisted treat cooldown into pure toy state when settings load/change
  React.useEffect(() => {
    const remSec = getTreatCooldownRemainingMs(settings, Date.now()) / 1000;
    if (remSec > toyStateRef.current.treatCooldownSec) {
      toyStateRef.current.treatCooldownSec = remSec;
    }
  }, [settings.nextTreatAtMs]);

  // Only the selected toy loads; the per-item cache survives later selections.
  React.useEffect(() => {
    if (!settings.enabled || activeToy === 'none' || toyThreadStyle(activeToy, activeItemId)) return;
    let alive = true;
    void loadToySnapshot(activeToy as RenderableToyKind, activeItemId).then((snap) => {
      if (alive) setToySnapshots((old) => ({ ...old, [activeItemId ?? activeToy]: snap }));
    });
    return () => { alive = false; };
  }, [settings.enabled, activeToy, activeItemId]);

  // Inform Rust daemon whenever enabled/perch settings change (keep signals active while rested so fullscreen/areas still update)
  React.useEffect(() => {
    const active = settings.enabled;
    signals.setEnabled(active, active && settings.perchOnWindows);
    return () => {
      signals.setEnabled(false, false);
    };
  }, [signals, settings.enabled, settings.perchOnWindows]);

  // Subscribe to cursor, windows, and work areas
  React.useEffect(() => {
    if (!settings.enabled) return;
    let wasPressed = false;
    const unsubCursor = signals.subscribeCursor((pos) => {
      diagRef.current.cursorEv++;
      cursorRef.current = pos;
      // Clicks outside the menu usually land in other apps (the overlay is
      // click-through), so the DOM never sees them; the OS button signal does.
      const pressed = pos?.pressed === true;
      if (pressed && !wasPressed && pos && menuOpenRef.current) {
        const sinceOpen = performance.now() - menuOpenedAtRef.current;
        const menuEl = document.querySelector('[data-deskpet-menu]');
        const r = menuEl?.getBoundingClientRect();
        const insideMenu =
          !!r && pos.x >= r.left && pos.x <= r.right && pos.y >= r.top && pos.y <= r.bottom;
        if (sinceOpen > 300 && !insideMenu) setMenuPos(null);
      }
      wasPressed = pressed;
    });
    const unsubWindows = signals.subscribeWindows((snapshot) => {
      diagRef.current.windowsEv++;
      windowsRef.current = snapshot.windows;
      fullscreenRef.current = snapshot.fullscreen;
    });
    const unsubAreas = signals.subscribeWorkAreas((areas) => {
      diagRef.current.areasEv++;
      workAreasRef.current = areas;
    });
    return () => {
      unsubCursor();
      unsubWindows();
      unsubAreas();
    };
  }, [signals, settings.enabled]);

  const selectActiveToy = React.useCallback((kind: ToyKind, itemId: string | null = null) => {
    toyOwnerRef.current = null;
    const curSettings = settingsRef.current;
    if (kind !== 'none' && (focusRunningRef.current || !curSettings.enabled || curSettings.rested)) {
      return;
    }
    const item = getPetItem(itemId);
    if (item && !supportsPetItem(item, 'desktop')) return;
    if (kind === 'treat' && (!itemId || itemId === 'desk-fish-treat')) {
      const consumed = tryConsumeTreat(Date.now());
      if (!consumed.ok) {
        toyStateRef.current.treatCooldownSec = consumed.remainingMs / 1000;
        return;
      }
      // Clear local cooldown before selectToy so selectToy spawns and starts the 10-minute timer.
      toyStateRef.current.treatCooldownSec = 0;
    }
    const size = getInventoryToySize(kind, itemId, curSettings.toySize);
    const res = selectToy(toyStateRef.current, kind, {
      petX: contextActor().state.x,
      petY: contextActor().state.y,
      facing: contextActor().state.facing,
      cursor: cursorRef.current,
      workAreas: workAreasRef.current,
      focusRunning: focusRunningRef.current,
      enabled: curSettings.enabled,
      rested: curSettings.rested,
      scale: curSettings.scale,
      toySize: size,
      itemId,
    });
    toyStateRef.current = res.state;
    setToySizes((sizes) => kind === 'none' ? {} : { ...sizes, active: size });
    if (item && res.state.kind !== 'none' && !previewRef.current) unlockPetItem(item.id);
    const dims = getToyDimensions(res.state.kind, curSettings.scale, size, res.state.itemId);
    setActiveToy(res.state.kind);
    setActiveItemId(res.state.itemId);
    setToyInteractive(res.state.kind !== 'none');
    setDraggingToy(false);
    if (kind === 'none') {
      extraToysRef.current = [];
      setExtraToys([]);
    }
    if (toyWrapRef.current && res.state.kind !== 'none') {
      toyWrapRef.current.style.width = `${dims.w}px`;
      toyWrapRef.current.style.height = `${dims.h}px`;
    }
  }, []);

  const spawnExtraToy = React.useCallback((kind: Exclude<ToyKind, 'none'>, itemId: string | null = null) => {
    const curSettings = settingsRef.current;
    if (focusRunningRef.current || !curSettings.enabled || curSettings.rested) return;
    const item = getPetItem(itemId);
    if (item && !supportsPetItem(item, 'desktop')) return;
    if (toyStateRef.current.kind === 'none') {
      selectActiveToy(kind, itemId);
      return;
    }
    if (kind === 'treat' && (!itemId || itemId === 'desk-fish-treat') && !tryConsumeTreat(Date.now()).ok) return;
    const actor = contextActor();
    const size = getInventoryToySize(kind, itemId, curSettings.toySize);
    const offset = (extraToysRef.current.length + 1) * 55 * actor.state.facing;
    const res = selectToy(createInitialToyState(), kind, {
      petX: actor.state.x + offset,
      petY: actor.state.y,
      facing: actor.state.facing,
      cursor: cursorRef.current,
      workAreas: workAreasRef.current,
      focusRunning: focusRunningRef.current,
      enabled: curSettings.enabled,
      rested: curSettings.rested,
      scale: curSettings.scale,
      toySize: size,
      itemId,
    });
    if (res.state.kind === 'none') return;
    if (kind === 'yarn' || kind === 'feather') {
      const width = getToyDimensions(kind, curSettings.scale, size, itemId).w;
      const area = nearestWorkArea(res.state.x, res.state.y - 1, workAreasRef.current);
      const areaMin = area.x + width / 2 + 4;
      const areaMax = area.x + area.w - width / 2 - 4;
      const occupied = [toyStateRef.current, ...extraToysRef.current.map(toy => toy.stateRef.current)];
      const isClear = (x: number) => occupied.every(toy =>
        Math.abs(res.state.y - toy.y) > width || Math.abs(x - toy.x) > width * .8);
      for (let i = 0; i <= occupied.length * 2; i++) {
        const direction = i % 2 ? actor.state.facing : -actor.state.facing;
        const x = Math.max(areaMin, Math.min(areaMax, res.state.x + direction * Math.ceil(i / 2) * width));
        if (isClear(x)) { res.state.x = x; break; }
      }
    }
    if (item && !previewRef.current) unlockPetItem(item.id);
    const uid = `toy_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToySizes((sizes) => ({ ...sizes, [uid]: size }));
    extraToysRef.current.push({
      uid,
      stateRef: { current: res.state },
      wrap: null,
      img: null,
      thread: null,
      pending: [],
    });
    setExtraToys((prev) => [
      ...prev,
      {
        uid,
        kind: res.state.kind as Exclude<ToyKind, 'none'>,
        itemId: res.state.itemId,
        interactive: true,
        dragging: false,
      },
    ]);
    if (toyThreadStyle(kind, itemId)) return;
    const key = itemId ?? kind;
    void loadToySnapshot(kind, itemId).then((url) => {
      setToySnapshots((prev) => (prev[key] === url ? prev : { ...prev, [key]: url }));
    });
  }, [selectActiveToy]);

  const removeExtraToy = React.useCallback((uid: string) => {
    extraToysRef.current = extraToysRef.current.filter((t) => t.uid !== uid);
    setExtraToys((prev) => prev.filter((t) => t.uid !== uid));
    setToySizes(({ [uid]: removed, ...remaining }) => remaining);
  }, []);
  const stowActiveToy = React.useCallback(() => {
    toyStateRef.current = selectToy(toyStateRef.current, 'none', {
      petX: 0, petY: 0, facing: 1, cursor: null, workAreas: workAreasRef.current, focusRunning: false,
      enabled: settingsRef.current.enabled, rested: settingsRef.current.rested,
    }).state;
    toyOwnerRef.current = null;
    setActiveToy('none');
    setActiveItemId(null);
    setDraggingToy(false);
  }, []);
  const activeToySize = toySizes.active ?? settings.toySize;
  const resizeToy = (uid: string | undefined, size: number) => {
    setToySizes((sizes) => ({ ...sizes, [uid ?? 'active']: size }));
  };

  React.useEffect(() => {
    const tWrap = toyWrapRef.current;
    const st = toyStateRef.current;
    if (!tWrap || st.kind === 'none') return;
    const dims = getToyDimensions(st.kind, settingsRef.current.scale, activeToySize, st.itemId);
    const anchor = getToyRenderAnchor(st.kind, st.itemId);
    const rx = st.kind === 'feather' ? Math.round(st.x - dims.w * (st.facing < 0 ? 1 - anchor[0] : anchor[0])) : Math.round(st.x - dims.w / 2);
    const ry = st.kind === 'feather' ? Math.round(st.y - dims.h * anchor[1]) : Math.round(st.y - dims.h);
    tWrap.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
    tWrap.style.width = `${dims.w}px`;
    tWrap.style.height = `${dims.h}px`;
  }, [activeToy, activeItemId, settings.scale, activeToySize]);

  // Honor external toy selection requests (e.g. /dev/pet-preview buttons)
  const lastToyNonceRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (!requestedToy) return;
    if (lastToyNonceRef.current === requestedToy.nonce) return;
    lastToyNonceRef.current = requestedToy.nonce;
    selectActiveToy(requestedToy.kind, requestedToy.itemId ?? null);
  }, [requestedToy, selectActiveToy]);

  // N1 dev preview: set needs on every pet (`/dev/pet-preview` buttons)
  const lastNeedsNonceRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (!requestedNeeds || lastNeedsNonceRef.current === requestedNeeds.nonce) return;
    lastNeedsNonceRef.current = requestedNeeds.nonce;
    for (const actor of Array.from(actorsRef.current.values())) {
      actor.state = {
        ...actor.state,
        ...(requestedNeeds.energy !== undefined ? { energy: clamp01(requestedNeeds.energy), awakeSec: 1e3 } : {}),
        ...(requestedNeeds.fullness !== undefined ? { fullness: clamp01(requestedNeeds.fullness), hungryCueSec: 0 } : {}),
      };
    }
  }, [requestedNeeds]);

  // Honor dev-preview direct prop play requests (`/dev/pet-preview` or prop click)
  const requestPropPlay = React.useCallback((propId: string, propPos?: { x: number; y: number }) => {
    const cur = settingsRef.current;
    if (!cur.enabled || cur.rested || focusRunningRef.current) return;
    const placedProp = propPos ?? cur.props?.find((p) => p.id === propId);
    if (!placedProp) return;
    const candidates = cur.pets
      .map((entry) => {
        const actor = actorsRef.current.get(entry.id);
        return actor ? { id: entry.id, x: actor.state.x, y: actor.state.y, mode: actor.state.mode, propId: actor.state.propVisit?.id ?? actor.state.socialPropId ?? null } : null;
      })
      .filter((v): v is NonNullable<typeof v> => v !== null);
    const chosenId = pickNearestFreePet(candidates, placedProp);
    if (!chosenId) return;
    playPropRef.current = { id: propId, petId: chosenId, nonce: (playPropRef.current?.nonce ?? 0) + 1 };
  }, []);
  const orderActionFor = (type: 'bed' | 'prop', id: string): string | undefined => {
    if (!selectedForOrder) return;
    const entry = settings.pets.find(p => p.id === selectedForOrder);
    const actor = actorsRef.current.get(selectedForOrder);
    if (!entry || !actor || ['held', 'fall', 'hidden', 'social'].includes(actor.state.mode)) return;
    const peers = Array.from(actorsRef.current.values()).filter(peer => peer !== actor);
    if (type === 'bed') {
      const bed = bedsRef.current.find(b => bedInstanceId(b) === id);
      if (!bed || actor.state.inBedId === id || peers.some(peer =>
        peer.state.inBedId === id || peer.state.hopTargetBedId === id || peer.state.goal?.bedId === id)) return;
      return 'Sit on ' + BED_SPECS[bed.kind].label;
    }
    const prop = orderPropsRef.current.find(item => item.id === id);
    const item = getPetItem(id);
    if (!prop || !item || baseItemId(id) === DEV_TASK_DESK_ID || isUsageBloomPropId(id) || (isBoxPropId(id) && prop.boxClosed)) return;
    const occupants = peers.filter(peer =>
      (peer.state.propVisit?.id ?? peer.state.socialPropId ?? peer.state.inBedId ?? peer.state.hopTargetBedId) === id);
    if (occupants.length >= (prop.behaviour === 'tunnel' ? settings.pets.length : prop.behaviour === 'pose' ? 2 : 1) ||
        (prop.behaviour === 'tunnel' && occupants.some(peer => peer.state.mode === 'social'))) return;
    if (prop.behaviour === 'perch') {
      const hitWidth = getCatDimensions(settings.scale * (entry.size ?? 1), entry.kind).hitW;
      if (prop.topItems?.length && perchSpot(prop, hitWidth) === null) return;
    }
    const prefix = { perch: 'Hop onto ', tunnel: 'Play in ', sniff: 'Sniff ', pose: 'Pose at ', admire: 'Look at ', camera: 'Use ' }[prop.behaviour];
    return prefix + item.displayName;
  };
  const tryCompanionOrder = (type: 'bed' | 'prop', id: string, x: number, y: number): boolean => {
    if (!selectedForOrder) return false;
    const text = orderActionFor(type, id);
    if (text) {
      const nonce = (playPropRef.current?.nonce ?? 0) + 1;
      playPropRef.current = { id, petId: selectedForOrder, nonce, ownerOrder: type };
      pendingOrderRef.current = { petId: selectedForOrder, nonce, text, x, y, untilMs: performance.now() + 1000 };
      setCommandPetId(null);
      setCommandHover(null);
    } else {
      showCommandCue('No available action', x, y, false);
    }
    return true;
  };
  const lastPropPlayNonceRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (!requestedPropPlay) return;
    if (lastPropPlayNonceRef.current === requestedPropPlay.nonce) return;
    lastPropPlayNonceRef.current = requestedPropPlay.nonce;
    previewClipRef.current = null;
    requestPropPlay(requestedPropPlay.propId);
  }, [requestedPropPlay, requestPropPlay]);

  // Honor dev-preview direct clip trigger requests (`/dev/pet-preview`)
  const previewClipRef = React.useRef<{ clip: PetClipName; loop: boolean; remainingSec: number } | null>(null);
  const lastClipNonceRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (!requestedClip) return;
    if (lastClipNonceRef.current === requestedClip.nonce) return;
    lastClipNonceRef.current = requestedClip.nonce;
    if (!requestedClip.clip) {
      previewClipRef.current = null;
      return;
    }
    const loop = Boolean(requestedClip.loop);
    previewClipRef.current = {
      clip: requestedClip.clip,
      loop,
      remainingSec: loop ? Infinity : CLIP_DURATIONS_SEC[requestedClip.clip],
    };
  }, [requestedClip]);

  // A lost pointer can end a drag without a pointer-up event reaching the overlay.
  React.useEffect(() => {
    const release = () => {
      const cancel = { phase: 'cancel' as const, x: 0, y: 0, time: performance.now() / 1000 };
      pendingToyPointerRef.current.push(cancel);
      for (const toy of extraToysRef.current) toy.pending.push(cancel);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') release(); };
    window.addEventListener('blur', release);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('blur', release);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  React.useEffect(() => {
    if (!menuPos) return;
    setMenuNowMs(Date.now());
    const id = window.setInterval(() => setMenuNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [menuPos]);

  // Shared rAF loop driving both the pure brain and the three.js renderer
  React.useEffect(() => {
    if (!settings.enabled) return;

    let rafId = 0;
    let active = true;
    let lastNowMs = performance.now();
    let lastHidden: boolean | null = null;
    let lastToyKind: ToyKind = toyStateRef.current.kind;
    let lastToyInteractive = false;
    let lastDraggingToy = false;
    let lastDebugPushMs = 0;
    const sounds = createDeskPetSounds(); // SFX1
    // N1: persist every pet's needs (with the time) every 30 s, when hidden and on teardown.
    let lastNeedsSaveMs = performance.now();
    const saveNeeds = () => {
      const cur = settingsRef.current;
      const atMs = Date.now();
      const petNeeds: Record<string, { energy: number; fullness: number; atMs: number }> = {};
      for (const pet of cur.pets) {
        const actor = actorsRef.current.get(pet.id);
        if (actor) petNeeds[pet.id] = { energy: Math.round(actor.state.energy * 1000) / 1000, fullness: Math.round(actor.state.fullness * 1000) / 1000, atMs };
      }
      settingsRef.current = { ...cur, petNeeds };
      updateSettings({ petNeeds });
    };

    // Food keeps its physical floor location until consumed; only its visual
    // follows the eater. The next frame restores the floor pose if interrupted.
    let biteOwners = new Map<string, string>();
    const applySharedOutputToDom = (toyOut: ToyOutput) => {
      const scale = settingsRef.current.scale;
      const tWrap = toyWrapRef.current;
      if (tWrap && !toyOut.hidden && toyOut.kind !== 'none') {
        tWrap.style.transform = `translate3d(${toyOut.renderX}px, ${toyOut.renderY}px, 0)`;
        tWrap.style.width = `${toyOut.w}px`;
        tWrap.style.height = `${toyOut.h}px`;
        tWrap.style.zIndex = `${1003 + Math.round(toyStateRef.current.y) * 4}`;
      }
      const tImg = toyImgRef.current;
      if (tImg && !toyOut.hidden && toyOut.kind !== 'none') {
        const angle = toyOut.kind === 'feather' ? toyOut.facing * toyOut.angleDeg : toyOut.angleDeg;
        tImg.style.transform = `rotate(${angle.toFixed(1)}deg) scaleX(${toyOut.facing})`;
      }
      // Beds: the whole bed sits under her; its front rim is drawn over her only while she is in it.
      const beds = bedsRef.current;
      for (let i = 0; i < beds.length; i++) {
        const b = beds[i];
        const id = bedInstanceId(b);
        const angle = fineYawRef.current;
        const d = getBedDimensions(b.kind, scale, b.size, angle?.type === 'bed' && angle.id === id ? angle.rotation : b.rotation, b.rotationX, b.rotationZ);
        const t = `translate3d(${Math.round(b.x + d.left)}px, ${Math.round(b.y + (b.screenOffsetY ?? 0) + d.top)}px, 0)`;
        const back = bedBackRefs.current[id];
        if (back) back.style.transform = t;
        const front = bedFrontRefs.current[id];
        if (front) {
          front.style.transform = t;
          const occupant = Array.from(actorsRef.current.values()).find((actor) => actor.output?.bedId === id && !actor.output.hidden);
          front.style.display = occupant ? 'block' : 'none';
          front.style.zIndex = occupant ? `${actorZ(occupant) + 2}` : '';
          if (back) back.style.zIndex = `${occupant ? actorZ(occupant) - 1 : 998 + Math.round(b.y + (b.screenOffsetY ?? 0)) * 4}`;
        }
      }
    };

    const tick = (nowMs: number) => {
      if (!active) return;
      if (document.hidden) {
        rafId = 0;
        return;
      }

      const dtSeconds = Math.min(Math.max((nowMs - lastNowMs) / 1000, 0), 0.1);
      lastNowMs = nowMs;

      const toyPointerEvents = pendingToyPointerRef.current;
      if (toyPointerEvents.length > 0) {
        pendingToyPointerRef.current = [];
      }

      const completedPulse = pendingFocusCompleteRef.current;
      pendingFocusCompleteRef.current = false;
      const timerCall = timerPetCallRef.current;
      const timerCallId = timerCall && timerCall.nonce !== lastTimerPetCallRef.current ? timerCall.id : null;
      if (timerCall) lastTimerPetCallRef.current = timerCall.nonce;

      const toyStep = stepToy(
        toyStateRef.current,
        {
          cursor: cursorRef.current,
          windows: windowsRef.current,
          workAreas: workAreasRef.current,
          orb: orbRectRef.current,
          focusRunning: focusRunningRef.current,
          fullscreen: fullscreenRef.current,
          enabled: settingsRef.current.enabled,
          rested: settingsRef.current.rested,
          scale: settingsRef.current.scale,
          toySize: toySizesRef.current.active ?? settingsRef.current.toySize,
          perchOnWindows: settingsRef.current.perchOnWindows,
          pointerEvents: toyPointerEvents,
          propSurfaces: propsStageRef.current?.surfaces(settingsRef.current.scale),
        },
        dtSeconds,
      );
      toyStateRef.current = toyStep.state;

      // Keep placed beds on a floor that exists (screens can be rearranged), except the one being dragged.
      const petScale = settingsRef.current.scale;
      const areasNow = workAreasRef.current;
      if (areasNow.length > 0 && bedsRef.current.length > 0) {
        let changed = false;
        const settled = bedsRef.current.map((b) => {
          if (bedDragRef.current?.id === bedInstanceId(b)) return b;
          const p = settleBedOnFloor(b.x, b.y, areasNow, getBedDimensions(b.kind, petScale, b.size, b.rotation, b.rotationX, b.rotationZ));
          if (Math.abs(p.x - b.x) < 0.5 && Math.abs(p.y - b.y) < 0.5) return b;
          changed = true;
          return { ...b, x: Math.round(p.x), y: Math.round(p.y) };
        });
        if (changed) bedsRef.current = settled;
      }

      const entries = settingsRef.current.pets;
      const bedInputs = toPetBedInputs(bedsRef.current, petScale);
      const propInputs = propsStageRef.current?.inputs(areasNow, petScale) ?? [];
      orderPropsRef.current = propInputs;
      const paintThread = (thread: ThreadedToyHandle | null, output: ToyOutput) => {
        if (!thread) return;
        const area = monitorAt(output.x, output.y - 1, areasNow) ?? nearestWorkArea(output.x, output.y, areasNow);
        return thread.paint(output, dtSeconds, area.y + area.h);
      };
      const activeLure = paintThread(toyThreadRef.current, toyStep.output);
      // Step any extra simultaneous toys with the exact same multi-monitor physics
      if (focusRunningRef.current && extraToysRef.current.length > 0) {
        extraToysRef.current = [];
        setExtraToys([]);
        setToySizes(({ active }) => active === undefined ? {} : { active });
      }
      const extraToyInputs: Array<{ uid: string; ref: (typeof extraToysRef.current)[number]; input: NonNullable<ReturnType<typeof toPetToyInput>> }> = [];
      let anyExtraDragging = false;
      for (const extra of extraToysRef.current) {
        const ptrs = extra.pending;
        if (ptrs.length > 0) extra.pending = [];
        const step = stepToy(
          extra.stateRef.current,
          {
            cursor: cursorRef.current,
            windows: windowsRef.current,
            workAreas: workAreasRef.current,
            orb: orbRectRef.current,
            focusRunning: focusRunningRef.current,
            fullscreen: fullscreenRef.current,
            enabled: settingsRef.current.enabled,
            rested: settingsRef.current.rested,
            scale: settingsRef.current.scale,
            toySize: toySizesRef.current[extra.uid] ?? settingsRef.current.toySize,
            perchOnWindows: settingsRef.current.perchOnWindows,
            pointerEvents: ptrs,
            propSurfaces: propsStageRef.current?.surfaces(settingsRef.current.scale),
          },
          dtSeconds,
        );
        extra.stateRef.current = step.state;
        if (step.state.kind === 'none') {
          removeExtraToy(extra.uid);
          continue;
        }
        if (step.output.hidden && extra.wrap) extra.wrap.style.visibility = 'hidden';
        if (step.state.dragging) anyExtraDragging = true;
        if (extra.wrap && !step.output.hidden && step.output.kind !== 'none') {
          extra.wrap.style.visibility = '';
          extra.wrap.style.pointerEvents = '';
          delete extra.wrap.dataset.biteAttached;
          extra.wrap.style.transform = `translate3d(${step.output.renderX}px, ${step.output.renderY}px, 0)`;
          extra.wrap.style.width = `${step.output.w}px`;
          extra.wrap.style.height = `${step.output.h}px`;
          extra.wrap.style.zIndex = `${1003 + Math.round(step.state.y) * 4}`;
        }
        if (extra.img && !step.output.hidden && step.output.kind !== 'none') {
          const angle = step.output.kind === 'feather' ? step.output.facing * step.output.angleDeg : step.output.angleDeg;
          extra.img.style.transform = `rotate(${angle.toFixed(1)}deg) scaleX(${step.output.facing})`;
        }
        const inp = toPetToyInput(step.state, step.output);
        const lure = paintThread(extra.thread, step.output);
        if (inp) extraToyInputs.push({ uid: extra.uid, ref: extra, input: { ...inp, ...lure } });
      }
      const previous = entries.map((entry) => socialSnapshot(entry.id, entry.kind, actorsRef.current.get(entry.id)!.state,
        petScale * (entry.size ?? 1), areasNow, windowsRef.current, bedInputs));
      if (!entries.some((entry) => entry.id === toyOwnerRef.current) || toyStep.state.kind === 'none' || toyStep.state.dragging || actorsRef.current.get(toyOwnerRef.current ?? '')?.state.mode === 'held') toyOwnerRef.current = null;
      const toyInput = toPetToyInput(toyStep.state, toyStep.output);
      if (toyInput && activeLure) Object.assign(toyInput, activeLure);
      // N1: food nobody wants yet (all full) must not freeze social play or count as a toy for sounds.
      const foodIgnoredByAll = toyInput?.kind === 'treat' && entries.every((entry) =>
        petIgnoresFood(actorsRef.current.get(entry.id)!.state, { toy: toyInput, settings: settingsRef.current }));
      const sharedToy = foodIgnoredByAll ? null : toyInput;
      const request = requestedInteractionRef.current;
      const force = request && request.nonce !== lastInteractionNonceRef.current ? request.kind : null;
      if (request) lastInteractionNonceRef.current = request.nonce;
      if (force) previewClipRef.current = null;
      const social = stepPetSocial(socialRef.current, {
        pets: previous, settings: settingsRef.current, toy: sharedToy, toyOwnerId: toyOwnerRef.current,
        props: propInputs, fullscreen: fullscreenRef.current, focusRunning: focusRunningRef.current, focusJustCompleted: completedPulse || timerCallId !== null, force,
      }, dtSeconds);
      socialRef.current = social.state;
      toyOwnerRef.current = social.toyOwnerId;
      // Multi-pet toy sharing: if the ball rolled near another awake pet while the old owner is far away, hand off the turn
      if (
        entries.length > 1 &&
        !social.state.active.length &&
        toyInput?.kind === 'yarn' &&
        toyInput.interested &&
        !toyInput.dragging &&
        toyOwnerRef.current
      ) {
        const curOwner = actorsRef.current.get(toyOwnerRef.current);
        const ownerDist = curOwner ? Math.hypot(curOwner.state.x - toyInput.x, curOwner.state.y - toyInput.y) : Infinity;
        if (ownerDist > 260 * petScale) {
          let bestId: string | null = null;
          let bestDist = 140 * petScale;
          for (const e of entries) {
            if (e.id === toyOwnerRef.current) continue;
            const a = actorsRef.current.get(e.id);
            if (!a || ['held', 'sleep', 'nap', 'lie_down', 'orb_nap', 'hidden'].includes(a.state.mode)) continue;
            const d = Math.hypot(a.state.x - toyInput.x, a.state.y - toyInput.y);
            if (d < bestDist) { bestDist = d; bestId = e.id; }
          }
          if (bestId) toyOwnerRef.current = bestId;
        }
      }
      const debugPets: DeskPetDebugSnapshot[] = [];
      const callEvents: CallBadgeEvent[] = [];
      let anyHeld = false;
      const bitesThisFrame = new Map<string, string>();
      const bitePaint: Array<() => void> = [];
      for (const entry of entries) {
        const actor = actorsRef.current.get(entry.id)!;
        const ownScale = petScale * (entry.size ?? 1);
        const pointerEvents = actor.pending;
        actor.pending = [];
        const frozen = entry.id === entries[0].id ? previewRef.current?.pose : undefined;
        // Multi-toy: pick the nearest interested/active toy for this pet across primary + extra toys
        let petToyInput: typeof toyInput = null;
        let chosenExtraToy: (typeof extraToyInputs)[number] | null = null;
        let targetId: string | undefined;
        const priority = (toy: NonNullable<typeof toyInput>, id: string) => {
          if (toy.kind === 'treat') {
            const stepOwner = bitesThisFrame.get(id);
            const owner = biteOwners.get(id);
            if ((stepOwner && stepOwner !== entry.id) || (owner && owner !== entry.id && actorsRef.current.get(owner)?.state.mode === 'eat')) return Infinity;
            if (petIgnoresFood(actor.state, { toy, settings: settingsRef.current })) return Infinity;
          }
          if (toy.kind === 'yarn' && !toy.interested && !toy.dragging) return Infinity;
          const distance = Math.hypot(toy.x - actor.state.x, toy.y - actor.state.y);
          const motion = toy.kind === 'feather' ? toy.featherSpeed : Math.hypot(toy.vx, toy.vy);
          const activity = toy.dragging ? 100 : Math.min(90, motion * .14);
          const food = toy.kind === 'treat' && needsEnabled(settingsRef.current) ? (1 - actor.state.fullness) * 160 : 0;
          const previous = toyTargets.current.get(entry.id) === id ? (actor.state.mode === 'pounce' || actor.state.mode === 'eat' ? 1000 : 48) : 0;
          return distance - (activity + food + previous) * ownScale;
        };
        let bestScore = toyInput ? priority(toyInput, 'active') : Infinity;
        if (toyInput && Number.isFinite(bestScore)) {
          petToyInput = toyInput;
          targetId = 'active';
        }
        for (const ex of extraToyInputs) {
          const score = priority(ex.input, ex.uid);
          if (score < bestScore) {
            bestScore = score;
            petToyInput = ex.input;
            chosenExtraToy = ex;
            targetId = ex.uid;
          }
        }
        if (targetId) toyTargets.current.set(entry.id, targetId);
        else toyTargets.current.delete(entry.id);
        const mail = mailRef.current;
        const deliveryOrb = orbRectRef.current;
        const deliveryCenterX = deliveryOrb ? deliveryOrb.x + deliveryOrb.w / 2 : 0;
        const deliveryArea = deliveryOrb ? (areasNow.length ? areasNow : windowAreaFallback())
          .find((wa) => deliveryCenterX >= wa.x && deliveryCenterX <= wa.x + wa.w) : undefined;
        const canDeliver = mail.toy.nonce !== null && mail.carrier === entry.id &&
          !focusRunningRef.current && !settingsRef.current.rested;
        const deliveryTarget = !canDeliver ? null : mail.toy.phase === 'opening' && mail.point && performance.now() - mail.toy.at >= 2700
          ? { token: 'mail-pickup-' + mail.toy.nonce, x: mail.point.x - 40, y: mail.point.y,
              windowId: null, faceX: mail.point.x }
          : mail.toy.phase === 'carrying' && deliveryOrb && deliveryArea
            ? { token: 'mail-deliver-' + mail.toy.nonce, x: Math.max(deliveryArea.x + 36, Math.min(deliveryArea.x + deliveryArea.w - 36, deliveryCenterX)),
                y: deliveryArea.y + deliveryArea.h, windowId: null, faceX: deliveryCenterX }
            : null;
        const pendingOrder = pendingOrderRef.current;
        if (pendingOrder && pendingOrder.petId === entry.id && nowMs > pendingOrder.untilMs) {
          pendingOrderRef.current = null;
          if (playPropRef.current?.nonce === pendingOrder.nonce) playPropRef.current = { id: '', nonce: pendingOrder.nonce };
          showCommandCue('No available action', pendingOrder.x, pendingOrder.y, false);
        }
        const { state, output } = frozen && actor.output ? { state: actor.state, output: actor.output } : stepPetBrain(actor.state, {
          petId: entry.id, kind: entry.kind, others: previous.filter((peer) => peer.id !== entry.id), toyOwnerId: chosenExtraToy ? null : toyOwnerRef.current, social: social.directives[entry.id],
          approach: deliveryTarget ?? social.approaches[entry.id], watchPeerX: social.watch[entry.id],
          cursor: cursorRef.current, windows: windowsRef.current, workAreas: workAreasRef.current,
          orb: orbRectRef.current, focusRunning: focusRunningRef.current, focusJustCompleted: completedPulse || entry.id === timerCallId,
          pointerEvents, fullscreen: fullscreenRef.current, settings: settingsRef.current, catScale: ownScale,
          toy: petToyInput, beds: bedInputs, props: propInputs, camera: cameraRef.current, playProp: playPropRef.current, nowMs: Date.now(),
          lookAt: lookAtRef.current,
          cartCrash: cartCrashRef.current,
        }, dtSeconds);
        if (output.propFx?.kind === 'knock' && output.propFx.seq !== actor.output?.propFx?.seq) {
          const knocked = propInputs.find((p) => p.id === output.propFx!.id);
          if (knocked) lookAtRef.current = { nonce: (lookAtRef.current?.nonce ?? 0) + 1, x: knocked.x, y: knocked.y, sourcePetId: entry.id };
        }
        actor.state = state;
        actor.output = output;
        const order = pendingOrderRef.current;
        if (order && order.petId === entry.id && state.playPropNonce === order.nonce) {
          pendingOrderRef.current = null;
          const accepted = state.ownerOrderAcceptedNonce === order.nonce;
          showCommandCue(accepted ? order.text : 'No available action', order.x, order.y, accepted);
        }
        // Call-cursor badge: only outputs stepped this frame (a frozen preview pose reuses an old one).
        if (!frozen && output.shakeCall) callEvents.push({ petId: entry.id, signal: output.shakeCall });
        if (output.cameraTrigger) {
          cameraRef.current = {
            id: output.cameraTrigger.id,
            x: output.cameraTrigger.x,
            y: output.cameraTrigger.y,
            nonce: (cameraRef.current?.nonce ?? 0) + 1,
            sourcePetId: entry.id,
          };
        }
        if (output.propCooldown) {
          const { id, nextAtMs } = output.propCooldown;
          if ((settingsRef.current.nextPropFeedAtMs?.[id] ?? 0) < nextAtMs) {
            const next = { ...settingsRef.current.nextPropFeedAtMs, [id]: nextAtMs };
            settingsRef.current = { ...settingsRef.current, nextPropFeedAtMs: next };
            updateSettings({ nextPropFeedAtMs: next });
          }
        }
        if (output.toyReaction && chosenExtraToy) {
          chosenExtraToy.ref.stateRef.current = applyToyReaction(chosenExtraToy.ref.stateRef.current, output.toyReaction, petScale);
        } else if (output.toyReaction && (!toyOwnerRef.current || toyOwnerRef.current === entry.id)) {
          toyOwnerRef.current = entry.id;
          // N1: a hungry pet waiting nearby gets a share when the other finishes (they take turns).
          const food = output.toyReaction.kind === 'ate_treat' && needsEnabled(settingsRef.current) ? getFoodSpec(toyStateRef.current.itemId) : undefined;
          if (food) {
            const peers = entries.filter((e) => e.id !== entry.id).map((e) => {
              const a = actorsRef.current.get(e.id)!;
              return { id: e.id, x: a.state.x, y: a.state.y, fullness: a.state.fullness, asleep: ['sleep', 'nap', 'lie_down', 'orb_nap', 'hidden'].includes(a.state.mode) };
            });
            for (const id of shareTargets({ id: entry.id, x: state.x, y: state.y }, peers, petScale)) {
              const a = actorsRef.current.get(id)!;
              a.state = { ...a.state, fullness: clamp01(a.state.fullness + foodShare(food.fullness)) };
            }
          }
          toyStateRef.current = applyToyReaction(toyStateRef.current, output.toyReaction, petScale);
          // Multi-pet pass-and-share: after batting/nudging a ball, hand the next turn to a nearby peer
          if (
            entries.length > 1 &&
            !social.state.active.length &&
            (output.toyReaction.kind === 'swat_yarn' || output.toyReaction.kind === 'pounce_yarn' || output.toyReaction.kind === 'nudge_yarn')
          ) {
            const batDir = output.toyReaction.facing;
            const candidates = entries
              .filter((e) => e.id !== entry.id)
              .map((e) => ({ id: e.id, state: actorsRef.current.get(e.id)?.state }))
              .filter((p): p is { id: string; state: NonNullable<typeof p.state> } =>
                !!p.state && !['held', 'sleep', 'nap', 'lie_down', 'orb_nap', 'hidden'].includes(p.state.mode),
              );
            if (candidates.length > 0) {
              candidates.sort((a, b) => {
                const aAhead = (a.state.x - state.x) * batDir > 0 ? 0 : 1;
                const bAhead = (b.state.x - state.x) * batDir > 0 ? 0 : 1;
                if (aAhead !== bAhead) return aAhead - bAhead;
                return Math.hypot(a.state.x - state.x, a.state.y - state.y) - Math.hypot(b.state.x - state.x, b.state.y - state.y);
              });
              toyOwnerRef.current = candidates[0].id;
            }
          }
        }
        anyHeld ||= state.mode === 'held';
        const bedSupport = output.bedId ? bedsRef.current.find(b => bedInstanceId(b) === output.bedId) : undefined;
        const yaw = fineYawRef.current;
        let renderOutput = bedSupport ? {
          ...output,
          supportYawDeg: yaw?.type === 'bed' && yaw.id === output.bedId ? yaw.rotation : bedSupport.rotation ?? 0,
          supportPitchDeg: bedSupport.rotationX ?? 0,
          supportRollDeg: bedSupport.rotationZ ?? 0,
        } : output;
        const cue=workCues.current.get(entry.id);
        const showWorkCue=cue && cue.until>nowMs && !frozen && !output.hidden && !focusRunningRef.current && !settingsRef.current.rested && !pointerEvents.length && state.mode==='ground_idle';
        if (cue && cue.until<=nowMs) workCues.current.delete(entry.id);
        if (showWorkCue) renderOutput={...renderOutput,clip:cue.clip,loop:false,yawMode:previewYawModeForClip(cue.clip)};
        const preview = previewClipRef.current;
        if (preview && !output.hidden && !pointerEvents.length && !focusRunningRef.current && state.mode !== 'held') {
          renderOutput = { ...renderOutput, clip: preview.clip, loop: preview.loop, yawMode: previewYawModeForClip(preview.clip) };
        } else if (pointerEvents.length || output.hidden || focusRunningRef.current) previewClipRef.current = null;
        if (frozen) {
          renderOutput = { ...output, x: window.innerWidth / 2, y: window.innerHeight / 2 + 100 * ownScale,
            facing: 1, clip: frozen.clip, loop: false, previewTimeSec: frozen.seconds,
            yawMode: previewRef.current?.yaw ?? 'profile', lookYawDeg: 0, tiltDeg: 0, squash: 0, fx: [] };
        }
        paintPetActor(actor, renderOutput, ownScale, entry.kind, areasNow);
        // SFX1: hand the rendered frame to the sound tracker (never throws; frozen preview poses stay silent).
        const timerCallOwnsSound = entry.id === timerCall?.id && state.mode === 'celebrate';
        if (!frozen && !showWorkCue && !timerCallOwnsSound) sounds.observe(entry.id, entry.kind, renderOutput, dtSeconds);
        if (!output.hidden) {
          actor.pushFx(renderOutput.fx);
          actor.renderer?.renderFrame(nowMs, renderOutput, dtSeconds, document.hidden);
        }
        const biteKind = !frozen && petToyInput?.kind === 'treat' ? output.toyReaction?.kind : undefined;
        if (targetId && (biteKind === 'eating_treat' || biteKind === 'ate_treat')) {
          const id = targetId;
          const extra = chosenExtraToy?.ref;
          bitesThisFrame.set(id, entry.id);
          bitePaint.push(() => {
            const food = extra?.wrap ?? (id === 'active' ? toyWrapRef.current : null);
            if (!food || output.hidden) return;
            if (biteKind === 'ate_treat') {
              food.style.visibility = 'hidden';
              delete food.dataset.biteAttached;
              return;
            }
            const layer = actor.renderer?.getBitePoint?.();
            // Only the outer edge touches the muzzle. This keeps the food
            // legible instead of covering her mouth/eyes with a full-size snack.
            const w = Number.parseFloat(food.style.width);
            const h = Number.parseFloat(food.style.height);
            if (!(w > 0 && h > 0)) return;
            const size = Math.min(w * .72, 34 * ownScale);
            const zoom = size / w;
            const x = renderOutput.x + (layer ? layer.x * PET_CANVAS_W - PET_CANVAS_ANCHOR.x : 20 * output.facing) * ownScale;
            const y = renderOutput.y + (layer ? layer.y * PET_CANVAS_H - PET_CANVAS_ANCHOR.y : -65) * ownScale;
            // Small pickups ease into the first bite; after that the food is
            // rigidly attached to the rendered head until the sequence ends.
            const landing = extra?.stateRef.current ?? toyStateRef.current;
            const pickup = clamp01((2.5 - state.eatTimer) / .16);
            const t = pickup * (2 - pickup);
            const dstX = x + 3 * output.facing * ownScale;
            const dstY = y + h * zoom * .22;
            const px = landing.x + (dstX - landing.x) * t;
            const py = landing.y - h / 2 + (dstY - (landing.y - h / 2)) * t;
            const spriteZoom = 1 + (zoom - 1) * t;
            food.style.transform = 'translate3d(' + (px - w / 2) + 'px, ' + (py - h / 2) + 'px, 0) scale(' + spriteZoom + ')';
            food.style.zIndex = String(actorZ(actor) + 3);
            food.style.pointerEvents = 'none';
            food.dataset.biteAttached = entry.id;
          });
        }
        const metrics = actor.renderer?.getMetrics() ?? { drawCount: 0, geometries: 0, textures: 0, canvasWidth: PET_CANVAS_W, canvasHeight: PET_CANVAS_H, loaded: false, webglAvailable: false };
        const interaction = social.state.active.find((i) => i.a === entry.id || i.b === entry.id);
        debugPets.push({
          social: interaction ? { kind: interaction.kind, beat: interaction.beat, a: interaction.a, b: interaction.b } : null,
          id: entry.id, kind: entry.kind, mode: state.mode, clip: renderOutput.clip, x: output.x, y: output.y, hidden: output.hidden,
          fullscreen: fullscreenRef.current, affection: output.mood.affection, joy: output.mood.joy, bondLevel: output.mood.bondLevel,
          activeToy: toyStateRef.current.kind, treatCooldownSec: Math.ceil(toyStateRef.current.treatCooldownSec), bedId: output.bedId ?? null,
          supportYawDeg: renderOutput.supportYawDeg,
          energy: state.energy, fullness: state.fullness, metrics
        });
        actor.debug = debugPets[debugPets.length - 1];
      }
      propsStageRef.current?.paint(actorsRef.current.values(), petScale);
      callBadgeRef.current?.update(nowMs, cursorRef.current, callEvents, entries.map((e) => e.id));
      // SFX1: play this tick's sounds (mix: Sounds toggle, volume, quiet; muted in focus sessions and fullscreen).
      sounds.endFrame({ settings: settingsRef.current, focusRunning: focusRunningRef.current, fullscreen: fullscreenRef.current,
        toy: sharedToy, petIds: entries.map((e) => e.id) });
      if (nowMs - lastNeedsSaveMs >= 30000) { lastNeedsSaveMs = nowMs; saveNeeds(); }
      const preview = previewClipRef.current;
      if (preview && Number.isFinite(preview.remainingSec)) {
        preview.remainingSec -= dtSeconds;
        if (preview.remainingSec <= 0) previewClipRef.current = null;
      }
      const output = actorsRef.current.get(entries[0].id)!.output!;
      const state = actorsRef.current.get(entries[0].id)!.state;
      diagRef.current.mode = state.mode;
      diagRef.current.outX = Math.round(output.x);
      diagRef.current.outY = Math.round(output.y);
      diagRef.current.outHidden = output.hidden;
      if (output.hidden !== lastHidden) { lastHidden = output.hidden; setHidden(output.hidden); }
      if (toyStateRef.current.kind !== lastToyKind) { lastToyKind = toyStateRef.current.kind; setActiveToy(lastToyKind); }
      const nextInteractive = toyStep.output.interactive && toyStateRef.current.kind !== 'none' && !toyStateRef.current.eating;
      if (nextInteractive !== lastToyInteractive) { lastToyInteractive = nextInteractive; setToyInteractive(nextInteractive); }
      const anyToyDragging = toyStateRef.current.dragging || anyExtraDragging;
      if (anyToyDragging !== lastDraggingToy) { lastDraggingToy = anyToyDragging; setDraggingToy(anyToyDragging); }
      setDraggingCarry((prev) => prev === anyHeld ? prev : anyHeld);
      applySharedOutputToDom(toyStep.output);
      if (toyWrapRef.current) {
        if (toyStep.output.kind !== 'none') toyWrapRef.current.style.visibility = '';
        toyWrapRef.current.style.pointerEvents = '';
        delete toyWrapRef.current.dataset.biteAttached;
      }
      for (const id of Array.from(biteOwners.keys())) {
        if (bitesThisFrame.has(id)) continue;
        const food = id === 'active' ? toyStateRef : extraToysRef.current.find(toy => toy.uid === id)?.stateRef;
        if (food?.current.eating) food.current = { ...food.current, eating: false };
      }
      biteOwners = bitesThisFrame;
      bitePaint.forEach(paint => paint());
      if (onDebugRef.current && nowMs - lastDebugPushMs >= 150) {
        lastDebugPushMs = nowMs;
        onDebugRef.current({ ...debugPets[0], pets: debugPets });
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden) {
        saveNeeds();
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        return;
      }
      lastNowMs = performance.now();
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', saveNeeds);
    if (!document.hidden) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', saveNeeds);
      if (rafId) window.cancelAnimationFrame(rafId);
      callBadgeRef.current?.reset();
      saveNeeds();
      sounds.stopAll(); // SFX1
    };
  }, [settings.enabled]);

  // Close context menu on outside click / Escape
  React.useEffect(() => {
    if (!menuPos) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      if (wearEditor || itemSection) {
        menuRef.current?.querySelector<HTMLElement>('[aria-expanded=true]')?.focus({ preventScroll: true });
        setWearEditor(null); setItemSection(null);
      }
      else if (editingFromInventory && menuObject) { setEditingFromInventory(false); setMenuObject(null); }
      else if (menuObject) setMenuPos(null);
      else if (menuPage === 'wear' || menuPage === 'pet-kind') setMenuPage('pet');
      else if (menuPage !== 'main') setMenuPage('main');
      else setMenuPos(null);
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-deskpet-menu]')) return;
      setMenuPos(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [menuPos, menuPage, menuObject, itemSection, wearEditor, editingFromInventory]);

  const openPetMenu = (id: string, x: number, y: number) => {
    setCommandPetId(null);
    setCommandHover(null);
    setOrbMenu(false);
    setMenuPetId(id);
    setMenuPage(isStagePetId(id) ? 'task-stage' : 'main');
    setWearEditor(null);
    setMenuObject(null);
    setEditingFromInventory(false);
    setMenuAnchorRect(actorsRef.current.get(id)?.hitbox?.getBoundingClientRect() ?? null);
    setMenuCustomPos(null);
    setMenuPos({ x, y });
  };
  const openObjectMenu = (
    object: { type: 'bed'; kind: BedKind; id?: string } | { type: 'prop'; id: string } | { type: 'toy'; uid?: string },
    x: number,
    y: number,
    rect?: DOMRect | MenuAvoidRect | null,
    fromInventory = false,
  ) => {
    if (!fromInventory) setOrbMenu(false);
    setEditingFromInventory(false);
    if (object.type === 'prop' && isBoomboxPropId(object.id)) {
      void hydrateDesktopAudioState().catch(() => {});
    }
    setMenuObject(object);
    setMenuAnchorRect(rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } : null);
    if (!fromInventory) setMenuCustomPos(null);
    setMenuPos({ x, y });
  };
  const resizeBed = (kind: BedKind, size: number, id?: string) => {
    if (!id) {
      updateSettings({ bedSizes: { ...settingsRef.current.bedSizes, [kind]: size } });
      return;
    }
    const next = bedsRef.current.map((b) => bedInstanceId(b) === id ? { ...b, size } : b);
    bedsRef.current = next;
    updateSettings({ beds: next });
  };
  const saveBedTransform = (id: string, patch: Partial<Pick<PlacedBed, 'x' | 'y' | 'rotation' | 'rotationX' | 'rotationZ' | 'screenOffsetY' | 'poseX' | 'poseY'>>) => {
    const next = bedsRef.current.map(b => bedInstanceId(b) === id ? { ...b, ...patch } : b);
    bedsRef.current = next;
    updateSettings({ beds: next });
  };
  const savePlacedProps = (props: PlacedProp[], changedBoxLids?: readonly string[]) => {
    if (preview?.props) {
      setPreviewPlacement({ source: preview.props, props });
      return;
    }
    if (!preview) {
      for (const id of changedBoxLids ?? []) {
        savePetItemCustomization(id, { boxClosed: Boolean(props.find((prop) => prop.id === id)?.boxClosed) });
      }
    }
    updateSettings({ props });
  };
  const resizeProp = (id: string, size: number) => {
    const areas = workAreasRef.current.length ? workAreasRef.current : windowAreaFallback();
    const next = (settingsRef.current.props ?? []).map((q) => q.id === id ? { ...q, size } : q);
    if (!preview) savePetItemCustomization(id, { size });
    updateSettings({ props: settleProps(next, areas, settingsRef.current.scale) });
  };
  const updatePropMeta = (id: string, patch: PetItemCustomization) => {
    const next = (settingsRef.current.props ?? []).map((q) => q.id === id ? { ...q, ...patch } : q);
    if (!preview) savePetItemCustomization(id, patch);
    const areas = workAreasRef.current.length ? workAreasRef.current : windowAreaFallback();
    updateSettings({ props: patch.rotation === undefined ? next : settleProps(next, areas, settingsRef.current.scale) });
  };
  const changePlacedPropRotation = (id: string, rotation: number) => {
    const areas = workAreasRef.current.length ? workAreasRef.current : windowAreaFallback();
    const next = (settingsRef.current.props ?? []).map(p => p.id === id ? { ...p, rotation } : p);
    savePlacedProps(settleProps(next, areas, settingsRef.current.scale));
  };
  const previewFineYaw = (type: 'bed' | 'prop', id: string, rotation: number | null) => {
    if (rotation === null) {
      setFineYaw(current => current?.type === type && current.id === id && !current.committed ? null : current);
      return;
    }
    setFineYaw({ type, id, rotation });
  };
  const commitFineYaw = (type: 'bed' | 'prop', id: string, rotation: number) => {
    setFineYaw({ type, id, rotation, committed: true });
    const clear = () => setFineYaw(current =>
      current?.committed && current.type === type && current.id === id && current.rotation === rotation ? null : current);
    if (type === 'bed') {
      const bed = bedsRef.current.find(b => bedInstanceId(b) === id);
      if (!bed) { clear(); return; }
      saveBedTransform(id, { rotation });
      void loadBedSnapshot(bed.kind, rotation, bed.rotationX, bed.rotationZ).then(snapshot => {
        if (rotation || bed.rotationX || bed.rotationZ)
          setAngledBeds(prev => ({ ...prev, [bedSnapshotKey(bed.kind, rotation, bed.rotationX, bed.rotationZ)]: snapshot }));
        else setBedSnapshots(prev => ({ ...prev, [bed.kind]: snapshot }));
      }).catch(() => {}).finally(clear);
    } else {
      const prop = settingsRef.current.props?.find(p => p.id === id);
      changePlacedPropRotation(id, rotation);
      if (id.startsWith('workshop-')) clear();
      else void loadPropSnapshot(id, rotation, prop?.rotationX, prop?.rotationZ).catch(() => {}).finally(() => requestAnimationFrame(clear));
    }
  };
  const applyPlacementWorkshop = (value: PlacedItemTransform) => {
    const studio = placementWorkshop;
    if (!studio) return;
    const areas = workAreasRef.current.length ? workAreasRef.current : windowAreaFallback();
    const scale = settingsRef.current.scale;
    const rotation = normalizePropRotation(value.rotation);
    const rotationX = value.rotationX ?? 0;
    const rotationZ = value.rotationZ ?? 0;
    const clampY = (delta: number) => Math.max(-400, Math.min(0, Math.round(delta)));
    if (studio.type === 'bed') {
      const bed = bedsRef.current.find(b => bedInstanceId(b) === studio.id);
      if (bed) {
        const pos = settleBedOnFloor(value.x, bed.y, areas, getBedDimensions(bed.kind, scale, bed.size, rotation, rotationX, rotationZ));
        saveBedTransform(studio.id, {
          x: Math.round(pos.x), y: Math.round(pos.y), rotation, rotationX, rotationZ, poseX: value.poseX, poseY: value.poseY,
          screenOffsetY: clampY(value.y === studio.value.y ? (bed.screenOffsetY ?? 0) : value.y - pos.y),
        });
      }
    } else {
      const current = settingsRef.current.props ?? [];
      const prop = current.find(p => p.id === studio.id);
      if (prop) {
        const moved = value.x !== studio.value.x || value.y !== studio.value.y;
        const mount = layoutProps(current, scale).get(prop.id);
        const floorY = mount?.floorY ?? prop.y;
        const offsetY = moved && (prop.on || value.y !== studio.value.y)
          ? clampY(value.y - floorY) : prop.screenOffsetY;
        const next = current.map(p => p.id === studio.id ? {
          ...p, ...(moved ? { x: Math.round(value.x), y: floorY, on: undefined, dx: undefined } : {}),
          rotation, rotationX, rotationZ, screenOffsetY: offsetY, poseX: value.poseX, poseY: value.poseY,
        } : p);
        savePlacedProps(settleProps(next, areas, scale));
      }
    }
    setPlacementWorkshop(null);
  };
  const openPlacementWorkshop = (type: 'bed' | 'prop', item: PlacedBed | PlacedProp, itemLabel: string, companionId: string) => {
    const placedBed = type === 'bed' ? item as PlacedBed : undefined;
    const prop = type === 'prop' ? item as PlacedProp : undefined;
    const id = placedBed ? bedInstanceId(placedBed) : prop!.id;
    const scale = settingsRef.current.scale;
    const dirs = workAreasRef.current.length ? workAreasRef.current : windowAreaFallback();
    const at = prop ? layoutProps(settingsRef.current.props ?? [], scale).get(prop.id) : undefined;
    const floor = at?.floorY ?? item.y;
    const x = at?.x ?? item.x;
    const y = at?.baseY ?? (item.y + (item.screenOffsetY ?? 0));
    const rot = normalizePropRotation(item.rotation ?? 0);
    // The Workshop control displays signed angles, but storage and GLB keys use 0–359°.
    const signedRot = rot > 180 ? rot - 360 : rot;
    const dims = placedBed ? getBedDimensions(placedBed.kind, scale, item.size, rot, item.rotationX, item.rotationZ)
      : getPropDimensions(prop!.id, scale, item.size, rot, item.rotationX, item.rotationZ);
    const area = monitorAt(x, floor - 1, dirs) ?? nearestWorkArea(x, floor, dirs);
    const minX = Math.ceil(area.x + dims.halfW + 4);
    const maxX = Math.max(minX, Math.floor(area.x + area.w - dims.halfW - 4));
    const minY = Math.min(y, Math.max(floor - 400, area.y + 4 - dims.top));
    const entry = settingsRef.current.pets.find(p => p.id === companionId) ?? settingsRef.current.pets[0];
    const behaviour = prop ? getPetItem(prop.id)?.behaviour : undefined;
    const acceptsCompanion = !!placedBed || !!prop &&
      (Boolean(getItemPetSurface(prop.id)) || behaviour === 'perch' || behaviour === 'tunnel' || isBoxPropId(prop.id));
    setPlacementWorkshop({
      type, id, itemLabel, value: { x, y, rotation: signedRot, rotationX: item.rotationX ?? 0, rotationZ: item.rotationZ ?? 0, poseX: item.poseX ?? 0, poseY: item.poseY ?? 0 },
      defaults: { x, y: floor, rotation: 0, rotationX: 0, rotationZ: 0, poseX: 0, poseY: 0 },
      bounds: { minX: Math.min(x, minX), maxX: Math.max(x, maxX), minY, maxY: floor },
      previewSrc: placedBed ? bedSnapshot(placedBed).back : undefined,
      previewUrl: placedBed ? BED_SPECS[placedBed.kind].url : getItemManifest(prop!.id)?.glb ?? getPetItem(prop!.id)?.glb,
      companionLabel: entry ? getPetKind(entry.kind).label : undefined,
      showCompanion: !!entry && acceptsCompanion,
    });
    if (prop) {
      void loadPropSnapshot(prop.id, rot, prop.rotationX, prop.rotationZ).then(snap => {
        setPlacementWorkshop(prev => prev?.type === type && prev.id === id ? { ...prev, previewSrc: snap.back } : prev);
      }).catch(() => {});
    }
    setMenuPos(null);
  };
  const useInventoryItem = (item: PetItem, keepMenu = false) => {
    if (!supportsPetItem(item, 'desktop')) return;
    const actor = contextActor();
    const current = settingsRef.current;
    if (item.group === 'wear') {
      const slot = item.behaviour as WearSlot;
      updateSettings({ pets: current.pets.map((pet) => pet.id === menuPetIdRef.current ? { ...pet, wear: { ...pet.wear, [slot]: item.id } } : pet) });
    } else if (item.group === 'place') {
      const props = current.props ?? [];
      const areas = workAreasRef.current.length ? workAreasRef.current : windowAreaFallback();
      const id = nextPropInstanceId(item.id, props.map((prop) => prop.id));
      const prop = placeNewProp(id, actor.state.x, actor.state.y, actor.state.facing, areas, current.scale, props);
      const devSize = getDevItemSizeDefault(id);
      updateSettings({ props: settleProps([...props, { ...applyPetItemCustomization(prop), ...(devSize !== undefined ? { size: devSize } : {}) }], areas, current.scale) });
    } else {
      const kind = item.behaviour as Exclude<ToyKind, 'none'>;
      const itemId = item.id.startsWith('desk-') ? null : item.id;
      spawnExtraToy(kind, itemId);
    }
    if (!keepMenu) setMenuPos(null);
  };
  const companionSoundVolume = settings.soundVolume ?? DEFAULT_SOUND_VOLUME;
  const keycapSoundVolume = settings.sounds === false || focusRunning || companionSoundVolume <= 0 ? 0 : Math.min(1, Math.max(0.28, companionSoundVolume * 2.1));
  const handleContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault(); event.stopPropagation();
    openPetMenu(menuPetIdRef.current, event.clientX, event.clientY);
  };
  const addPet = (kind: PetKind, stayInMenu = false) => {
    const current = settingsRef.current;
    if (current.pets.length >= MAX_DESK_PETS) return;
    const entry = newDeskPetEntry(current.pets, kind);
    const origin = contextActor().state;
    const areas = workAreasRef.current.length ? workAreasRef.current : windowAreaFallback();
    const area = areas.find((a) => origin.x >= a.x && origin.x <= a.x + a.w && origin.y >= a.y && origin.y <= a.y + a.h) ?? areas[0];
    const halfW = getCatDimensions(current.scale, kind).hitHalfW;
    const side = origin.x + 180 > area.x + area.w - halfW ? -1 : 1;
    const x = Math.max(area.x + halfW, Math.min(area.x + area.w - halfW, origin.x + side * 180));
    spawnPositionsRef.current.set(entry.id, { x, y: origin.y });
    updateSettings({ pets: [...current.pets, entry] });
    if (stayInMenu) {
      setMenuPetId(entry.id);
      setMenuPage('pet');
    } else setMenuPos(null);
    return entry.id;
  };

  const openAgentStage = () => { taskScene.activate(); setMenuObject(null); setMenuPage('task-stage'); };
  const taskControls = (allowSpawn=false) => taskCompanionMode ? <TaskCompanionControls key={menuPetId} scene={taskScene} mode={taskCompanionMode}
    preferred={menuPetId} pets={regularSettings.pets.map(p=>({id:p.id,label:petLabel(p.id)}))}
    onSpawn={allowSpawn && settings.pets.length<MAX_DESK_PETS ? kind=>addPet(kind,true) : undefined}
    spawnKinds={allowSpawn ? getAvailablePetKinds() : undefined}/> : null;

  const handleToyPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    setMenuPos(null);
    pendingToyPointerRef.current.push({
      phase: 'down',
      x: event.clientX,
      y: event.clientY,
      time: toyStateRef.current.time + 0.001,
    });
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events in tests may not support pointer capture.
    }
  };

  const handleToyPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.buttons & 1) === 0) return;
    pendingToyPointerRef.current.push({
      phase: 'move',
      x: event.clientX,
      y: event.clientY,
      time: toyStateRef.current.time + 0.002,
    });
  };

  const finishToyPointer = (event: React.PointerEvent<HTMLDivElement>, phase: 'up' | 'cancel') => {
    pendingToyPointerRef.current.push({
      phase,
      x: event.clientX,
      y: event.clientY,
      time: toyStateRef.current.time + 0.003,
    });
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore in synthetic environments.
    }
  };

  // Beds share preview art per kind, but world copies have independent IDs and transforms.
  const addBed = (kind: BedKind, size = settingsRef.current.bedSizes?.[kind] ?? 1) => {
    const current = bedsRef.current;
    if (current.length >= MAX_PLACED_BEDS) return;
    const st = contextActor().state;
    const areas = workAreasRef.current.length > 0 ? workAreasRef.current : windowAreaFallback();
    const next = [...current, placeNewBed(kind, st.x, st.y, st.facing, areas, settingsRef.current.scale, current, size)];
    bedsRef.current = next;
    updateSettings({ beds: next });
  };

  const removeBed = (id: string) => {
    const next = bedsRef.current.filter(b => bedInstanceId(b) !== id);
    bedsRef.current = next;
    updateSettings({ beds: next });
  };

  const handleBedPointerDown = (event: React.PointerEvent<HTMLDivElement>, id: string) => {
    if (event.button === 2) return;
    event.stopPropagation();
    setMenuPos(null);
    const bed = bedsRef.current.find((b) => bedInstanceId(b) === id);
    if (!bed) return;
    bedDragRef.current = {
      id, kind: bed.kind, offX: bed.x - event.clientX, offY: bed.y - event.clientY,
      x: event.clientX, y: event.clientY, ordering: Boolean(selectedForOrder), moved: false,
    };
    if (!selectedForOrder) setDraggingBed(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events in tests may not support pointer capture.
    }
  };

  const handleBedPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = bedDragRef.current;
    if (!drag) return;
    if (drag.ordering && !drag.moved) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) <= 5) return;
      drag.moved = true;
      setCommandHover(null);
      setDraggingBed(true);
    }
    const x = event.clientX + drag.offX;
    const y = event.clientY + drag.offY;
    bedsRef.current = bedsRef.current.map((b) => (bedInstanceId(b) === drag.id ? { ...b, x, y } : b));
  };

  const handleBedPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = bedDragRef.current;
    if (!drag) return;
    bedDragRef.current = null;
    setDraggingBed(false);
    if (drag.ordering && !drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) <= 5) {
      try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* synthetic events */ }
      if (event.type !== 'pointercancel') tryCompanionOrder('bed', drag.id, event.clientX, event.clientY);
      return;
    }
    const areas = workAreasRef.current.length > 0 ? workAreasRef.current : windowAreaFallback();
    const dragBed = bedsRef.current.find((b) => bedInstanceId(b) === drag.id);
    const dims = getBedDimensions(drag.kind, settingsRef.current.scale, dragBed?.size, dragBed?.rotation, dragBed?.rotationX, dragBed?.rotationZ);
    const p = settleBedOnFloor(event.clientX + drag.offX, event.clientY + drag.offY, areas, dims);
    const next = bedsRef.current.map((b) =>
      bedInstanceId(b) === drag.id ? { ...b, x: Math.round(p.x), y: Math.round(p.y) } : b,
    );
    bedsRef.current = next;
    updateSettings({ beds: next });
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore in synthetic environments.
    }
  };

  React.useEffect(() => {
    if (!settings.enabled || typeof window === 'undefined' || !(window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) return;
    const id = window.setInterval(() => {
      const d = diagRef.current;
      const m = contextActor().renderer?.getMetrics();
      const wa = workAreasRef.current[0];
      setDiagText(
        `pet ${d.mode} hidden=${d.outHidden} fs=${fullscreenRef.current} pos=${d.outX},${d.outY} ` +
        `areas=${workAreasRef.current.length}${wa ? `(${Math.round(wa.x)},${Math.round(wa.y)},${Math.round(wa.w)}x${Math.round(wa.h)})` : ''} ` +
        `ev cur=${d.cursorEv} win=${d.windowsEv} wa=${d.areasEv} glb=${m?.loaded} gl=${m?.webglAvailable} ` +
        `view=${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`,
      );
    }, 700);
    return () => window.clearInterval(id);
  }, [settings.enabled]);

  if (!settings.enabled && !orbMenuVisible) {
    return null;
  }

  const menuEntry = settings.pets.find((pet) => pet.id === menuPetId) ?? settings.pets[0];
  const petLabel = (id: string) => {
    const entry = settings.pets.find((pet) => pet.id === id)!;
    const number = settings.pets.filter((pet) => pet.kind === entry.kind).findIndex((pet) => pet.id === id) + 1;
    return getPetKind(entry.kind).label + (number > 1 ? ` ${number}` : '');
  };
  const placedBeds = mounted ? settings.beds ?? [] : [];
  const activeThreadStyle = toyThreadStyle(activeToy, activeItemId);
  const saveSizeBaseline = (id: string, name: string, size: number) => {
    if (!calibration) return;
    if (!saveDevItemSizeDefault(id, size)) {
      setSizeCalibrationNotice('Could not save this default size.');
      return;
    }
    const props = settingsRef.current.props;
    if (props?.some(p => baseItemId(p.id) === baseItemId(id) && p.size === undefined)) {
      updateSettings({ props: props.map(p => baseItemId(p.id) === baseItemId(id) ? { ...p, size: p.size ?? 1 } : p) });
    }
    setSizeCalibrationNotice(name + ' is now 100%. New copies use this size.');
  };
  const rows = calibration ? [
    ...placedBeds.map(b => {
      const d = getBedDimensions(b.kind, settings.scale, b.size, b.rotation, b.rotationX, b.rotationZ);
      return { key: 'bed-' + bedInstanceId(b), name: BED_SPECS[b.kind].label, w: d.w, h: d.h, size: b.size ?? 1, base: settings.bedSizes?.[b.kind] ?? 1 };
    }),
    ...(settings.props ?? []).map(p => {
      const d = getPropDimensions(p.id, settings.scale, p.size, p.rotation, p.rotationX, p.rotationZ);
      return { key: 'prop-' + p.id, name: getPetItem(p.id)?.displayName ?? p.id, w: d.w, h: d.h, size: p.size ?? 1, base: getPetItemSpawnSize(p.id) };
    }),
    ...(activeToy === 'none' ? [] : [{ key: 'active', kind: activeToy, itemId: activeItemId }])
      .concat(extraToys.map(t => ({ key: t.uid, kind: t.kind, itemId: t.itemId })))
      .map(t => {
        const itemId = t.itemId ?? builtinToyItemId(t.kind);
        const size = toySizes[t.key] ?? settings.toySize;
        const d = getToyDimensions(t.kind, settings.scale, size, t.itemId);
        return { key: 'toy-' + t.key, name: getPetItem(itemId)?.displayName ?? t.kind, w: d.w, h: d.h, size, base: getPetItemSpawnSize(itemId, settings.toySize) };
      }),
  ] : [];
  const widest = Math.max(1, ...rows.map(r => r.w));
  const editInventoryObject = (object: NonNullable<typeof menuObject>) => {
    if (menuPos) openObjectMenu(object, menuPos.x, menuPos.y, menuAnchorRect, true);
    setEditingFromInventory(true);
  };
  const screenItemRows: PlacedItemRow[] = !menuPos || (menuPage !== 'main' && menuPage !== 'placed') ? [] : [
    ...(settings.props ?? []).map(prop => {
      const item = getPetItem(prop.id);
      return {
        key: 'prop-' + prop.id, name: item?.displayName ?? 'Furniture',
        detail: prop.locked ? 'Furniture · Locked' : prop.on ? 'Furniture · Stacked' : 'Furniture',
        thumbnail: item?.icon,
        edit: () => editInventoryObject({type:'prop',id:prop.id}),
        stow: () => updateSettings({ props: removeProp(settingsRef.current.props ?? [], prop.id,
          workAreasRef.current.length ? workAreasRef.current : windowAreaFallback(), settingsRef.current.scale) }),
      };
    }),
    ...placedBeds.map(bed => ({
      key: 'bed-' + bedInstanceId(bed), name: BED_SPECS[bed.kind].label, detail: 'Bed',
      thumbnail: bedSnapshots[bed.kind].back,
      edit: () => editInventoryObject({type:'bed',id:bedInstanceId(bed),kind:bed.kind}),
      stow: () => removeBed(bedInstanceId(bed)),
    })),
    ...[...(activeToy === 'none' ? [] : [{ uid: undefined, kind: activeToy, itemId: activeItemId }]), ...extraToys].map(toy => {
      const item = getPetItem(toy.itemId ?? builtinToyItemId(toy.kind));
      return { key: 'toy-' + (toy.uid ?? 'active'), name: item?.displayName ?? 'Toy', detail: toy.kind === 'treat' ? 'Food' : 'Toy',
        thumbnail: item?.icon,
        edit: () => editInventoryObject({type:'toy',uid:toy.uid}),
        stow: () => toy.uid ? removeExtraToy(toy.uid) : stowActiveToy() };
    }),

  ];
  const bedRect = (b: PlacedBed) => {
    const live = bedsRef.current.find((x) => bedInstanceId(x) === bedInstanceId(b)) ?? b;
    const yaw = activeFineYaw?.type === 'bed' && activeFineYaw.id === bedInstanceId(b) ? activeFineYaw.rotation : live.rotation;
    const d = getBedDimensions(b.kind, settings.scale, live.size, yaw, live.rotationX, live.rotationZ);
    return {
      width: Math.round(d.w),
      height: Math.round(d.h),
      transform: `translate3d(${Math.round(live.x + d.left)}px, ${Math.round(live.y + (live.screenOffsetY ?? 0) + d.top)}px, 0)`,
    };
  };

  return (
    <div
      // Only the Companion UI owns this surface; the overlay itself is pointer-transparent.
      // Use capture so a child can still open its game menu or stop bubbling.
      onContextMenuCapture={(event) => {
        const target = event.target;
        if (target instanceof Element && event.currentTarget.contains(target) &&
          !target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), a[href]')) {
          event.preventDefault();
        }
      }}
      onPointerOver={selectedForOrder ? event => {
        const node = (event.target as Element).closest('[data-pet-order-action]');
        const action = node?.getAttribute('data-pet-order-action');
        if (!action) return;
        setCommandHover({ text: action, x: event.clientX, y: event.clientY });
      } : undefined}
      onPointerOut={selectedForOrder ? event => {
        const node = (event.target as Element).closest('[data-pet-order-action]');
        if (node && !(event.relatedTarget instanceof Node && node.contains(event.relatedTarget))) setCommandHover(null);
      } : undefined}
      data-testid="desk-pet-layer"
      aria-hidden={hidden}
      className="pointer-events-none fixed inset-0 z-20 overflow-hidden"
      style={{ display: hidden ? 'none' : undefined }}
    >
      <input
        ref={boomboxFileInputRef}
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length === 0) return;
          const ok = await saveBackgroundMusic(files);
          if (ok) {
            setAudioState(getDesktopAudioState());
            if (!getDesktopAudioState().musicPlaying) {
              await playBackgroundMusic();
            }
          }
        }}
      />
      {calibration && <aside aria-label="Item size comparison" style={sizeComparisonRight ? { right: 16 } : { left: 16 }} className="pointer-events-auto tauri-interactive fixed bottom-5 z-[100] max-h-[44vh] w-[min(300px,calc(100vw-32px))] overflow-auto rounded-2xl border border-[var(--sk-border)] bg-[var(--sk-surface-raised)] p-3 text-sm text-[var(--sk-ink)] shadow-lg">
        <header className="flex items-center justify-between gap-2">
          <strong>Compare item sizes</strong>
          <button type="button" aria-label={sizeComparisonRight ? "Move comparison to the left" : "Move comparison to the right"} className="ml-auto rounded-lg px-2 py-1 text-xs" onClick={() => setSizeComparisonRight(!sizeComparisonRight)}>{sizeComparisonRight ? "Move left" : "Move right"}</button>
          <button type="button" aria-label="Exit size calibration" className="rounded-lg px-2 py-1" onClick={() => setSizeCalibration(false)}><X size={17} /></button>
        </header>
        <p className="my-1 text-[11px] leading-snug">Place or spawn items side by side. Right-click to resize or save the current size as 100%. Existing copies stay the same.</p>
        {rows.length ? <ul aria-label="Placed item measurements" className="mt-2 space-y-1.5">
          {rows.map(r => <li key={r.key} className="rounded-md bg-[var(--sk-surface)] px-2 py-1" data-size-comparison-item={r.key}>
            <div className="flex items-center justify-between gap-2 text-[11px]"><span className="truncate" title={r.name}>{r.name}</span><span className="shrink-0 tabular-nums">{Math.round(r.w)} × {Math.round(r.h)} px · {Math.round(r.size / r.base * 100)}%</span></div>
            <div aria-hidden="true" className="mt-1 h-1 rounded-full bg-[var(--sk-accent)]" style={{ width: (r.w / widest * 100) + '%' }} />
          </li>)}
        </ul> : <p className="mt-2 text-xs">No items placed yet. Add an item from Inventory.</p>}
        {sizeCalibrationNotice && <p role="status" className="mt-2 text-xs font-semibold">{sizeCalibrationNotice}</p>}
      </aside>}
      {diagText ? (
        <div style={{ position: 'fixed', left: 6, bottom: 6, zIndex: 99, font: '11px monospace', padding: '2px 6px', background: 'var(--sk-surface-raised)', color: 'var(--sk-ink)', pointerEvents: 'none', display: 'block' }}>{diagText}</div>
      ) : null}
      {draggingCarry || draggingToy || draggingBed || draggingProp || mailScene.dragging ? <div className="deskorb-dragshield tauri-interactive" style={{ zIndex: 99999 }} /> : null}

      {selectedForOrder && (
        <div data-pet-order-instruction role="status"
          className="pointer-events-none absolute left-1/2 top-3 z-[95] -translate-x-1/2 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-cyan-50 shadow-lg">
          {petLabel(selectedForOrder)} selected · Choose an item · Esc to cancel
        </div>
      )}
      {(commandCue || (selectedForOrder && commandHover)) && (() => {
        const cue = (commandCue || commandHover)!;
        return <div data-pet-order-cue={commandCue?.accepted ? 'accepted' : commandCue ? 'unavailable' : 'target'}
          role={commandCue ? 'status' : undefined}
          className="pointer-events-none fixed z-[96] max-w-[215px] -translate-y-full rounded-lg border border-cyan-100/40 bg-slate-900 px-2 py-1 text-xs font-semibold text-cyan-50 shadow"
          style={{ left: Math.max(4, Math.min(cue.x + 12, window.innerWidth - 220)), top: Math.max(36, cue.y - 10) }}>
          {commandCue?.accepted ? '✓ ' : ''}{cue.text}
        </div>;
      })()}
      {mounted && !hidden && mailboxToy?.placed && mailScene.point &&
        <MailboxToy phase={mailScene.toy.phase} point={mailScene.point} status={mailboxToy.status} demo={mailboxToy.demo}
          onOpen={mailboxToy.open} onDrag={mailScene.setDragging} place={mailScene.place} />}
      {mounted ? <DeskPetProps ref={propsStageRef} placed={settings.props ?? []} scale={settings.scale} hidden={hidden}
        fineYaw={activeFineYaw?.type === 'prop' ? activeFineYaw : null}
        save={savePlacedProps} onMenu={(id, x, y, rect) => { setUsageBloomAnchor(null); openObjectMenu({ type: 'prop', id }, x, y, rect); }} onDragging={setDraggingProp}
        soundVolume={keycapSoundVolume}
        musicPlaying={audioState.musicPlaying}
        onUsageBloomOpen={(display, id) => { setMenuPos(null); setUsageBloomAnchor(current => current?.id === id ? null : { ...display, id }); }}
        onBoomboxAction={handleBoomboxAction}
        onBoomboxOpen={(id, anchor) => {
          setMenuPos(null);
          setRadioMobile({ id, anchor });
          void hydrateDesktopAudioState();
        }}
        onCartCrash={(info) => { cartCrashRef.current = { ...info, nonce: (cartCrashRef.current?.nonce ?? 0) + 1 }; }}
        onCamera={(p) => { cameraRef.current = { id: p.id, x: p.x, y: p.y - getCatDimensions(settings.scale).hitH * .25, nonce: (cameraRef.current?.nonce ?? 0) + 1 }; }}
        ordering={Boolean(selectedForOrder)} orderLabel={selectedForOrder ? id => orderActionFor('prop', id) : undefined}
        onOrder={selectedForOrder ? (p, x, y) => tryCompanionOrder('prop', p.id, x, y) : undefined}
        onPlay={(p) => requestPropPlay(p.id, p)} /> : null}
      {usageBloomAnchor && !hidden && <UsageBloomPanel key={usageBloomAnchor.id} source={usageBloomAnchor.source} anchor={usageBloomAnchor.rect} workAreas={workAreasRef.current} onClose={() => setUsageBloomAnchor(null)}
        onContextMenu={event => {
          event.preventDefault(); event.stopPropagation();
          setUsageBloomAnchor(null);
          const { id, rect } = usageBloomAnchor;
          openObjectMenu({ type: 'prop', id }, event.clientX, event.clientY, new DOMRect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top));
        }} />}
      {radioMobile && !hidden ? (
        <RadioMobilePlayer anchorTop={radioMobile.anchor.top} audio={audioState} onAction={handleBoomboxAction}
          onAdd={() => boomboxFileInputRef.current?.click()}
          onClose={() => setRadioMobile(null)}
          onSettings={() => {
            const { id, anchor } = radioMobile;
            setRadioMobile(null);
            openObjectMenu({ type: 'prop', id }, anchor.left + anchor.width / 2, anchor.top, anchor);
          }} />
      ) : null}
      {/* Beds (pre-rendered images; drag to move, right-click for the menu) */}
      {!hidden
        ? placedBeds.map((b) => {
          const modelStatus = bedSnapshot(b).loadStatus;
          const live = activeFineYaw?.type === 'bed' && activeFineYaw.id === bedInstanceId(b) && liveBedYawReady;
          return <div
            key={`bed-${bedInstanceId(b)}`}
            ref={(el) => {
              const id = bedInstanceId(b);
              if (el) bedBackRefs.current[id] = el;
              else delete bedBackRefs.current[id];
            }}
            data-testid={`deskpet-bed-${bedInstanceId(b)}`}
            data-bed-kind={b.kind}
            data-bed-model={live ? 'ready' : modelStatus ?? 'ready'}
            data-pet-order-action={orderActionFor('bed', bedInstanceId(b))}
            data-bed-id={bedInstanceId(b)}
            data-bed-rotation={activeFineYaw?.type === 'bed' && activeFineYaw.id === bedInstanceId(b) ? activeFineYaw.rotation : b.rotation ?? 0}
            aria-label={BED_SPECS[b.kind].label}
            className="pointer-events-none absolute left-0 top-0 touch-none select-none"
            style={{ ...bedRect(b), cursor: draggingBed ? 'grabbing' : orderActionFor('bed', bedInstanceId(b)) ? 'crosshair' : 'grab' }}
            onPointerDown={(e) => handleBedPointerDown(e, bedInstanceId(b))}
            onPointerMove={handleBedPointerMove}
            onPointerUp={handleBedPointerUp}
            onPointerCancel={handleBedPointerUp}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); openObjectMenu({ type: 'bed', kind: b.kind, id: bedInstanceId(b) }, e.clientX, e.clientY, e.currentTarget.getBoundingClientRect()); }}
          >
            <span aria-hidden="true" data-pet-bed-hit className="deskorb-interactive tauri-interactive pointer-events-auto absolute touch-none" {...bodyHitProps(b.kind === 'unity-room-bed' ? 'bed-room' : 'bed-rim', { inset: '5% 4% 6%' })} />
            <img
              src={bedSnapshot(b).back}
              alt=""
              draggable={false}
              className="pointer-events-none block h-full w-full select-none"
              style={{ visibility: activeFineYaw?.type === 'bed' && activeFineYaw.id === bedInstanceId(b) && liveBedYawReady ? 'hidden' : undefined }}
            />
            {activeFineYaw?.type === 'bed' && activeFineYaw.id === bedInstanceId(b) ? (
              <PlacedItemLiveYaw item={{ type: 'bed', kind: b.kind }} rotation={activeFineYaw.rotation} rotationX={b.rotationX} rotationZ={b.rotationZ}
                onReady={setLiveBedYawReady} frontCanvas={bedYawFrontCanvas} />
            ) : null}
            {!live && modelStatus && <div className="pointer-events-none absolute inset-x-0 bottom-2 z-20 flex justify-center">
              <div className="flex max-w-[calc(100vw-24px)] items-center gap-1 rounded-lg border border-slate-500 bg-slate-950/95 px-2 py-1 text-[11px] leading-snug text-white shadow-lg" onPointerDown={e => e.stopPropagation()}>
                <span role="status" className="flex items-center gap-1 whitespace-nowrap">
                  {modelStatus === 'loading' && <span aria-hidden="true" className="h-3 w-3 rounded-full border-2 border-slate-500 border-t-sky-200 motion-safe:animate-spin" />}
                  {modelStatus === 'loading' ? 'Loading model…' : modelStatus === 'failed' ? 'Model didn’t load' : '3D preview unavailable'}
                </span>
                {modelStatus !== 'loading' && <button type="button" className="deskorb-interactive tauri-interactive pointer-events-auto min-h-6 rounded px-1 font-semibold text-sky-200 underline" aria-label={'Retry model for ' + BED_SPECS[b.kind].label} onClick={e => { e.stopPropagation(); retryBed(b); }}>Retry</button>}
              </div>
            </div>}
          </div>;
        })
        : null}

      {/* Active toy DOM sprite (single pre-rendered transparent image, zero per-frame WebGL) */}
      {!hidden && activeToy !== 'none' ? (
        <div
          ref={toyWrapRef}
          data-testid={`deskpet-toy-${activeToy}`}
          data-deskpet-toy={activeToy}
          aria-label={
            activeToy === 'yarn'
              ? 'Yarn ball toy'
              : activeToy === 'feather'
                ? 'Feather wand toy'
                : 'Fish treat'
          }
          className={
            toyInteractive
              ? 'pointer-events-none absolute left-0 top-0 z-20 touch-none select-none'
              : 'pointer-events-none absolute left-0 top-0 z-20 select-none'
          }
          style={{
            width: getToyDimensions(activeToy, settings.scale, activeToySize, activeItemId).w,
            height: getToyDimensions(activeToy, settings.scale, activeToySize, activeItemId).h,
            cursor: toyInteractive ? (draggingToy ? 'grabbing' : 'grab') : undefined,
          }}
          onPointerDown={toyInteractive ? handleToyPointerDown : undefined}
          onPointerMove={toyInteractive ? handleToyPointerMove : undefined}
          onPointerUp={toyInteractive ? (event) => { if (event.button === 0) finishToyPointer(event, 'up'); } : undefined}
          onPointerCancel={toyInteractive ? (event) => finishToyPointer(event, 'cancel') : undefined}
          onLostPointerCapture={toyInteractive ? (event) => finishToyPointer(event, 'cancel') : undefined}
          onContextMenu={toyInteractive ? (e) => { e.preventDefault(); e.stopPropagation(); openObjectMenu({ type: 'toy' }, e.clientX, e.clientY, e.currentTarget.getBoundingClientRect()); } : undefined}
        >
          {toyInteractive && <span aria-hidden="true" data-pet-toy-hit className="deskorb-interactive tauri-interactive pointer-events-auto absolute touch-none" {...bodyHitProps(toyBodyHitShape(activeToy, activeItemId), { inset: toyHitInsets(activeToy, activeItemId) })} />}
          {activeThreadStyle ? (
            <ThreadedToy ref={toyThreadRef} style={activeThreadStyle} kind={activeToy} itemId={activeItemId} />
          ) : activeItemId?.startsWith('workshop-') ? (
            <WorkshopToyCanvas itemId={activeItemId} toyStateRef={toyStateRef} hidden={hidden} />
          ) : (
            <img
              ref={toyImgRef}
              style={{ transformOrigin: getToyRenderAnchor(activeToy, activeItemId).map((n) => `${n * 100}%`).join(' ') }}
              src={toySnapshots[activeItemId ?? activeToy] ?? toySnapshots[activeToy]}
              alt=""
              draggable={false}
              className="pointer-events-none block h-full w-full select-none object-contain"
            />
          )}
        </div>
      ) : null}

      {/* Extra simultaneous toys */}
      {!hidden ? extraToys.map((ex) => {
        const entry = extraToysRef.current.find((t) => t.uid === ex.uid);
        if (!entry) return null;
        const dims = getToyDimensions(ex.kind, settings.scale, toySizes[ex.uid] ?? settings.toySize, ex.itemId);
        const threadStyle = toyThreadStyle(ex.kind, ex.itemId);
        const enqueueExtra = (phase: ToyPointerInput['phase'], e: React.PointerEvent<HTMLDivElement>) => {
          entry.pending.push({ phase, x: e.clientX, y: e.clientY, time: performance.now() / 1000 });
        };
        return (
          <div
            key={ex.uid}
            ref={(el) => { entry.wrap = el; }}
            data-deskpet-extra-toy={ex.uid}
            aria-label={getPetItem(ex.itemId)?.displayName ?? ex.kind}
            className={
              ex.interactive
                ? 'pointer-events-none absolute left-0 top-0 z-20 touch-none select-none'
                : 'pointer-events-none absolute left-0 top-0 z-20 select-none'
            }
            style={{ width: dims.w, height: dims.h, cursor: ex.interactive ? 'grab' : undefined }}
            onPointerDown={ex.interactive ? (e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              setMenuPos(null);
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
              enqueueExtra('down', e);
            } : undefined}
            onPointerMove={ex.interactive ? (e) => { if (e.buttons & 1) enqueueExtra('move', e); } : undefined}
            onPointerUp={ex.interactive ? (e) => {
              if (e.button !== 0) return;
              enqueueExtra('up', e);
              try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
            } : undefined}
            onPointerCancel={ex.interactive ? (e) => { enqueueExtra('cancel', e); } : undefined}
            onLostPointerCapture={ex.interactive ? (e) => { enqueueExtra('cancel', e); } : undefined}
            onContextMenu={ex.interactive ? (e) => { e.preventDefault(); e.stopPropagation(); openObjectMenu({ type: 'toy', uid: ex.uid }, e.clientX, e.clientY, e.currentTarget.getBoundingClientRect()); } : undefined}
          >
            {ex.interactive && <span aria-hidden="true" data-pet-toy-hit className="deskorb-interactive tauri-interactive pointer-events-auto absolute touch-none" {...bodyHitProps(toyBodyHitShape(ex.kind, ex.itemId), { inset: toyHitInsets(ex.kind, ex.itemId) })} />}
            {threadStyle ? (
              <ThreadedToy ref={(el) => { entry.thread = el; }} style={threadStyle} kind={ex.kind} itemId={ex.itemId} />
            ) : ex.itemId?.startsWith('workshop-') ? (
              <WorkshopToyCanvas itemId={ex.itemId} toyStateRef={entry.stateRef} hidden={hidden} />
            ) : (
              <img
                ref={(el) => { entry.img = el; }}
                style={{ transformOrigin: getToyRenderAnchor(ex.kind, ex.itemId).map((n) => `${n * 100}%`).join(' ') }}
                src={toySnapshots[ex.itemId ?? ex.kind] ?? toySnapshots[ex.kind]}
                alt=""
                draggable={false}
                className="pointer-events-none block h-full w-full select-none object-contain"
              />
            )}
          </div>
        );
      }) : null}

      {settings.pets.map((entry) => <DeskPetActor key={entry.id} actor={actorsRef.current.get(entry.id)!}
        fitPetId={onOpenTimerOptions ? entry.id : undefined}
        carryingMail={entry.id === mailCarrier && mailScene.toy.phase === 'carrying' && !focusRunning && !settings.rested}
        workSignal={taskCompanionMode && !focusRunning && !settings.rested && workRole(entry.id)
          ? <TaskWorkSignal key={taskCompanionPhase(workRole(entry.id)?.task,workRole(entry.id)?.stale??taskScene.stale,taskCompanionMode==='demo')} phase={taskCompanionPhase(workRole(entry.id)?.task,workRole(entry.id)?.stale??taskScene.stale,taskCompanionMode==='demo')} sample={taskCompanionMode==='demo'} difficulty={workRole(entry.id)?.difficulty} agent={workRole(entry.id)?.agent} workers={workRole(entry.id)?.workers} /> : null}
        entry={entry} frame={!!preview?.frame} label={petLabel(entry.id)} scale={settings.scale * (entry.size ?? 1)} brightness={settings.brightness} hidden={hidden} onMenu={openPetMenu}
        onSelectForOrder={ordersAvailable && !isStagePetId(entry.id) ? () => {
          setCommandHover(null);
          setCommandCue(null);
          setCommandPetId(current => current === entry.id ? null : entry.id);
        } : undefined}
        onInteract={() => { const closed = ordersAvailable && menuPos !== null; setMenuPos(null); return closed; }} />)}

      {/* Front rim of the bed she is in, drawn over her so she sits inside it */}
      {!hidden
        ? placedBeds.map((b) => (
          <div
            key={`bed-front-${bedInstanceId(b)}`}
            ref={(el) => {
              const id = bedInstanceId(b);
              if (el) bedFrontRefs.current[id] = el;
              else delete bedFrontRefs.current[id];
            }}
            data-testid={`deskpet-bed-front-${bedInstanceId(b)}`}
            className="pointer-events-none absolute left-0 top-0 select-none"
            style={{ ...bedRect(b), display: 'none' }}
          >
            <img src={bedSnapshot(b).front} alt="" draggable={false} className="block h-full w-full select-none"
              style={{ visibility: activeFineYaw?.type === 'bed' && activeFineYaw.id === bedInstanceId(b) && liveBedYawReady ? 'hidden' : undefined }} />
            {activeFineYaw?.type === 'bed' && activeFineYaw.id === bedInstanceId(b) ? (
              <canvas ref={setBedYawFrontCanvas} className="pointer-events-none absolute inset-0 h-full w-full" />
            ) : null}
          </div>
        ))
        : null}

      {/* Paw marker at the spot where the pet was called. */}
      <CallCursorBadge ref={callBadgeRef} />

      {/* Right-click / long-press tiny menu */}
      {menuPos && (!hidden || orbMenuVisible) ? (
        <div
          data-deskpet-menu="true"
          data-deskpet-orb-menu={orbMenu ? "true" : undefined}
          data-deskpet-menu-page={menuObject ? 'item' : menuPage}
          ref={menuRef}
          role="menu"
          aria-label={menuObject ? 'Item options' : menuPage === 'add-pet' ? 'Add a pet' : menuPage === 'task-stage' ? 'Agent Stage' : menuPage === 'main' ? (orbMenu ? 'Companion menu' : 'Main Menu') : `${petLabel(menuEntry.id)} options`}
          className="deskorb-interactive tauri-interactive pointer-events-auto absolute flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--sk-border)] bg-[var(--sk-surface)] p-1.5 text-xs text-[var(--sk-ink)] shadow-lg"
          style={{
            zIndex: 200000,
            ...(() => {
              const menuW = !menuObject && menuPage === 'task-stage' ? Math.min(330, window.innerWidth - 16) : !menuObject && (menuPage === 'shop' || menuPage === 'inventory' || menuPage === 'placed')
                ? 380
                : !menuObject && menuPage === 'wear'
                  ? 320
                  : menuObject?.type === 'prop' && isDecoratableTreePropId(menuObject.id)
                    ? 288
                    : menuObject?.type === 'prop' && isHolidayTreePropId(menuObject.id)
                      ? 256
                      : orbMenu ? 316 : 224;
              if (menuCustomPos) {
                return { left: menuCustomPos.left, top: menuCustomPos.top, maxHeight: Math.min(520, Math.floor(window.innerHeight * 0.78)), width: menuW };
              }
              const place = fitMenuToScreen(
                menuPos,
                { w: menuW, h: 520, compact: true },
                workAreasRef.current,
                { w: window.innerWidth, h: window.innerHeight },
                menuAnchorRect,
              );
              return { left: place.left, top: place.top, maxHeight: place.maxHeight, width: menuW };
            })(),
            maxWidth: 'calc(100vw - 16px)',
          }}
        >
          {/* Draggable header strip so users can reposition any menu away from edited items */}
          <div data-deskpet-menu-header="true" className="relative shrink-0 mb-1.5 border-b border-[var(--sk-border)] pb-1">
          <div
            data-deskpet-menu-drag="true"
            role="button"
            tabIndex={0}
            aria-label="Move menu"
            title="Drag or use arrow keys to move menu"
            className="flex w-full min-w-0 touch-none select-none cursor-grab flex-col items-start px-2 text-sm text-[var(--sk-ink-soft)] active:cursor-grabbing"
            onPointerDown={(e) => {
              if (e.button !== 0 || !menuRef.current) return;
              e.stopPropagation();
              const rect = menuRef.current.getBoundingClientRect();
              const parsedLeft = Number.parseFloat(menuRef.current.style.left);
              const parsedTop = Number.parseFloat(menuRef.current.style.top);
              menuDragRef.current = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                origLeft: Number.isFinite(parsedLeft) ? parsedLeft : rect.left,
                origTop: Number.isFinite(parsedTop) ? parsedTop : rect.top,
                w: rect.width || Number.parseFloat(menuRef.current.style.width) || 224,
                h: rect.height || 80,
              };
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
            }}
            onPointerMove={(e) => {
              const drag = menuDragRef.current;
              if (!drag || drag.pointerId !== e.pointerId || !menuRef.current) return;
              const place = fitMovedMenu({
                left: drag.origLeft + e.clientX - drag.startX,
                top: drag.origTop + e.clientY - drag.startY,
              }, { ...drag, compact: true }, workAreasRef.current, { w: window.innerWidth, h: window.innerHeight }, { x: e.clientX, y: e.clientY });
              setMenuCustomPos({ left: place.left, top: place.top });
            }}
            onPointerUp={(e) => {
              menuDragRef.current = null;
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {}
            }}
            onPointerCancel={() => { menuDragRef.current = null; }}
            onLostPointerCapture={() => { menuDragRef.current = null; }}
            onKeyDown={(e) => {
              const delta = e.shiftKey ? 4 : 24;
              const dx = e.key === 'ArrowLeft' ? -delta : e.key === 'ArrowRight' ? delta : 0;
              const dy = e.key === 'ArrowUp' ? -delta : e.key === 'ArrowDown' ? delta : 0;
              const menu = menuRef.current;
              if ((!dx && !dy) || !menu) return;
              e.preventDefault();
              const rect = menu.getBoundingClientRect();
              const place = fitMovedMenu({
                left: (Number.parseFloat(menu.style.left) || rect.left) + dx,
                top: (Number.parseFloat(menu.style.top) || rect.top) + dy,
              }, { w: rect.width || Number.parseFloat(menu.style.width) || 224, h: rect.height || 80, compact: true }, workAreasRef.current,
              { w: window.innerWidth, h: window.innerHeight });
              setMenuCustomPos({ left: place.left, top: place.top });
            }}
          >
            <span aria-hidden="true" data-deskpet-grip="true" style={{ display: 'grid', placeItems: 'center', width: '100%', height: 15 }}>
              <span style={{ width: '78%', height: 3, borderRadius: 999, background: 'var(--sk-ink-soft)', opacity: 0.55 }} />
            </span>
            <span className="flex min-h-10 max-w-full items-center truncate pr-12 font-semibold text-[var(--sk-ink)]">{menuObject ? 'Item menu' : menuPage==='task-stage' ? 'Agent Stage' : 'Main Menu'}</span>
          </div>
          <button type="button" role="menuitem" aria-label="Close Companion menu" title="Close menu"
            onClick={() => setMenuPos(null)}
            className="absolute bottom-1 right-0 grid h-11 w-11 place-items-center rounded-lg text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)]">
            <X size={19} aria-hidden="true" />
          </button>
          </div>
          <div ref={menuScrollRef} data-deskpet-menu-scroll className="min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain" style={{contain:'paint', scrollbarWidth:'thin',scrollbarColor:'var(--sk-border) transparent'}}>
          <div>
          {/* N1: her energy and tummy, shown gently (refreshed each second while the menu is open). */}
          {needsEnabled(settings) && !menuObject && menuPage === (orbMenu ? 'pet' : 'main') ? (() => {
            const st = actorsRef.current.get(menuEntry.id)?.state;
            if (!st) return null;
            const bars: [string, string, number, string][] = [
              ['Energy', st.energy < 0.25 ? 'sleepy' : st.energy < 0.6 ? 'ok' : 'lively', st.energy, '#9FD8F2'],
              ['Tummy', st.fullness < 0.35 ? 'hungry' : st.fullness >= 0.9 ? 'full' : 'ok', st.fullness, '#F4B183'],
            ];
            return <div data-deskpet-needs="true" className="mb-1 flex flex-col gap-1 border-b border-[var(--sk-border)] px-2.5 pt-1 pb-1.5">
              {bars.map(([label, word, value, color]) => <div key={label} className="flex items-center gap-2">
                <span className="w-12 text-[11px] text-[var(--sk-ink-soft)]">{label}</span>
                <span role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}
                  className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--sk-surface-raised)]">
                  <span className="block h-full rounded-full" style={{ width: `${Math.round(value * 100)}%`, background: color }} />
                </span>
                <span className="w-11 text-right text-[10px] text-[var(--sk-ink-soft)]">{word}</span>
              </div>)}
            </div>;
          })() : null}
          {editingFromInventory && menuObject ? <MenuBack title={menuPage === 'placed' ? 'Placed Items' : 'Inventory'} onClick={() => {
            setMenuObject(null);
            setEditingFromInventory(false);
          }} /> : null}
          {menuObject ? (() => {
            if (menuObject.type === 'toy') {
              const ex = menuObject.uid ? extraToys.find((t) => t.uid === menuObject.uid) : undefined;
              if (menuObject.uid && !ex) return null;
              const tKind = ex ? ex.kind : activeToy;
              const tItemId = ex ? ex.itemId : activeItemId;
              if (tKind === 'none') return null;
              const sizeItemId = tItemId ?? builtinToyItemId(tKind);
              const name = getPetItem(sizeItemId)?.displayName ?? (tKind === 'yarn' ? 'Yarn ball' : tKind === 'feather' ? 'Feather wand' : 'Fish treat');
              const currentSize = toySizes[menuObject.uid ?? 'active'] ?? settings.toySize;
              const defaultSize = getPetItemSpawnSize(sizeItemId, settings.toySize);
              return <>
                <div className="mb-1 border-b border-[var(--sk-border)] px-2.5 pb-1 pt-0.5 font-semibold">{name}</div>
                <SizeSlider label="Size" value={currentSize} baseline={defaultSize}
                  onChange={(size) => resizeToy(menuObject.uid, size)} />
                {calibration && getPetItem(sizeItemId) && <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left font-semibold"
                  onClick={() => saveSizeBaseline(sizeItemId, name, currentSize)}>Set current size as 100% default</button>}
                <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
                  onClick={() => resizeToy(menuObject.uid, defaultSize)}>Reset size</button>
                {tKind !== 'treat' ? (
                  <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
                    onClick={() => { spawnExtraToy(tKind, tItemId); setMenuPos(null); }}>Spawn another</button>
                ) : null}
                <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
                  onClick={() => {
                    if (menuObject.uid) removeExtraToy(menuObject.uid);
                    else stowActiveToy();
                    if (menuPage === 'placed') { setMenuObject(null); setEditingFromInventory(false); }
                    else setMenuPos(null);
                  }}>Put away</button>
              </>;
            }
            const placedBed = menuObject.type === 'bed' && menuObject.id
              ? placedBeds.find((b) => bedInstanceId(b) === menuObject.id) : undefined;
            const bedCopies = menuObject.type === 'bed' ? placedBeds.filter(b => b.kind === menuObject.kind) : [];
            const placedProp = menuObject.type === 'prop' ? settings.props?.find((q) => q.id === menuObject.id) : undefined;
            const bed = placedBed ?? (editingFromInventory && menuObject.type === 'bed'
              ? { kind: menuObject.kind, size: settings.bedSizes?.[menuObject.kind] } : undefined);
            const prop = placedProp ?? (editingFromInventory && menuObject.type === 'prop' && getPetItem(menuObject.id)
              ? applyPetItemCustomization({ id: menuObject.id, x: 0, y: 0 }, inventory) : undefined);
            if (!bed && !prop) return null;
            const name = bed ? BED_SPECS[bed.kind].label : getPetItem(prop!.id)?.displayName ?? prop!.id;
            const defaultSize = bed ? settings.bedSizes?.[bed.kind] ?? 1 : getPetItemSpawnSize(prop!.id);
            const currentSize = (bed ?? prop)!.size ?? (editingFromInventory ? defaultSize : 1);
            const isKeycap = Boolean(prop && isKeycapPropId(prop.id));
            const isCart = Boolean(prop && isCartPropId(prop.id));
            const isBox = Boolean(prop && isBoxPropId(prop.id));
            const isBoombox = Boolean(prop && isBoomboxPropId(prop.id));
            const isHolidayTree = Boolean(prop && isHolidayTreePropId(prop.id));
            const isDecoratableTree = Boolean(prop && isDecoratableTreePropId(prop.id));
            const currentTrack = audioState.musicTracks.find((t) => t.id === audioState.musicCurrentTrackId)
              ?? audioState.musicTracks[audioState.musicCurrentIndex]
              ?? audioState.musicTracks[0];
            const activeSound = prop?.soundProfile ?? DEFAULT_KEYCAP_SOUND_PROFILE;
            const activeCapColor = prop?.capColor ?? DEFAULT_KEYCAP_CAP_COLOR;
            const activeSwitchColor = prop?.switchColor ?? DEFAULT_KEYCAP_SWITCH_COLOR;
            const activeCartFacing = prop?.facing ?? 'right';
            const activeBoxClosed = Boolean(prop?.boxClosed);
            const activeBoxLabelText = prop?.boxLabelText ?? 'CAT BOX';
            const activeBoxLabelColor = prop?.boxLabelColor ?? '#f97316';
            const activeBoxTexture: BoxTextureId = prop?.boxTexture ?? 'kraft';
            return <>
              <div className="mb-1 border-b border-[var(--sk-border)] px-2.5 pb-1 pt-0.5 font-semibold">{name}</div>
              {placedProp && baseItemId(placedProp.id) === DEV_TASK_DESK_ID ? <>
                {taskDeskAddon ?? <p className="px-2.5 py-1 text-xs">Open the Windows Desktop Dev app to connect Agent Companions.</p>}
                {agentStageMode && <MenuNav art="placed" label="Agent Stage" hint="Map agents and auto-spawn" onClick={openAgentStage} />}{taskControls(true)}
                <p className="px-2.5 py-1 text-xs opacity-70">Drag the desk to move it. Right-click it for Task Desk.</p>
              </> : null}
              {prop && isUsageBloomPropId(prop.id) && <>
                <MenuDisclosure label="Appearance" open={itemSection === 'bloom'} onToggle={() => setItemSection(itemSection === 'bloom' ? null : 'bloom')}>
                  <UsageBloomStyleControls key={prop.id} id={prop.id} />
                </MenuDisclosure>
                {taskDeskAddon}
              </>}
              {isHolidayTree && prop ? (
                <MenuDisclosure label="Decorations" open={itemSection === 'tree'} onToggle={() => setItemSection(itemSection === 'tree' ? null : 'tree')}>
                <DeskPetTreeDecorPanel
                  value={prop.treeDecor}
                  isDiy={isDecoratableTree}
                  onOpenStudio={placedProp ? () => {
                    setTreeStudioPropId(prop.id);
                    setMenuPos(null);
                  } : undefined}
                  onChange={(treeDecor) => updatePropMeta(prop.id, { treeDecor })}
                />
                </MenuDisclosure>
              ) : null}
              {isBoombox && prop ? (
                <MenuDisclosure label="Radio controls" open={itemSection === 'radio'} onToggle={() => setItemSection(itemSection === 'radio' ? null : 'radio')}>
                <div className="mb-1.5 space-y-2 border-b border-[var(--sk-border)] px-2 pb-2 pt-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-[var(--sk-ink-soft)]">Radio player</span>
                    <span className="max-w-[115px] truncate text-[10px] font-medium text-[var(--sk-ink)]">
                      {currentTrack ? currentTrack.name : 'No tracks yet'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    <button
                      type="button"
                      title="Previous track"
                      aria-label="Previous track"
                      className="rounded-md border border-[var(--sk-border)] px-1.5 py-1 text-center text-[11px] hover:bg-[var(--sk-surface-raised)]"
                      onClick={() => handleBoomboxAction('prev')}
                    >⏮</button>
                    <button
                      type="button"
                      title={audioState.musicPlaying ? 'Pause' : 'Play'}
                      aria-label={audioState.musicPlaying ? 'Pause music' : 'Play music'}
                      className={`rounded-md border px-1.5 py-1 text-center text-[11px] font-semibold ${
                        audioState.musicPlaying
                          ? 'border-[var(--sk-accent)] bg-[var(--sk-surface-raised)] text-[var(--sk-ink)]'
                          : 'border-[var(--sk-border)] text-[var(--sk-ink)] hover:bg-[var(--sk-surface-raised)]'
                      }`}
                      onClick={() => handleBoomboxAction('toggle')}
                    >{audioState.musicPlaying ? '⏸' : '▶'}</button>
                    <button
                      type="button"
                      title="Stop"
                      aria-label="Stop music"
                      className="rounded-md border border-[var(--sk-border)] px-1.5 py-1 text-center text-[11px] hover:bg-[var(--sk-surface-raised)]"
                      onClick={() => handleBoomboxAction('stop')}
                    >⏹</button>
                    <button
                      type="button"
                      title="Next track"
                      aria-label="Next track"
                      className="rounded-md border border-[var(--sk-border)] px-1.5 py-1 text-center text-[11px] hover:bg-[var(--sk-surface-raised)]"
                      onClick={() => handleBoomboxAction('next')}
                    >⏭</button>
                  </div>
                  <label className="block px-0.5 text-[11px] text-[var(--sk-ink-soft)]">
                    <div className="mb-0.5 flex items-center justify-between">
                      <span>Music volume</span>
                      <span>{Math.round((audioSettings.musicVolume ?? 0.24) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      aria-label="Music volume"
                      value={audioSettings.musicVolume ?? 0.24}
                      onChange={(e) => updateDesktopAudioSettings({ musicVolume: Number(e.target.value) })}
                      className="h-1.5 w-full cursor-pointer accent-[var(--sk-accent)]"
                    />
                  </label>
                  {audioState.musicTracks.length > 0 ? (
                    <div className="max-h-28 space-y-0.5 overflow-y-auto rounded-md border border-[var(--sk-border)] p-1">
                      {audioState.musicTracks.map((track) => {
                        const active = currentTrack?.id === track.id;
                        return (
                          <button
                            key={track.id}
                            type="button"
                            className={`flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-[11px] ${
                              active
                                ? 'bg-[var(--sk-surface-raised)] font-semibold text-[var(--sk-ink)]'
                                : 'text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)]'
                            }`}
                            onClick={() => { void playBackgroundMusic(track.id); }}
                          >
                            <span className="text-[9px]">{active && audioState.musicPlaying ? '♫' : '•'}</span>
                            <span className="truncate">{track.name}</span>
                          </button>
                        );
                      })}
                    </div>
              ) : null}
                  <button
                    type="button"
                    className="block w-full cursor-pointer rounded-md border border-dashed border-[var(--sk-border)] px-2 py-1 text-center text-[11px] font-medium text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)]"
                    onClick={() => boomboxFileInputRef.current?.click()}
                  >
                    + Add music
                  </button>
                  <RadioAppearanceControls id={prop.id} hovering={prop.hovering}
                    onHovering={(value) => {
                      if (Boolean(prop.hovering) === value) return;
                      const current = settingsRef.current;
                      const areas = workAreasRef.current.length ? workAreasRef.current : windowAreaFallback();
                      updateSettings({ props: setPropHovering(current.props ?? [], prop.id, value, areas, current.scale) });
                    }} />
                </div>
                </MenuDisclosure>
              ) : null}
              {isBox && prop ? (
                <MenuDisclosure label="Customize box" open={itemSection === 'box'} onToggle={() => setItemSection(itemSection === 'box' ? null : 'box')}>
                <div className="mb-1.5 space-y-2 border-b border-[var(--sk-border)] px-2 pb-2 pt-1">
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full items-center justify-between rounded-md border border-[var(--sk-border)] bg-[var(--sk-surface-raised)] px-2.5 py-1.5 text-left text-[11px] font-medium hover:brightness-105"
                    onClick={() => {
                      if (!propsStageRef.current?.toggleBoxLid(prop.id)) {
                        updatePropMeta(prop.id, { boxClosed: !activeBoxClosed });
                      }
                    }}
                  >
                    <span>{activeBoxClosed ? 'Open box lid' : 'Close box lid'}</span>
                    <span className="text-[10px] text-[var(--sk-ink-soft)]">{activeBoxClosed ? 'Closed' : 'Open'}</span>
                  </button>
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[var(--sk-ink-soft)]">
                      <span>Label text</span>
                    </div>
                    <input
                      type="text"
                      maxLength={24}
                      aria-label="Box label text"
                      value={activeBoxLabelText}
                      onKeyDown={(e) => e.stopPropagation()}
                      onChange={(e) => updatePropMeta(prop.id, { boxLabelText: e.target.value })}
                      className="w-full rounded-md border border-[var(--sk-border)] bg-[var(--sk-surface-raised)] px-2 py-1 text-[11px] text-[var(--sk-ink)] outline-none focus:border-[var(--sk-accent)]"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[var(--sk-ink-soft)]">
                      <span>Label color</span>
                      <span className="font-mono text-[10px] opacity-75">{activeBoxLabelColor}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {BOX_LABEL_COLOR_PRESETS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          title={c.name}
                          aria-label={`Box label color ${c.name}`}
                          className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 ${
                            activeBoxLabelColor.toLowerCase() === c.hex ? 'scale-110 ring-2 ring-[var(--sk-accent)] ring-offset-1' : 'border-black/20'
                          }`}
                          style={{ backgroundColor: c.hex }}
                          onClick={() => updatePropMeta(prop.id, { boxLabelColor: c.hex })}
                        />
                      ))}
                      <label title="Custom label color" className="relative flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-[var(--sk-border)] text-[10px] font-bold">
                        <span>+</span>
                        <input
                          type="color"
                          aria-label="Custom box label color"
                          value={activeBoxLabelColor}
                          onChange={(e) => updatePropMeta(prop.id, { boxLabelColor: e.target.value })}
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                      </label>
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-medium text-[var(--sk-ink-soft)]">Box style</div>
                    <div className="grid grid-cols-3 gap-1">
                      {BOX_TEXTURE_PRESETS.map((t) => {
                        const selected = activeBoxTexture === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            className={`flex items-center gap-1 rounded-md border px-1.5 py-1 text-[10px] transition-colors ${
                              selected
                                ? 'border-[var(--sk-accent)] bg-[var(--sk-surface-raised)] font-semibold text-[var(--sk-ink)]'
                                : 'border-[var(--sk-border)] text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)]'
                            }`}
                            onClick={() => updatePropMeta(prop.id, { boxTexture: t.id })}
                          >
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/20" style={{ backgroundColor: t.color }} />
                            <span className="truncate">{t.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
                </MenuDisclosure>
              ) : null}
              {isCart && prop ? (
                <MenuDisclosure label="Cart controls" open={itemSection === 'cart'} onToggle={() => setItemSection(itemSection === 'cart' ? null : 'cart')}>
                <div className="mb-1.5 border-b border-[var(--sk-border)] px-2 pb-2 pt-1">
                  <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[var(--sk-ink-soft)]">
                    <span>Cart direction</span>
                    <span className="text-[10px] opacity-75">Drag to drive</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {([
                      { id: 'left', label: '← Left' },
                      { id: 'front', label: 'Front' },
                      { id: 'right', label: 'Right →' },
                    ] as const).map((opt) => {
                      const selected = activeCartFacing === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={`rounded-md border px-1.5 py-1 text-center text-[11px] transition-colors ${
                            selected
                              ? 'border-[var(--sk-accent)] bg-[var(--sk-surface-raised)] font-semibold text-[var(--sk-ink)]'
                              : 'border-[var(--sk-border)] text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)]'
                          }`}
                          onClick={() => updatePropMeta(prop.id, { facing: opt.id })}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                </MenuDisclosure>
              ) : null}
              {isKeycap && prop ? (
                <MenuDisclosure label="Sound & colors" open={itemSection === 'keycap'} onToggle={() => setItemSection(itemSection === 'keycap' ? null : 'keycap')}>
                <div className="mb-1.5 space-y-2 border-b border-[var(--sk-border)] px-2 pb-2 pt-1">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[var(--sk-ink-soft)]">
                      <span>Switch sound</span>
                      <span className="text-[10px] opacity-75">Click to test</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {KEYCAP_SOUND_PROFILES.map((sp) => {
                        const selected = activeSound === sp.id;
                        return (
                          <button
                            key={sp.id}
                            type="button"
                            className={`rounded-md border px-2 py-1 text-left text-[11px] leading-tight transition-colors ${
                              selected
                                ? 'border-[var(--sk-accent)] bg-[var(--sk-surface-raised)] font-semibold text-[var(--sk-ink)]'
                                : 'border-[var(--sk-border)] text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)]'
                            }`}
                            onClick={() => {
                              preloadKeycapProfile(sp.id);
                              updatePropMeta(prop.id, { soundProfile: sp.id });
                              const previewVol = keycapSoundVolume > 0 ? Math.max(0.45, keycapSoundVolume) : 0;
                              playKeycapSound(sp.id, 'down', previewVol);
                              window.setTimeout(() => playKeycapSound(sp.id, 'up', previewVol), 95);
                            }}
                          >
                            <div className="truncate">{sp.label}</div>
                            <div className="truncate text-[9px] opacity-70">{sp.tag}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[var(--sk-ink-soft)]">
                      <span>Cap color</span>
                      <span className="font-mono text-[10px] opacity-75">{activeCapColor}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {KEYCAP_CAP_COLOR_PRESETS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          title={c.name}
                          aria-label={`Cap color ${c.name}`}
                          className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 ${
                            activeCapColor.toLowerCase() === c.hex ? 'scale-110 ring-2 ring-[var(--sk-accent)] ring-offset-1' : 'border-black/20'
                          }`}
                          style={{ backgroundColor: c.hex }}
                          onClick={() => updatePropMeta(prop.id, { capColor: c.hex })}
                        />
                      ))}
                      <label title="Custom cap color" className="relative flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-[var(--sk-border)] text-[10px] font-bold">
                        <span>+</span>
                        <input
                          type="color"
                          aria-label="Custom cap color"
                          value={activeCapColor}
                          onChange={(e) => updatePropMeta(prop.id, { capColor: e.target.value })}
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                      </label>
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[var(--sk-ink-soft)]">
                      <span>Switch color</span>
                      <span className="font-mono text-[10px] opacity-75">{activeSwitchColor}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {KEYCAP_SWITCH_COLOR_PRESETS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          title={c.name}
                          aria-label={`Switch color ${c.name}`}
                          className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 ${
                            activeSwitchColor.toLowerCase() === c.hex ? 'scale-110 ring-2 ring-[var(--sk-accent)] ring-offset-1' : 'border-black/20'
                          }`}
                          style={{ backgroundColor: c.hex }}
                          onClick={() => updatePropMeta(prop.id, { switchColor: c.hex })}
                        />
                      ))}
                      <label title="Custom switch color" className="relative flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-[var(--sk-border)] text-[10px] font-bold">
                        <span>+</span>
                        <input
                          type="color"
                          aria-label="Custom switch color"
                          value={activeSwitchColor}
                          onChange={(e) => updatePropMeta(prop.id, { switchColor: e.target.value })}
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                      </label>
                    </div>
                  </div>
                </div>
                </MenuDisclosure>
              ) : null}
              <SizeSlider label="Size" value={currentSize} baseline={defaultSize}
                onChange={(size) => bed ? resizeBed(bed.kind, size, placedBed ? bedInstanceId(placedBed) : undefined) : resizeProp(prop!.id, size)} />
              {calibration && (placedBed || placedProp) && <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left font-semibold"
                onClick={() => {
                  if (placedBed) {
                    resizeBed(placedBed.kind, currentSize);
                    setSizeCalibrationNotice(name + ' is now 100% in Desktop Dev. Existing beds stay the same.');
                  } else if (placedProp) saveSizeBaseline(placedProp.id, name, currentSize);
                }}>Set current size as 100% default</button>}
              {placedBed ? <PropRotationControl key={bedInstanceId(placedBed)} rotation={placedBed.rotation ?? 0}
                onPreview={(rotation) => previewFineYaw('bed', bedInstanceId(placedBed), rotation)}
                onChange={(rotation) => commitFineYaw('bed', bedInstanceId(placedBed), rotation)} /> :
              prop ? <PropRotationControl key={prop.id} rotation={prop.rotation ?? 0}
                onPreview={placedProp ? (rotation) => previewFineYaw('prop', placedProp.id, rotation) : undefined}
                onChange={(rotation) => placedProp ? commitFineYaw('prop', placedProp.id, rotation) : updatePropMeta(prop.id, { rotation })} /> : null}
              {placedBed || placedProp ? <button type="button" role="menuitem"
                className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
                onClick={() => openPlacementWorkshop(placedBed ? 'bed' : 'prop', (placedBed ?? placedProp)!, name, menuEntry.id)}>
                Placement Workshop
              </button> : null}
              {placedProp ? <button type="button" role="menuitemcheckbox" aria-checked={!!placedProp.locked}
                className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
                onClick={() => updateSettings({ props: (settingsRef.current.props ?? []).map(p =>
                  p.id === placedProp.id ? { ...p, locked: !placedProp.locked } : p) })}>
                Lock position
              </button> : null}
              <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
                onClick={() => bed ? resizeBed(bed.kind, defaultSize, placedBed ? bedInstanceId(placedBed) : undefined) : resizeProp(prop!.id, defaultSize)}>Reset size</button>
              {placedProp && prop ? (
                <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
                  onClick={() => {
                    const current = settings.props ?? [];
                    const state = contextActor().state;
                    const areas = workAreasRef.current.length ? workAreasRef.current : windowAreaFallback();
                    const nextId = nextPropInstanceId(baseItemId(prop.id), current.map((q) => q.id));
                    updateSettings({ props: [...current, placeNewProp(nextId, state.x, state.y, state.facing, areas, settings.scale, current)] });
                    setMenuPos(null);
                  }}>Spawn another</button>
              ) : null}
              {bed ? <>
                <button type="button" role="menuitem" disabled={placedBeds.length >= MAX_PLACED_BEDS}
                  className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)] disabled:opacity-50"
                  onClick={() => { addBed(bed.kind, calibration ? defaultSize : bed.size); if (placedBed) setMenuPos(null); }}>
                  {placedBeds.length >= MAX_PLACED_BEDS ? 'Bed limit reached' : bedCopies.length ? 'Add another bed' : 'Place in world'}
                </button>
                {placedBed || bedCopies.length === 1 ? (
                  <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
                    onClick={() => {
                      removeBed(bedInstanceId(placedBed ?? bedCopies[0]));
                      if (menuPage === 'placed') { setMenuObject(null); setEditingFromInventory(false); }
                      else if (!editingFromInventory) setMenuPos(null);
                    }}>Put away</button>
                ) : bedCopies.length > 1 ? <p className="px-2.5 py-1 text-xs opacity-70">Drag a bed to move it. Right-click it to resize or put it away.</p> : null}
              </> : <button type="button" role="menuitem" className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
                onClick={() => {
                  if (placedProp) updateSettings({ props: removeProp(settings.props ?? [], placedProp.id, workAreasRef.current.length ? workAreasRef.current : windowAreaFallback(), settings.scale) });
                  else { const item = getPetItem(prop!.id); if (item) useInventoryItem(item, true); }
                  if (menuPage === 'placed') { setMenuObject(null); setEditingFromInventory(false); }
                      else if (!editingFromInventory) setMenuPos(null);
                }}>{placedProp ? 'Put away' : 'Place in world'}</button>}
            </>;
          })() : null}
          {!menuObject && menuPage === 'task-stage' && agentStageMode && <>
            <MenuBack title="Main Menu" onClick={()=>setMenuPage('main')} />
            <TaskAgentStage scene={taskScene} mode={agentStageMode} stage={agentStage} rows={rosterRows}
              onScreen={stageCast.inScene} kinds={getAvailablePetKinds()} enablePets={()=>{if(!settings.enabled)updateSettings({enabled:true});}} />
            {taskControls(true)}
          </>}
          {!menuObject && menuPage === 'main' ? <>
          {agentStageMode && <MenuNav art="placed" label="Agent Stage" hint="Task Desk overview" onClick={openAgentStage} />}
          {!orbMenu ? <div className="mx-2 mb-1 border-b border-[var(--sk-border)] py-2 font-semibold">Main Menu</div> : null}
          {showCreatorPackOnMainMenu && onOpenCreatorPacks && <button type="button" role="menuitem" aria-haspopup="dialog"
            className="mb-1 flex min-h-10 w-full items-center gap-2 rounded-lg border border-[var(--sk-border)] px-2.5 text-left font-semibold text-[var(--sk-accent)] hover:bg-[var(--sk-surface-raised)]"
            onClick={(event) => { const anchor = event.currentTarget.getBoundingClientRect(); setMenuPos(null); onOpenCreatorPacks(anchor); }}>
            <PawPrint size={15} aria-hidden="true" />
            <span>{creatorPackLabel}</span>
          </button>}
          {orbMenu ? <div className="mb-1.5 border-b border-[var(--sk-border)] px-2 pb-2">
            {taskDeskAddon}
            {mailboxAddon}
            {settings.enabled ? <>
              <button type="button" role="menuitem" data-orb-add-pet
                className="mb-2 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-[var(--sk-accent)] px-2.5 text-left font-semibold text-[var(--sk-accent)] hover:bg-[var(--sk-surface-raised)]"
                onClick={() => setMenuPage('add-pet')}>
                <span>Add a pet</span><ChevronRight size={16} aria-hidden="true" />
              </button>
              <div className="mb-1.5 text-[11px] font-medium text-[var(--sk-ink-soft)]">Choose a pet to edit</div>
              <div className="grid gap-1.5">
                {regularSettings.pets.map((pet) => <button key={pet.id} type="button" role="menuitem" data-orb-pet-option
                  aria-label={`Edit ${petLabel(pet.id)}`} onClick={() => {
                    setMenuPetId(pet.id);
                    setWearEditor(null);
                    setMenuPage('pet');
                  }}
                  className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-[var(--sk-border)] bg-[var(--sk-surface-raised)] px-2 py-1.5 text-left hover:border-[var(--sk-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--sk-accent)]">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--sk-surface)] text-[var(--sk-accent)]">
                    <PawPrint size={15} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 break-words font-semibold">{petLabel(pet.id)}</span>
                  <ChevronRight size={15} className="shrink-0 text-[var(--sk-ink-soft)]" aria-hidden="true" />
                </button>)}
              </div>
            </> : <button type="button" role="menuitem" data-orb-enable-pets
              className="min-h-11 w-full rounded-lg border border-[var(--sk-border)] bg-[var(--sk-surface-raised)] px-2 text-left"
              onClick={() => updateSettings({ enabled: true })}>
              Show desktop pets
            </button>}
          </div> : null}
          {settings.enabled ? <>
          <button
            type="button"
            role="menuitem"
            data-ui="pet-primary"
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
            onClick={() => {
              updateSettings({ rested: !settings.rested });
              setMenuPos(null);
            }}
          >
            <span>{orbMenu && settings.pets.length > 1 ? (settings.rested ? 'Wake all pets' : 'Rest all pets') : (settings.rested ? 'Wake up' : 'Rest')}</span>
            <span className="text-[var(--sk-ink-soft)]">
              {settings.rested ? 'Active' : 'Sleep'}
            </span>
          </button>
          {!orbMenu ? <MenuNav icon="pet" label={petLabel(menuEntry.id)} hint="kind, size, clothes" onClick={() => setMenuPage('pet')} /> : null}
          <MenuNav icon="toys" label="Toys & food" onClick={() => setMenuPage('toys')} />
          {process.env.NODE_ENV === 'development' && <button type="button" role="menuitemcheckbox" aria-checked={calibration}
            className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
            onClick={() => { setSizeCalibration(!calibration); setSizeCalibrationNotice(''); setMenuPos(null); }}>Item size calibration</button>}
          {getPetItem(DEV_USAGE_BLOOM_ID) && <MenuNav art="placed" label="Place Usage Bloom (Dev)" hint="AI subscription desk toy" onClick={() => {
            const device = getPetItem(DEV_USAGE_BLOOM_ID);
            if (device) useInventoryItem(device);
          }} />}
          <MenuNav art="inventory" label="Inventory" onClick={() => setMenuPage('inventory')} />
          <MenuNav art="placed" label="Placed Items" hint={screenItemRows.length ? screenItemRows.length + ' on screen' : undefined} onClick={() => setMenuPage('placed')} />
          <MenuNav art="shop" label="Item shop" onClick={() => setMenuPage('shop')} />
          <MenuNav art="studio" label="Workshop Studio" hint="3D preview & wear fit" popup="dialog" onClick={() => {
              const wornId =
                menuEntry.wear?.head ??
                menuEntry.wear?.neck ??
                menuEntry.wear?.body ??
                menuEntry.wear?.held ??
                null;
              setWorkshopState({ kind: menuEntry.kind, itemId: wornId, petId: !orbMenu && onOpenTimerOptions ? menuEntry.id : undefined });
              setMenuPos(null);
            }} />
          <MenuNav icon="settings" label="Settings" onClick={() => setMenuPage('settings')} />
          </> : null}
          {orbMenu && onOpenTimerOptions ? <div className="mt-1 border-t border-[var(--sk-border)] pt-1">
            <button type="button" role="menuitem" onClick={() => { setMenuPos(null); onOpenTimerOptions(); }}
              className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 text-left hover:bg-[var(--sk-surface-raised)]">
              <Timer size={17} aria-hidden="true" />
              <span className="flex-1">Timer &amp; appearance</span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div> : null}
          </> : null}
          {!menuObject && menuPage === 'placed' ? <>
            <MenuBack title="Placed Items" onClick={() => setMenuPage('main')} />
            <PlacedItemsMenu rows={screenItemRows} openInventory={() => setMenuPage('inventory')} clearAll={() => {
              stowActiveToy();
              extraToysRef.current = [];
              setExtraToys([]);
              setToySizes({});
              bedsRef.current = [];
              updateSettings({ beds: [], props: [] });
            }} />
          </> : null}
          {(!menuObject || editingFromInventory) && (menuPage === 'inventory' || menuPage === 'shop') ? <div hidden={Boolean(menuObject)}>
            <MenuBack title={menuPage === 'shop' ? 'Item shop' : 'Inventory'} onClick={() => setMenuPage('main')} />
            <DeskPetInventoryMenu key={menuPage} page={menuPage} inventory={inventory} targetKind={menuEntry.kind} use={useInventoryItem}
              beds={menuPage === 'inventory' ? <div className="grid grid-cols-2 gap-1.5" aria-label="Beds">
                {getPetItem(DEV_TASK_DESK_ID) && <button type="button" role="menuitem" data-ui="pet-nav"
                  className="col-span-2 flex min-h-10 items-center gap-2 rounded-lg border border-[var(--sk-border)] px-2.5 text-left hover:bg-[var(--sk-surface-raised)]"
                  onClick={() => { const desk = getPetItem(DEV_TASK_DESK_ID); if (desk) useInventoryItem(desk); }}>
                  <img src={getPetItem(DEV_TASK_DESK_ID)?.icon} alt="" className="h-8 w-10" />
                  <span>Place Task Desk</span>
                </button>}
                {getPetItem(DEV_USAGE_BLOOM_ID) && <button type="button" role="menuitem" data-ui="pet-nav"
                  className="col-span-2 flex min-h-10 items-center gap-2 rounded-lg border border-[var(--sk-border)] px-2.5 text-left hover:bg-[var(--sk-surface-raised)]"
                  onClick={() => { const device = getPetItem(DEV_USAGE_BLOOM_ID); if (device) useInventoryItem(device); }}>
                  Place Usage Bloom <small>(Dev)</small>
                </button>}
                {BED_KINDS.map(kind => <button key={kind} type="button" role="menuitem" data-ui="pet-nav"
                  className="flex flex-col items-center rounded-lg border border-[var(--sk-border)] p-1.5 hover:bg-[var(--sk-surface-raised)]"
                  onClick={() => editInventoryObject({ type: 'bed', kind })}>
                  <img src={bedSnapshots[kind].back} alt="" className="h-12 w-16 object-contain" />
                  <span>{BED_SPECS[kind].label}</span>
                  <span className="text-[10px] opacity-70">{(() => {
                    const copies = placedBeds.filter(bed => bed.kind === kind).length;
                    return copies ? copies + ' placed' : 'Customize';
                  })()}</span>
                </button>)}
              </div> : undefined}
              customize={menuPage === 'inventory' ? (item) => {
                if (item.group === 'place') {
                  const copies = settings.props?.filter(prop => baseItemId(prop.id) === item.id) ?? [];
                  return (copies.length ? copies.map(prop => prop.id) : [item.id]).map((id, index) =>
                    <MenuNav key={id} label={copies.length > 1 ? `Customize copy ${index + 1}` : 'Customize'}
                      onClick={() => editInventoryObject({ type: 'prop', id })} />);
                }
                if (item.group === 'wear') {
                  const slot = item.behaviour as WearSlot;
                  return <>
                    <DeskPetWearFitPanel kind={menuEntry.kind} petId={onOpenTimerOptions ? menuEntry.id : undefined} petLabel={petLabel(menuEntry.id)} item={item}
                      onOpenStudio={() => { setWorkshopState({ kind: menuEntry.kind, itemId: item.id, petId: onOpenTimerOptions ? menuEntry.id : undefined }); setMenuPos(null); }} />
                    {menuEntry.wear?.[slot] === item.id && isCustomizableWearId(item.id) ? (
                      <DeskPetWearStyleControls key={menuEntry.id} item={item} wearStyle={menuEntry.wearStyles?.[slot]} onChange={patch => {
                        updateSettings({ pets: settings.pets.map(pet => pet.id === menuEntry.id
                          ? { ...pet, wearStyles: applyWearStylePatch(pet.wearStyles, slot, patch) } : pet) });
                      }} />
                    ) : null}
                  </>;
                }
                const kind = item.behaviour as Exclude<ToyKind, 'none'>;
                const id = item.id.startsWith('desk-') ? null : item.id;
                const copies = extraToys.filter(toy => toy.kind === kind && toy.itemId === id);
                const hasActive = activeToy === kind && activeItemId === id;
                return <>
                  <SizeSlider label="New copy size" value={getInventoryToySize(kind, id, settings.toySize)}
                    onChange={size => savePetItemCustomization(item.id, { size })} />
                  {hasActive ? <SizeSlider label="Active copy size" value={activeToySize} onChange={size => resizeToy(undefined, size)} /> : null}
                  {copies.map(({ uid }, index) => <SizeSlider key={uid} label={`Copy ${index + (hasActive ? 2 : 1)} size`}
                    value={toySizes[uid] ?? settings.toySize} onChange={size => resizeToy(uid, size)} />)}
                </>;
              } : undefined}
              canUse={(item) => item.group !== 'toy' || (!focusRunning && (!item.id.startsWith('desk-fish-treat') || canUseTreat(settings, menuNowMs)))} />
          </div> : null}
          {!menuObject && menuPage === 'add-pet' ? <>
            <MenuBack title="Add a pet" onClick={() => setMenuPage('main')} />
            <p className="px-2 pb-2 text-[11px] text-[var(--sk-ink-soft)]">
              {settings.pets.length >= MAX_DESK_PETS
                ? `All ${MAX_DESK_PETS} spots are full. Remove a pet to add another.`
                : `${settings.pets.length} of ${MAX_DESK_PETS} spots used. Choose a companion to add.`}
            </p>
            <div className="grid gap-1 px-1">
              {getAvailablePetKinds().map(kind => <button key={kind} type="button" role="menuitem"
                disabled={settings.pets.length >= MAX_DESK_PETS} onClick={() => addPet(kind, true)}
                className="flex min-h-10 items-center gap-2 rounded-lg border border-[var(--sk-border)] px-2 text-left hover:bg-[var(--sk-surface-raised)] disabled:opacity-50">
                <PawPrint size={15} aria-hidden="true" />
                Add {getPetKind(kind).label}
              </button>)}
              {onOpenCreatorPacks ? <button type="button" role="menuitem"
                className="mt-1 min-h-10 rounded-lg px-2 text-left text-[var(--sk-accent)] hover:bg-[var(--sk-surface-raised)]"
                onClick={(event) => { const anchor = event.currentTarget.getBoundingClientRect(); setMenuPos(null); onOpenCreatorPacks(anchor); }}>
                {creatorPackLabel}
              </button> : null}
            </div>
          </> : null}
          {!menuObject && menuPage === 'pet' ? <>
            <MenuBack title={petLabel(menuEntry.id)} onClick={() => setMenuPage('main')} />
            {taskControls()}
            <SizeSlider label={petLabel(menuEntry.id) + ' size'} value={menuEntry.size ?? 1}
              onChange={(size) => updateSettings({ pets: settings.pets.map((pet) => pet.id === menuEntry.id ? { ...pet, size } : pet) })} />
            <MenuNav icon="pet" label="Change pet" hint={getPetKind(menuEntry.kind).label} onClick={() => setMenuPage('pet-kind')} />
            <MenuNav art="wear" label="Wear & style" hint="Clothes, colors, fit" onClick={() => setMenuPage('wear')} />
            <MenuNav art="add-pet" label="Add a pet" hint={settings.pets.length + ' of ' + MAX_DESK_PETS + ' spots used'} onClick={() => setMenuPage('add-pet')} />
            {settings.pets.length > 1 ? <button type="button" role="menuitem"
              className="mt-1 block min-h-8 w-full rounded-lg px-2.5 py-1.5 text-left text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)]"
              onClick={() => { updateSettings({ pets: settings.pets.filter((pet) => pet.id !== menuEntry.id) }); setMenuPos(null); }}>
              Remove this pet
            </button> : null}
          </> : null}
          {!menuObject && menuPage === 'pet-kind' ? <>
            <MenuBack title="Change pet" onClick={() => setMenuPage('pet')} />
            {getAvailablePetKinds().map((kind) => (
              <button
                key={kind}
                type="button"
                role="menuitemradio"
                aria-checked={menuEntry.kind === kind}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1 text-left hover:bg-[var(--sk-surface-raised)]"
                onClick={() => {
                  updateSettings({ pets: settings.pets.map((pet) => pet.id === menuEntry.id ? { ...pet, kind } : pet) });
                  setMenuPos(null);
                }}
              >
                <span>{getPetKind(kind).label}</span>
                {menuEntry.kind === kind ? <span className="font-semibold text-[var(--sk-accent)]">Selected</span> : null}
              </button>
            ))}
          </> : null}
          {!menuObject && menuPage === 'wear' ? <>
            <MenuBack title="Wear & style" onClick={() => setMenuPage('pet')} />
            {getAvailablePetItems().filter(item => item.group === 'wear' && supportsPetItem(item, 'desktop') && canWearPetItem(menuEntry.kind, item.id)).map((item) => {
              const slot = item.behaviour as WearSlot;
              const selected = menuEntry.wear?.[slot] === item.id;
              const wearStyle = menuEntry.wearStyles?.[slot];
              const customizable = selected && isCustomizableWearId(item.id);
              const fitting = selected && wearEditor?.itemId === item.id && wearEditor.mode === 'fit';
              const styling = customizable && wearEditor?.itemId === item.id && wearEditor.mode === 'style';
              const updateWearStyle = (patch: Partial<WearStyle> | null) => {
                updateSettings({
                  pets: settings.pets.map((p) =>
                    p.id === menuEntry.id ? { ...p, wearStyles: applyWearStylePatch(p.wearStyles, slot, patch) } : p,
                  ),
                });
              };
              return <div key={item.id} className="space-y-1">
                <div className="flex items-center gap-0.5">
                  <button type="button" role="menuitem" className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-1 text-left hover:bg-[var(--sk-surface-raised)]"
                    onClick={() => {
                        const wear = { ...menuEntry.wear }; if (selected) delete wear[slot]; else wear[slot] = item.id;
                        setWearEditor(null);
                        updateSettings({ pets: settings.pets.map((p) => p.id === menuEntry.id ? { ...p, wear } : p) });
                    }}>
                    <PetItemMenuIcon item={item} />
                    <span className="flex-1 truncate">{item.displayName}</span>
                    {selected ? <span>Worn</span> : null}
                  </button>
                  {customizable ? <MenuDisclosureButton label="Style" detailLabel={item.displayName} expanded={styling}
                    onClick={() => setWearEditor(styling ? null : { itemId: item.id, mode: 'style' })} /> : null}
                  {selected ? (
                    <button
                      type="button"
                      title={`Adjust ${item.displayName} fit`}
                      aria-label={`Adjust ${item.displayName} fit`}
                      aria-expanded={fitting}
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${fitting ? 'bg-[var(--sk-accent)] text-white' : 'text-[var(--sk-accent)] hover:bg-[var(--sk-surface-raised)]'}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setWearEditor(fitting ? null : { itemId: item.id, mode: 'fit' });
                      }}
                    >
                      Adjust fit
                    </button>
                  ) : null}
                </div>
                {fitting ? (
                  <DeskPetWearFitPanel
                    revealOnOpen
                    kind={menuEntry.kind}
                    petId={onOpenTimerOptions ? menuEntry.id : undefined}
                    petLabel={petLabel(menuEntry.id)}
                    item={item}
                    onOpenStudio={() => {
                      setWorkshopState({ kind: menuEntry.kind, itemId: item.id, petId: onOpenTimerOptions ? menuEntry.id : undefined });
                      setMenuPos(null);
                    }}
                  />
                ) : null}
                {styling ? (
                  <DeskPetWearStyleControls key={menuEntry.id} item={item} wearStyle={wearStyle} onChange={updateWearStyle} />
                ) : null}
              </div>;
            })}
          </> : null}
          {!menuObject && menuPage === 'toys' ? <>
            <MenuBack title={'Toys & food'} onClick={() => setMenuPage('main')} />
          <div className="mt-1 border-t border-[var(--sk-border)] pt-1">
            <div className="flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold text-[var(--sk-ink-soft)]">
              <span>Toys</span>
              {focusRunning ? <span>after your focus session</span> : null}
            </div>
            {getAvailablePetItems().filter((item) => item.group === 'toy' && supportsPetItem(item, 'desktop')).map((item) => {
              const kind = item.behaviour as Exclude<ToyKind, 'none'>;
              const itemId = item.id.startsWith('desk-') ? null : item.id;
              const selected = activeToy === kind && activeItemId === itemId;
              const matchingExtras = extraToys.filter((t) => t.kind === kind && t.itemId === itemId);
              const totalCount = (selected ? 1 : 0) + matchingExtras.length;
              return <React.Fragment key={item.id}>
              <div className="flex items-center gap-0.5">
                <button type="button" role="menuitem"
                  disabled={focusRunning || kind === 'treat' && !canUseTreat(settings, menuNowMs)}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-1 text-left hover:bg-[var(--sk-surface-raised)] disabled:opacity-50"
                  onClick={() => {
                    spawnExtraToy(kind, itemId);
                    setMenuPos(null);
                  }}>
                  <PetItemMenuIcon item={item} fallbackKind={kind} />
                  <span className="flex-1 truncate">{item.displayName}</span>
                  {totalCount > 1 ? <span>×{totalCount}</span> : selected ? <span>Active</span> : kind === 'treat' ? <span>{canUseTreat(settings, menuNowMs) ? 'Ready' : formatTreatCooldown(getTreatCooldownRemainingMs(settings, menuNowMs))}</span> : null}
                </button>
                {kind !== 'treat' && activeToy !== 'none' && !focusRunning ? (
                  <button
                    type="button"
                    title={`Spawn another ${item.displayName}`}
                    className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[var(--sk-accent)] hover:bg-[var(--sk-surface-raised)]"
                    onClick={(e) => { e.stopPropagation(); spawnExtraToy(kind, itemId); setMenuPos(null); }}
                  >+</button>
                ) : null}
              </div>
              {kind === 'feather' ? <>
                {selected ? <SizeSlider label={`${item.displayName} size`} value={activeToySize}
                  onChange={(size) => resizeToy(undefined, size)} /> : null}
                {matchingExtras.map(({ uid }, index) => (
                  <SizeSlider key={uid} label={`${item.displayName} ${index + (selected ? 2 : 1)} size`}
                    value={toySizes[uid] ?? settings.toySize} onChange={(size) => resizeToy(uid, size)} />
                ))}
              </> : null}
              </React.Fragment>;
            })}
            <button
              type="button"
              role="menuitem"
              disabled={focusRunning || (activeToy === 'none' && extraToys.length === 0)}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1 text-left hover:bg-[var(--sk-surface-raised)] disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => {
                selectActiveToy('none');
                setMenuPos(null);
              }}
            >
              <span>Put toys away</span>
            </button>
          </div>
          {/* N1: foods (put one out; she eats it now if peckish, or later when hungry). */}
          <div className="mt-1 border-t border-[var(--sk-border)] pt-1">
            <div className="px-2.5 py-1 text-[11px] font-semibold text-[var(--sk-ink-soft)]">Food</div>
            <div className="grid grid-cols-6 gap-0.5 px-1.5 pb-1">
              {PET_FOODS.filter((item) => supportsPetItem(item, 'desktop')).map((item) => {
                const selected = activeToy === 'treat' && activeItemId === item.id;
                return <button key={item.id} type="button" role="menuitem" title={item.displayName} aria-label={item.displayName}
                  aria-pressed={selected} disabled={focusRunning}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--sk-surface-raised)] disabled:opacity-50 ${selected ? 'bg-[var(--sk-surface-raised)] ring-1 ring-[var(--sk-accent)]' : ''}`}
                  onClick={() => { spawnExtraToy('treat', item.id); setMenuPos(null); }}>
                  <img src={item.icon} alt="" width={26} height={26} className="h-[26px] w-[26px] object-contain" />
                </button>;
              })}
            </div>
          </div>
          </> : null}
          {!menuObject && menuPage === 'settings' ? <>
            <MenuBack title={'Settings'} onClick={() => setMenuPage('main')} />
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
            onClick={() => {
              updateSettings({ followCursor: !settings.followCursor });
            }}
          >
            <span>Follow my cursor</span>
            <span data-ui="pet-toggle" data-on={settings.followCursor ? 'true' : 'false'} className="font-semibold text-[var(--sk-accent)]">
              {settings.followCursor ? 'On' : 'Off'}
            </span>
          </button>
          {settings.pets.length >= 2 ? <button type="button" role="menuitem"
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
            onClick={() => updateSettings({ petsPlayTogether: !settings.petsPlayTogether })}>
            <span>Pets play together</span><span data-ui="pet-toggle" data-on={settings.petsPlayTogether ? 'true' : 'false'}>{settings.petsPlayTogether ? 'On' : 'Off'}</span>
          </button> : null}
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
            onClick={() => {
              updateSettings({ quiet: !settings.quiet });
            }}
          >
            <span>Quiet mode<span className="block text-[11px] opacity-80">Softer sounds and less roaming</span></span>
            <span data-ui="pet-toggle" data-on={settings.quiet ? 'true' : 'false'} className="font-semibold text-[var(--sk-accent)]">
              {settings.quiet ? 'On' : 'Off'}
            </span>
          </button>
          {/* N1: energy and hunger on/off (off = frozen, the pets behave exactly as before). */}
          <button type="button" role="menuitem"
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
            onClick={() => updateSettings({ needs: !needsEnabled(settings) })}>
            <span>Needs (energy, hunger)</span>
            <span data-ui="pet-toggle" data-on={needsEnabled(settings) ? 'true' : 'false'} className="font-semibold text-[var(--sk-accent)]">{needsEnabled(settings) ? 'On' : 'Off'}</span>
          </button>
          {/* SFX1: sound effects on/off and volume (quiet mode plays them much softer) */}
          <button type="button" role="menuitem"
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]"
            onClick={() => updateSettings({ sounds: !(settings.sounds ?? DEFAULT_SOUNDS_ON) })}>
            <span>Sounds</span>
            <span data-ui="pet-toggle" data-on={(settings.sounds ?? DEFAULT_SOUNDS_ON) ? 'true' : 'false'} className="font-semibold text-[var(--sk-accent)]">{(settings.sounds ?? DEFAULT_SOUNDS_ON) ? 'On' : 'Off'}</span>
          </button>
          {(settings.sounds ?? DEFAULT_SOUNDS_ON) ? <label className="flex flex-col gap-1 px-2.5 pt-0.5 pb-1">
            <span className="flex items-center justify-between">
              <span>Sound volume</span>
              <span className="font-semibold tabular-nums text-[var(--sk-accent)]">{Math.round((settings.soundVolume ?? DEFAULT_SOUND_VOLUME) * 100)}%</span>
            </span>
            <span data-ui="pet-slider" className="contents" style={sliderFill(settings.soundVolume ?? DEFAULT_SOUND_VOLUME, 0, 1)}>
            <input type="range" aria-label="Sound volume" min={0} max={1} step={0.05}
              value={settings.soundVolume ?? DEFAULT_SOUND_VOLUME}
              onChange={(event) => updateSettings({ soundVolume: Number(event.target.value) })}
              className="w-full cursor-pointer accent-[var(--sk-accent)]" /></span>
          </label> : null}
          <label className="mt-1 flex flex-col gap-1 border-t border-[var(--sk-border)] px-2.5 pt-1.5 pb-1">
            <span className="flex items-center justify-between">
              <span>Overall size</span>
              <span className="font-semibold tabular-nums text-[var(--sk-accent)]">
                {Math.round(settings.scale * 100)}%
              </span>
            </span>
            <span data-ui="pet-slider" className="contents" style={sliderFill(settings.scale, MIN_DESK_PET_SCALE, MAX_DESK_PET_SCALE)}>
            <input
              type="range"
              aria-label="Overall size"
              min={MIN_DESK_PET_SCALE}
              max={MAX_DESK_PET_SCALE}
              step={0.01}
              value={settings.scale}
              onChange={(event) => {
                updateSettings({ scale: Number(event.target.value) });
              }}
              className="w-full cursor-pointer accent-[var(--sk-accent)]"
            /></span>
          </label>
          <label className="flex flex-col gap-1 px-2.5 pt-1 pb-1">
            <span className="flex items-center justify-between">
              <span>New toy size</span>
              <span className="font-semibold tabular-nums text-[var(--sk-accent)]">
                {Math.round(settings.toySize * 100)}%
              </span>
            </span>
            <span data-ui="pet-slider" className="contents" style={sliderFill(settings.toySize, MIN_TOY_SIZE, MAX_TOY_SIZE)}>
            <input
              type="range"
              aria-label="New toy size"
              min={MIN_TOY_SIZE}
              max={MAX_TOY_SIZE}
              step={0.05}
              value={settings.toySize}
              onChange={(event) => {
                updateSettings({ toySize: Number(event.target.value) });
              }}
              className="w-full cursor-pointer accent-[var(--sk-accent)]"
            /></span>
          </label>
          <label className="flex flex-col gap-1 px-2.5 pt-1 pb-1">
            <span className="flex items-center justify-between">
              <span>Brightness</span>
              <span className="font-semibold tabular-nums text-[var(--sk-accent)]">
                {Math.round(settings.brightness * 100)}%
              </span>
            </span>
            <span data-ui="pet-slider" className="contents" style={sliderFill(settings.brightness, MIN_BRIGHTNESS, MAX_BRIGHTNESS)}>
            <input
              type="range"
              aria-label="Brightness"
              min={MIN_BRIGHTNESS}
              max={MAX_BRIGHTNESS}
              step={0.05}
              value={settings.brightness}
              onChange={(event) => {
                updateSettings({ brightness: Number(event.target.value) });
              }}
              className="w-full cursor-pointer accent-[var(--sk-accent)]"
            /></span>
          </label>
          </> : null}
          {!orbMenu && !menuObject && menuPage === 'main' ? <p className="mt-1 border-t border-[var(--sk-border)] px-2.5 pt-1.5 pb-0.5 text-[11px] leading-snug opacity-70">
            Shake your mouse side to side where you want your pet to come. A paw marks the spot. Right-click a toy or item for its options.
          </p> : null}
          </div>
          </div>
        </div>
      ) : null}
      {placementWorkshop && !hidden ? (
        <PlacedItemWorkshop
          key={placementWorkshop.type + ':' + placementWorkshop.id}
          itemLabel={placementWorkshop.itemLabel}
          value={placementWorkshop.value}
          defaults={placementWorkshop.defaults}
          bounds={placementWorkshop.bounds}
          previewSrc={placementWorkshop.previewSrc}
          renderPreview={placementWorkshop.previewUrl ? (rotation, fallbackSrc, rotationX, rotationZ) => (
            <PlacedItemYawPreview url={placementWorkshop.previewUrl!} rotation={rotation} rotationX={rotationX} rotationZ={rotationZ} fallbackSrc={fallbackSrc}
              radioId={placementWorkshop.type === 'prop' && isBoomboxPropId(placementWorkshop.id) ? placementWorkshop.id : undefined} />
          ) : undefined}
          extraControls={placementWorkshop.type === 'prop' && isBoomboxPropId(placementWorkshop.id) ? <RadioBladeControls id={placementWorkshop.id} /> : undefined}
          companionLabel={placementWorkshop.companionLabel}
          showCompanion={placementWorkshop.showCompanion}
          onApply={applyPlacementWorkshop}
          onCancel={() => setPlacementWorkshop(null)}
        />
      ) : null}
      {workshopState && !hidden ? (() => {
        const chosenPet = workshopState.petId ? settings.pets.find((p) => p.id === workshopState.petId) : undefined;
        if (workshopState.petId && !chosenPet) return null;
        const matchedPet = chosenPet ?? settings.pets.find((p) => p.kind === workshopState.kind) ?? settings.pets[0];
        const studioTarget = (p: typeof matchedPet, kind: PetKind) => chosenPet ? p.id === chosenPet.id : p.kind === kind;
        const wearStylesByKind: Partial<Record<PetKind, Partial<Record<WearSlot, WearStyle>>>> = {};
        for (const petEntry of settings.pets) {
          wearStylesByKind[petEntry.kind] = petEntry.wearStyles;
        }
        return (
          <DeskPetWorkshopWindow
            initialKind={workshopState.kind}
            scopedPetLabel={chosenPet ? petLabel(chosenPet.id) : undefined}
            scopedPetId={chosenPet?.id}
            initialItemId={workshopState.itemId}
            initialWear={matchedPet?.wear}
            wearStyles={matchedPet?.wearStyles}
            wearStylesByKind={chosenPet ? undefined : wearStylesByKind}
            workAreas={workAreasRef.current}
            onEquipToLivePet={(kind, item) => {
              const slot = item.behaviour as WearSlot;
              updateSettings({
                pets: settings.pets.map((p) =>
                  studioTarget(p, kind) ? { ...p, wear: { ...(p.wear ?? {}), [slot]: item.id } } : p,
                ),
              });
            }}
            onUpdateWearStyle={(kind, slot, patch) => {
              updateSettings({
                pets: settings.pets.map((p) =>
                  studioTarget(p, kind) ? { ...p, wearStyles: applyWearStylePatch(p.wearStyles, slot, patch) } : p,
                ),
              });
            }}
            onClose={() => setWorkshopState(null)}
          />
        );
      })() : null}

      {treeStudioPropId && !hidden ? (() => {
        const treeProp = settings.props?.find((q) => q.id === treeStudioPropId);
        if (!treeProp) return null;
        return (
          <DeskPetTreeStudioWindow
            propId={treeProp.id}
            value={treeProp.treeDecor}
            workAreas={workAreasRef.current}
            onChange={(treeDecor) => updatePropMeta(treeProp.id, { treeDecor })}
            onClose={() => setTreeStudioPropId(null)}
          />
        );
      })() : null}
    </div>
  );
};

export default DeskPetLayer;

function applyWearStylePatch(
  current: Partial<Record<WearSlot, WearStyle>> | undefined,
  slot: WearSlot,
  patch: Partial<WearStyle> | null,
): Partial<Record<WearSlot, WearStyle>> | undefined {
  const nextStyles = { ...(current ?? {}) };
  if (patch === null) {
    delete nextStyles[slot];
  } else {
    const merged: WearStyle = { ...(nextStyles[slot] ?? {}), ...patch };
    if (patch.customText !== undefined && !sanitizeWearCustomText(patch.customText)) {
      delete merged.customText;
    }
    if (patch.art === 'default') delete merged.art;
    if (patch.artScale !== undefined && Math.abs(clampWearArtScale(patch.artScale) - DEFAULT_WEAR_ART_SCALE) <= 0.001) {
      delete merged.artScale;
    }
    if (patch.artX === 0) delete merged.artX;
    if (patch.artY === 0) delete merged.artY;
    if (patch.artImages) {
      const images = { ...nextStyles[slot]?.artImages, ...patch.artImages };
      for (const [id, image] of Object.entries(images)) if (!image) delete images[id];
      if (Object.keys(images).length) merged.artImages = images;
      else delete merged.artImages;
    }
    if (Object.keys(merged).length === 0) delete nextStyles[slot];
    else nextStyles[slot] = merged;
  }
  return Object.keys(nextStyles).length > 0 ? nextStyles : undefined;
}

/** Fill fraction of a range input as a CSS variable; only the cozy-paper skin reads it. */
function sliderFill(value: number, min: number, max: number): React.CSSProperties {
  const v = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  return { ['--v' as string]: v.toFixed(3) } as React.CSSProperties;
}

/** Per-object size multiplier slider (50%-200% of the overall size). */
function builtinToyItemId(kind: ToyKind): string {
  return kind === 'treat' ? 'desk-fish-treat' : 'desk-' + kind;
}
function getInventoryToySize(kind: ToyKind, itemId: string | null, fallback: number): number {
  const id = itemId ?? builtinToyItemId(kind);
  return getDevItemSizeDefault(id) ?? applyPetItemCustomization({ id, x: 0, y: 0 }).size ?? getPetItemSpawnSize(id, fallback);
}

function SizeSlider({ label, value, baseline = 1, onChange }: { label: string; value: number; baseline?: number; onChange: (size: number) => void }) {
  const percent = Math.round(value / baseline * 100);
  return <label className="flex flex-col gap-1 px-2.5 pt-1 pb-1">
    <span className="flex items-center justify-between">
      <span>{label}</span>
      <span className="font-semibold tabular-nums text-[var(--sk-accent)]">{percent}%</span>
    </span>
    <span data-ui="pet-slider" className="contents" style={sliderFill(value, MIN_OBJECT_SIZE, MAX_OBJECT_SIZE)}>
    <input type="range" aria-label={label} aria-valuetext={percent + '%'} min={MIN_OBJECT_SIZE} max={MAX_OBJECT_SIZE} step={0.05} value={value}
      onChange={(event) => onChange(clampObjectSize(Number(event.target.value)))}
      className="w-full cursor-pointer accent-[var(--sk-accent)]" /></span>
  </label>;
}

function PropRotationControl({ rotation, onChange, onPreview }: {
  rotation: number; onChange: (rotation: number) => void; onPreview?: (rotation: number | null) => void;
}) {
  const [draft, setDraft] = React.useState(String(rotation));
  const lastCommitted = React.useRef(rotation);
  const cancelled = React.useRef(false);
  React.useEffect(() => { lastCommitted.current = rotation; setDraft(String(rotation)); }, [rotation]);
  const changed = (value: string) => {
    cancelled.current = false;
    setDraft(value);
    if (value !== '' && Number.isFinite(Number(value))) onPreview?.(normalizePropRotation(Number(value)));
  };
  const cancel = () => {
    cancelled.current = true;
    setDraft(String(lastCommitted.current));
    onPreview?.(null);
  };
  const commit = (value: string) => {
    if (cancelled.current) return;
    const angle = value === '' ? lastCommitted.current : normalizePropRotation(Number(value));
    setDraft(String(angle));
    if (angle === lastCommitted.current) {
      onPreview?.(null);
      return;
    }
    lastCommitted.current = angle;
    onChange(angle);
  };
  const sliderValue = draft === '' ? rotation : normalizePropRotation(Number(draft));
  return <div className="px-2.5 py-1.5">
    <div className="mb-1 flex items-center justify-between gap-2">
      <label>
        <span>Fine rotation</span>
        <input type="number" min={0} max={359} step={1} aria-label="Rotation angle in degrees"
          className="ml-2 w-16 rounded border border-[var(--sk-border)] bg-[var(--sk-surface)] px-1 text-right"
          value={draft} onChange={(event) => changed(event.target.value)}
          onFocus={() => { cancelled.current = false; }}
          onBlur={(event) => commit(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
            if (event.key === 'Escape') { cancel(); event.currentTarget.blur(); }
          }} />
        <span aria-hidden="true">°</span>
      </label>
      <button type="button" className="rounded px-1.5 py-1 hover:bg-[var(--sk-surface-raised)]"
        onClick={() => { cancelled.current = false; commit('0'); }}>Reset</button>
    </div>
    <input type="range" min={0} max={359} step={1} aria-label="Fine rotation"
      value={sliderValue} className="w-full cursor-pointer accent-[var(--sk-accent)]"
      onFocus={() => { cancelled.current = false; }}
      onChange={(event) => changed(event.target.value)}
      onPointerDown={() => { cancelled.current = false; onPreview?.(sliderValue); }}
      onPointerUp={(event) => commit(event.currentTarget.value)}
      onPointerCancel={cancel}
      onKeyDown={(event) => { if (event.key === 'Escape') cancel(); }}
      onKeyUp={(event) => {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'Enter'].includes(event.key))
          commit(event.currentTarget.value);
      }}
      onBlur={(event) => commit(event.currentTarget.value)} />
  </div>;
}

function MenuDisclosureButton({ label, detailLabel, expanded, onClick }: { label: string; detailLabel?: string; expanded: boolean; onClick: () => void }) {
  return <button type="button" aria-expanded={expanded} aria-label={detailLabel ? label + ' ' + detailLabel : label}
    onClick={onClick} className="flex min-h-8 items-center justify-between gap-1 rounded-lg px-2 py-1 text-left text-[11px] font-semibold text-[var(--sk-accent)] hover:bg-[var(--sk-surface-raised)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--sk-accent)]">
    {label}<ChevronRight size={13} aria-hidden="true" className={expanded ? 'rotate-90' : ''} />
  </button>;
}

function MenuDisclosure({ label, open, onToggle, children }: { label: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return <div className="my-1 border-b border-[var(--sk-border)] pb-1">
    <MenuDisclosureButton label={label} expanded={open} onClick={onToggle} />
    {open ? children : null}
  </div>;
}

function MenuNav({ icon, art, label, hint, onClick, popup = 'menu' }: { icon?: string; art?: MenuArtKind; label: string; hint?: string; onClick: () => void; popup?: 'menu' | 'dialog' }) {
  return <button type="button" role="menuitem" aria-haspopup={popup} onClick={onClick} data-ui="pet-nav" data-icon={icon} data-menu-art={art}
    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--sk-surface-raised)]">
    {art ? <CompanionMenuArt kind={art} /> : null}
    <span className={art ? 'flex min-w-0 flex-1 flex-col' : 'flex flex-col'}><span>{label}</span>{hint ? <span className="text-[10px] text-[var(--sk-ink-soft)]">{hint}</span> : null}</span>
    <span aria-hidden="true" className="text-[var(--sk-ink-soft)]">›</span>
  </button>;
}

function MenuBack({ title, onClick }: { title: string; onClick: () => void }) {
  return <div data-ui="pet-back-row" className="mb-1 flex items-center gap-1 border-b border-[var(--sk-border)] pb-1">
    <button type="button" role="menuitem" aria-label="Back" onClick={onClick} data-ui="pet-back"
      className="rounded-lg px-2 py-1 text-[var(--sk-ink-soft)] hover:bg-[var(--sk-surface-raised)]">‹</button>
    <span data-ui="pet-title" className="font-semibold">{title}</span>
  </div>;
}

function PetItemMenuIcon({ item, fallbackKind }: { item: PetItem; fallbackKind?: RenderableToyKind }) {
  const kind: RenderableToyKind = fallbackKind ?? (item.group === 'toy' ? (item.behaviour as RenderableToyKind) : 'yarn');
  const [src, setSrc] = React.useState<string>(() => item.icon || getFallbackToySnapshots()[kind]);
  React.useEffect(() => {
    if (item.icon) {
      setSrc(item.icon);
      return;
    }
    let alive = true;
    const itemId = item.id.startsWith('desk-') ? null : item.id;
    void loadToySnapshot(kind, itemId).then((url) => {
      if (alive && url) setSrc(url);
    });
    return () => { alive = false; };
  }, [item.id, item.icon, kind]);
  return <img src={src} alt="" width={24} height={24} className="h-6 w-6 shrink-0 object-contain" />;
}

/** Excludes transparent sprite padding without changing rendering or physics. */
function toyHitInsets(kind: ToyKind, itemId?: string | null): string {
  if (kind === 'feather') return '6% 7%';
  if (kind === 'treat') return '15% 7% 13%';
  if (kind === 'yarn' && (!itemId || /yarn|ball/.test(itemId))) return '12%';
  return '9% 8%';
}
