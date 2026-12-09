import type { PropModelStatus } from '../../lib/desktop/pet/propSnapshots';
import React from 'react';
import * as THREE from 'three';
import {
  BED_CAMERA_DISTANCE_M,
  BED_FOV_DEG,
  BED_SNAPSHOT_PPM,
  BED_VIEW_PITCH_DEG,
} from '../../lib/desktop/pet/beds';
import { getPetItem, isBoomboxPropId, isBoxPropId, isCartPropId, isHolidayTreePropId, isKeycapPropId } from '../../lib/desktop/pet/petItems';
import type { BoxTextureId, PropFacing, TreeDecorConfig } from '../../lib/desktop/pet/settings';
import {
  DEFAULT_KEYCAP_CAP_COLOR,
  DEFAULT_KEYCAP_SOUND_PROFILE,
  DEFAULT_KEYCAP_SWITCH_COLOR,
  playKeycapSound,
  preloadKeycapProfile,
  type KeycapSoundProfileId,
} from '../../lib/desktop/pet/keycapAudio';
import { propModelSpec, propSnapshotCrop } from '../../lib/desktop/pet/placedProps';
import type { PropFxKind } from '../../lib/desktop/pet/propPlay';
import type { ToyState } from '../../lib/desktop/pet/toys';
import { withPlacementLoadDeadline } from '../../lib/desktop/pet/bedSnapshots';
import { SmartObjectInstance, disposeWorkshopAsset, loadWorkshopFromUrl } from '../../lib/desktop/pet/workshop';
import { radioPlaybackAppearance, isRadioAppearancePreviewing } from '../../lib/desktop/pet/radioAppearance';
import { createDeskUsageBloom, type UsageBloomDisplaySource } from '../../lib/desktop/pet/usageBloomProp';
import { subscribeUsageBloomStyle, usageBloomStyle, type BloomStyle } from '../../lib/desktop/pet/usageBloomAppearance';
import { isUsageBloomPropId } from '../../lib/desktop/pet/petItems';
import { SignalBloomBeat } from '../../lib/desktop/pet/workshop/signalBloomBeat';
import { acquireSignalBloomMeter } from '../../lib/desktop/pet/signalBloomMeter';

export interface PropFxSignal {
  seq: number;
  kind: PropFxKind;
  strength?: number;
}

function addOverlayLights(scene: THREE.Scene): void {
  scene.add(new THREE.HemisphereLight(0xffffff, 0xece6f2, 2.2));
  const key = new THREE.DirectionalLight(0xfffaf2, 1.6);
  key.position.set(1.8, 3.2, 2.6);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.8);
  fill.position.set(-0.6, 0.9, 3.0);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xf28bc0, 0.35);
  rim.position.set(-2.0, 1.6, -1.8);
  scene.add(rim);
}

function createTransparentRenderer(canvas: HTMLCanvasElement, w: number, h: number, stencil = false): THREE.WebGLRenderer | null {
  try {
    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      stencil,
      powerPreference: 'low-power',
    });
    renderer.setPixelRatio(Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1.5));
    renderer.setSize(w, h, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    return renderer;
  } catch {
    return null;
  }
}

export interface WorkshopPropCanvasHandle {
  setManualPressed(pressed: boolean): void;
  setPetPressed(pressed: boolean): void;
  setFacing(facing: PropFacing): void;
  driveCart(deltaUnits: number): void;
  setBoxClosed(closed: boolean): void;
  activateUsageBloom(x: number, y: number): boolean;
  usageBloomDisplay(): { source: UsageBloomDisplaySource; rect: DOMRect } | null;
}

/**
 * Renders a placed Workshop furniture/prop `.glb` inside `DeskPetProps`'s exact
 * `propSnapshotCrop` projection with live glTF animations, `SPRING_*`, `GLOW_*`,
 * and `PropFxKind` impact/wobble reactions.
 */
export const WorkshopPropCanvas = React.forwardRef<WorkshopPropCanvasHandle, {
  id: string;
  width: number;
  height: number;
  hidden: boolean;
  interacting?: boolean;
  radioPlaying?: boolean;
  manualPressed?: boolean;
  capColor?: string;
  switchColor?: string;
  soundProfile?: KeycapSoundProfileId;
  soundVolume?: number;
  facing?: PropFacing;
  rotation?: number;
  rotationX?: number;
  rotationZ?: number;
  boxClosed?: boolean;
  boxLabelText?: string;
  boxLabelColor?: string;
  boxTexture?: BoxTextureId;
  treeDecor?: TreeDecorConfig;
  clipFrontZ?: number;
  fxSignal?: PropFxSignal;
  onModelStatus?: (status: PropModelStatus) => void;
}>(({
  id,
  width,
  height,
  hidden,
  interacting = false,
  radioPlaying = false,
  manualPressed = false,
  capColor,
  switchColor,
  soundProfile,
  soundVolume = 0.75,
  facing,
  rotation = 0,
  rotationX = 0,
  rotationZ = 0,
  boxClosed = false,
  boxLabelText,
  boxLabelColor,
  boxTexture,
  treeDecor,
  clipFrontZ,
  fxSignal,
  onModelStatus,
}, ref) => {
  const statusRef = React.useRef(onModelStatus);
  statusRef.current = onModelStatus;
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const instanceRef = React.useRef<SmartObjectInstance | null>(null);
  const radioPlayingRef = React.useRef(radioPlaying);
  radioPlayingRef.current = radioPlaying;
  const renderNowRef = React.useRef<(() => void) | null>(null);
  const lastSeqRef = React.useRef(0);
  const lastKeycapDownMsRef = React.useRef(0);
  const interactingRef = React.useRef(interacting);
  const prevInteractingRef = React.useRef(interacting);
  interactingRef.current = interacting;
  const manualPressedRef = React.useRef(manualPressed);
  manualPressedRef.current = manualPressed;
  const capColorRef = React.useRef(capColor);
  capColorRef.current = capColor;
  const switchColorRef = React.useRef(switchColor);
  switchColorRef.current = switchColor;
  const hiddenRef = React.useRef(hidden);
  hiddenRef.current = hidden;
  const soundProfileRef = React.useRef(soundProfile);
  soundProfileRef.current = soundProfile;
  const soundVolumeRef = React.useRef(soundVolume);
  soundVolumeRef.current = soundVolume;
  const facingRef = React.useRef<PropFacing>(facing ?? 'right');
  facingRef.current = facing ?? 'right';
  const rotationRef = React.useRef(rotation);
  rotationRef.current = rotation;
  const rotationXRef = React.useRef(rotationX);
  rotationXRef.current = rotationX;
  const rotationZRef = React.useRef(rotationZ);
  rotationZRef.current = rotationZ;
  React.useEffect(() => { renderNowRef.current?.(); }, [rotation, rotationX, rotationZ]);
  const boxClosedRef = React.useRef(boxClosed);
  boxClosedRef.current = boxClosed;
  const boxLabelTextRef = React.useRef(boxLabelText);
  boxLabelTextRef.current = boxLabelText;
  const boxLabelColorRef = React.useRef(boxLabelColor);
  boxLabelColorRef.current = boxLabelColor;
  const boxTextureRef = React.useRef(boxTexture);
  boxTextureRef.current = boxTexture;
  const treeDecorRef = React.useRef(treeDecor);
  treeDecorRef.current = treeDecor;
  const isKeycap = isKeycapPropId(id);
  const isCart = isCartPropId(id);
  const isBox = isBoxPropId(id);
  const isHolidayTree = isHolidayTreePropId(id);

  const usageHit = React.useRef<((x: number, y: number) => boolean) | null>(null);
  const usageDisplay = React.useRef<(() => { source: UsageBloomDisplaySource; rect: DOMRect } | null) | null>(null);
  React.useImperativeHandle(ref, () => ({
    usageBloomDisplay() { return usageDisplay.current?.() ?? null; },
    activateUsageBloom(x, y) { return usageHit.current?.(x, y) ?? false; },
    setManualPressed(pressed: boolean) {
      manualPressedRef.current = pressed;
      instanceRef.current?.setManualPressed(pressed);
      renderNowRef.current?.();
    },
    setPetPressed(pressed: boolean) {
      if (prevInteractingRef.current === pressed) return;
      prevInteractingRef.current = pressed;
      interactingRef.current = pressed;
      instanceRef.current?.setInteracting(pressed);
      renderNowRef.current?.();
      if (isKeycap && clipFrontZ === undefined && soundVolumeRef.current > 0.001) {
        const now = performance.now();
        if (!pressed || now - lastKeycapDownMsRef.current > 60) {
          if (pressed) lastKeycapDownMsRef.current = now;
          playKeycapSound(
            soundProfileRef.current ?? DEFAULT_KEYCAP_SOUND_PROFILE,
            pressed ? 'down' : 'up',
            soundVolumeRef.current,
          );
        }
      }
    },
    setFacing(nextFacing: PropFacing) {
      facingRef.current = nextFacing;
      instanceRef.current?.setCartFacing(nextFacing, false);
    },
    driveCart(deltaUnits: number) {
      instanceRef.current?.driveCart(deltaUnits);
      renderNowRef.current?.();
    },
    setBoxClosed(closed: boolean) {
      boxClosedRef.current = closed;
      instanceRef.current?.setBoxClosed(closed, false);
      renderNowRef.current?.();
    },
  }), [isKeycap, clipFrontZ]);

  React.useEffect(() => {
    if (!isCart) return;
    instanceRef.current?.setCartFacing(facing ?? 'right', false);
  }, [isCart, facing]);

  React.useEffect(() => {
    if (!isBox) return;
    instanceRef.current?.setBoxClosed(boxClosed, false);
  }, [isBox, boxClosed]);

  React.useEffect(() => {
    if (!isBox) return;
    instanceRef.current?.setBoxStyle({
      labelText: boxLabelText,
      labelColor: boxLabelColor,
      texture: boxTexture,
    });
  }, [isBox, boxLabelText, boxLabelColor, boxTexture]);

  React.useEffect(() => {
    if (!isHolidayTree) return;
    instanceRef.current?.setTreeDecor(treeDecor);
    renderNowRef.current?.();
  }, [isHolidayTree, treeDecor]);

  React.useEffect(() => {
    if (isKeycap && !hidden) {
      preloadKeycapProfile(soundProfile ?? DEFAULT_KEYCAP_SOUND_PROFILE);
    }
  }, [isKeycap, hidden, soundProfile]);

  React.useEffect(() => {
    if (isKeycap) return; // Keycap pet contact is driven imperatively per-frame by foot elevation
    instanceRef.current?.setInteracting(interacting);
    prevInteractingRef.current = interacting;
  }, [interacting, isKeycap]);

  React.useEffect(() => {
    instanceRef.current?.setManualPressed(manualPressed);
  }, [manualPressed]);

  React.useEffect(() => {
    if (!isKeycap) return;
    instanceRef.current?.setKeycapColors(
      capColor ?? DEFAULT_KEYCAP_CAP_COLOR,
      switchColor ?? DEFAULT_KEYCAP_SWITCH_COLOR,
    );
  }, [isKeycap, capColor, switchColor]);

  React.useEffect(() => {
    if (!fxSignal || fxSignal.seq === lastSeqRef.current) return;
    lastSeqRef.current = fxSignal.seq;
    const inst = instanceRef.current;
    if (!inst) return;
    if (fxSignal.kind === 'squash' || fxSignal.kind === 'flash') {
      inst.triggerImpact(fxSignal.strength ?? 1);
      if (isKeycap && clipFrontZ === undefined && fxSignal.kind === 'squash' && soundVolume > 0.001) {
        const now = performance.now();
        if (now - lastKeycapDownMsRef.current > 70) {
          lastKeycapDownMsRef.current = now;
          playKeycapSound(soundProfile ?? DEFAULT_KEYCAP_SOUND_PROFILE, 'down', soundVolume);
        }
      }
    } else {
      inst.triggerPetInteract();
    }
  }, [fxSignal, isKeycap, clipFrontZ, soundProfile, soundVolume]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    const item = getPetItem(id);
    if (!canvas || !item?.glb) return;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let instance: SmartObjectInstance | null = null;
    let usage: ReturnType<typeof createDeskUsageBloom> = null;
    let stopUsageStyle: (()=>void) | undefined;
    let radio: SignalBloomBeat | null = null;
    let radioMeter: ReturnType<typeof acquireSignalBloomMeter> | null = null;

    let downloaded = false;
    statusRef.current?.('loading');
    (async () => {
      try {
        const asset = await withPlacementLoadDeadline(
          signal => loadWorkshopFromUrl(item.glb, { idHint: id, siblingManifest: item.workshopManifest }, signal),
          disposeWorkshopAsset,
        );
        downloaded = true;
        if (disposed) {
          new SmartObjectInstance(id, asset).dispose();
          return;
        }

        const spec = propModelSpec(id);
        const crop = propSnapshotCrop(id, rotationRef.current, rotationXRef.current, rotationZRef.current);
        renderer = createTransparentRenderer(canvas, crop.w, crop.h, isBoomboxPropId(id));
        if (!renderer) {
          statusRef.current?.('unavailable');
          new SmartObjectInstance(id, asset).dispose();
          return;
        }
        if (clipFrontZ !== undefined) {
          renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, 1), -clipFrontZ * spec.widthM)];
        }

        const scene = new THREE.Scene();
        addOverlayLights(scene);
        asset.root.scale.setScalar(spec.widthM);
        const yaw = new THREE.Group();
        yaw.add(asset.root);
        scene.add(yaw);

        const pitch = (BED_VIEW_PITCH_DEG * Math.PI) / 180;
        const targetY = spec.floorUnits * spec.widthM;
        const fullH = 2 * BED_CAMERA_DISTANCE_M * Math.tan(((BED_FOV_DEG / 2) * Math.PI) / 180) * BED_SNAPSHOT_PPM;
        const fullW = fullH * 4;
        const camera = new THREE.PerspectiveCamera(BED_FOV_DEG, 4, 0.05, 20);
        camera.position.set(0, targetY + BED_CAMERA_DISTANCE_M * Math.sin(pitch), BED_CAMERA_DISTANCE_M * Math.cos(pitch));
        camera.lookAt(0, targetY, 0);
        let lastRotation = NaN;
        let lastRotationX = NaN;
        let lastRotationZ = NaN;
        const render = () => {
          const rotation = rotationRef.current;
          const rotationX = rotationXRef.current;
          const rotationZ = rotationZRef.current;
          if (rotation !== lastRotation || rotationX !== lastRotationX || rotationZ !== lastRotationZ) {
            lastRotation = rotation;
            lastRotationX = rotationX;
            lastRotationZ = rotationZ;
            const crop = propSnapshotCrop(id, rotation, rotationX, rotationZ);
            yaw.rotation.set(THREE.MathUtils.degToRad(rotationX), THREE.MathUtils.degToRad(rotation), THREE.MathUtils.degToRad(rotationZ), 'YXZ');
            yaw.position.y = crop.groundLift;
            renderer!.setSize(crop.w, crop.h, false);
            camera.setViewOffset(fullW, fullH, fullW / 2 + crop.minX, fullH / 2 + crop.minY, crop.w, crop.h);
            camera.updateProjectionMatrix();
          }
          renderer!.render(scene, camera);
        };

        instance = new SmartObjectInstance(id, asset);
        if (isUsageBloomPropId(id)) {
          asset.modelRoot.scale.setScalar(5.4);
          usage = createDeskUsageBloom(asset.modelRoot);
          if (usage) canvas.dataset.usageBloom = 'compact';
          const applyStyle = (style:BloomStyle) => {
            usage?.style(style); canvas.dataset.usageSkin=style.skin; canvas.dataset.usageDecoration=style.decor; render();
          };
          applyStyle(usageBloomStyle(id));
          stopUsageStyle=subscribeUsageBloomStyle(id,applyStyle);
          usageDisplay.current = () => {
            if (!usage) return null;
            const rect = usage.projectScreen(camera, canvas.getBoundingClientRect());
            return rect ? { source: usage.display, rect } : null;
          };
          usageHit.current = (x, y) => {
            if (!usage) return false;
            const box = canvas.getBoundingClientRect();
            if (!box.width || !box.height) return false;
            const ray = new THREE.Raycaster();
            ray.setFromCamera(new THREE.Vector2(((x-box.left)/box.width)*2-1,1-((y-box.top)/box.height)*2), camera);
            const hit = usage.hit(ray);
            if (hit !== 'dial') return false;
            usage.turn(); canvas.dataset.usageDialTurns = String(Number(canvas.dataset.usageDialTurns || 0) + 1);
            render();
            return true;
          };
        }
        if (isBoomboxPropId(id)) {
          radio = SignalBloomBeat.create(asset.modelRoot, asset.clips.get('Bloom_Open'),
            renderer.getContext().getContextAttributes()?.stencil ?? false);
          if (radio) radioMeter = acquireSignalBloomMeter();
        }
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
        // Preserve spec.widthM scale (SmartObjectInstance.update reads manifest.placement.defaultScale)
        instance.manifest.placement.defaultScale = spec.widthM;
        if (isKeycapPropId(id)) {
          instance.setKeycapColors(
            capColorRef.current ?? DEFAULT_KEYCAP_CAP_COLOR,
            switchColorRef.current ?? DEFAULT_KEYCAP_SWITCH_COLOR,
          );
          if (manualPressedRef.current) {
            instance.setManualPressed(true);
          }
        }
        if (isCartPropId(id)) {
          instance.setCartFacing(facingRef.current, true);
        }
        if (isBoxPropId(id)) {
          instance.setBoxClosed(boxClosedRef.current, true);
          if (boxLabelTextRef.current || boxLabelColorRef.current || boxTextureRef.current) {
            instance.setBoxStyle({
              labelText: boxLabelTextRef.current,
              labelColor: boxLabelColorRef.current,
              texture: boxTextureRef.current,
            });
          }
        }
        if (isHolidayTreePropId(id) && treeDecorRef.current) {
          instance.setTreeDecor(treeDecorRef.current);
        }
        instanceRef.current = instance;
        if (interactingRef.current) {
          instance.setInteracting(true);
        }

        renderNowRef.current = () => {
          if (disposed || hiddenRef.current || !renderer || !instance) return;
          render();
        };

        let lastMs = performance.now();
        const minFrameMs = isKeycapPropId(id) || isCartPropId(id) ? 14 : 32;
        const renderTick = (nowMs: number) => {
          if (disposed) return;
          rafId = requestAnimationFrame(renderTick);
          if (hiddenRef.current || (typeof document !== 'undefined' && document.hidden)) return;
          if (nowMs - lastMs < minFrameMs) return;
          const dt = Math.min(0.05, (nowMs - lastMs) / 1000);
          lastMs = nowMs;
          instance!.update(dt, 0, 0);

          if (radio) {
            const playing = radioPlayingRef.current;
            radio.tick(dt, playing || isRadioAppearancePreviewing(id, nowMs),
              radioMeter?.read(nowMs, playing && !reduce.matches), reduce.matches, radioPlaybackAppearance(id, nowMs));
          }
          render();
        };
        instance.update(0.016, 0, 0);
        render();
        statusRef.current?.('ready');
        rafId = requestAnimationFrame(renderTick);
      } catch {
        if (!disposed) statusRef.current?.(downloaded ? 'unavailable' : 'failed');
      }
    })();

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      renderNowRef.current = null;
      instanceRef.current = null;
      radioMeter?.close();
      radio?.dispose();
      usageHit.current = null; usageDisplay.current = null; stopUsageStyle?.(); usage?.dispose();
      instance?.dispose();
      renderer?.dispose();
    };
  }, [id, clipFrontZ]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      className="pointer-events-none block h-full w-full select-none"
    />
  );
});
WorkshopPropCanvas.displayName = 'WorkshopPropCanvas';

/**
 * Renders an active Workshop toy `.glb` inside `DeskPetLayer`'s toy container with live
 * 3D animations and full multi-angle 3-axis rotation driven by `toyStateRef` velocity & dragging.
 */
export const WorkshopToyCanvas: React.FC<{
  itemId: string;
  toyStateRef: React.MutableRefObject<ToyState>;
  hidden: boolean;
}> = ({ itemId, toyStateRef, hidden }) => {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const canvasAspect = 1.5;

  React.useEffect(() => {
    const canvas = canvasRef.current;
    const item = getPetItem(itemId);
    if (!canvas || !item?.glb) return;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let instance: SmartObjectInstance | null = null;

    (async () => {
      try {
        const asset = await loadWorkshopFromUrl(item.glb, { idHint: itemId, siblingManifest: item.workshopManifest });
        if (disposed) {
          new SmartObjectInstance(itemId, asset).dispose();
          return;
        }

        const canonicalId = itemId.replace(/^workshop[_-]/, '');
        const isPopToy = canonicalId === 'xmas_gift_box' || canonicalId === 'newyear_popper';
        const sizePx = isPopToy ? 192 : 160;
        renderer = createTransparentRenderer(canvas, sizePx, sizePx * canvasAspect);
        if (!renderer) {
          new SmartObjectInstance(itemId, asset).dispose();
          return;
        }

        // Center model geometry on spinPivot origin so 3D rotation tumbles smoothly without wobbling
        asset.root.updateMatrixWorld(true);
        const contactModel = asset.root.getObjectByName(
          canonicalId === 'orange_ball' ? 'orange_sphere' : canonicalId === 'xmas_gift_box' ? 'Gift_Body'
            : canonicalId === 'newyear_popper' ? 'Popper_Body' : '',
        ) ?? asset.root;
        const box = new THREE.Box3().setFromObject(contactModel, true);
        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        box.getCenter(center);
        box.getSize(size);
        if (isPopToy) {
          asset.root.position.set(-center.x, -box.min.y, -center.z);
        } else {
          asset.root.position.sub(center);
        }

        const spinPivot = new THREE.Group();
        spinPivot.rotation.set(0.18, -0.35, 0);
        spinPivot.add(asset.root);

        // World-space squash wrapper sits OUTSIDE spinPivot so bounce squash stays vertical, never diagonal/sheared
        const squashGroup = new THREE.Group();
        const heading = new THREE.Group();
        heading.add(spinPivot);
        squashGroup.add(heading);

        const scene = new THREE.Scene();
        addOverlayLights(scene);
        scene.add(squashGroup);

        const nominalSpan = Math.max(size.x, size.y, 0.08);
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
        camera.position.z = Math.max(5, nominalSpan * 3);
        const renderAtContact = () => {
          squashGroup.updateMatrixWorld(true);
          box.setFromObject(contactModel, true);
          box.getCenter(center);
          // The lower canvas edge is the same floor/contact point used by toy physics.
          // Extra canvas above the collider gives stems and effects room to move.
          const width = Math.max(nominalSpan, box.max.x - box.min.x) * 1.015;
          camera.left = center.x - width / 2;
          camera.right = center.x + width / 2;
          camera.bottom = box.min.y;
          camera.top = box.min.y + width * canvasAspect;
          camera.updateProjectionMatrix();
          renderer!.render(scene, camera);
        };

        instance = new SmartObjectInstance(itemId, asset);
        // Keep uniform scale (1, 1, 1) on asset.root; world-space squashGroup handles bounce squash cleanly
        instance.manifest.placement.defaultScale = 1;
        instance.manifest.physics.squashOnImpact = false;
        instance.manifest.physics.wobbleOnPetInteract = false;

        const isRollBall = item.toy?.spin === 'roll';
        if (!isRollBall && toyStateRef.current.facing < 0) heading.rotation.y = Math.PI;
        if (!isRollBall) {
          instance.setAutoIdle(true);
          instance.startIdle();
        }
        const WORLD_X = new THREE.Vector3(1, 0, 0);
        const WORLD_Z = new THREE.Vector3(0, 0, 1);
        const baseQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, -0.35, 0));
        const tiltEuler = new THREE.Euler(0.18, -0.35, 0);
        const targetQuat = new THREE.Quaternion();

        let bounceSquash = 0;
        let prevVy = toyStateRef.current.vy;
        let prevRoll = toyStateRef.current.angleDeg;
        let lastInteractSeq = toyStateRef.current.interactSeq ?? 0;
        let lastMs = performance.now();

        const renderTick = (nowMs: number) => {
          if (disposed) return;
          rafId = requestAnimationFrame(renderTick);
          if (hidden || (typeof document !== 'undefined' && document.hidden)) return;
          if (nowMs - lastMs < 32) return;
          const dt = Math.min(0.05, (nowMs - lastMs) / 1000);
          lastMs = nowMs;

          const toy = toyStateRef.current;
          const speedPx = Math.hypot(toy.vx, toy.vy);
          if (!isRollBall && !toy.dragging) {
            const target = toy.facing < 0 ? Math.PI : 0;
            heading.rotation.y += (target - heading.rotation.y) * (1 - Math.exp(-13 * dt));
          }

          const nextSeq = toy.interactSeq ?? 0;
          if (nextSeq !== lastInteractSeq) {
            lastInteractSeq = nextSeq;
            if (!isRollBall) {
              instance!.triggerPetInteract(null, toy.vx >= 0 ? 1 : -1, false);
              bounceSquash = Math.max(bounceSquash, 0.16);
            }
          }

          // Trigger world-Y bounce squash (and baked impact for non-ball toys) when vertical velocity reverses sharply
          if (prevVy > 90 && toy.vy < -40) {
            bounceSquash = Math.min(0.22, prevVy / 2400);
            if (!isRollBall) {
              instance!.triggerImpact(Math.min(1.5, prevVy / 450));
            }
          }
          prevVy = toy.vy;

          bounceSquash *= Math.exp(-14 * dt);
          const sy = Math.max(0.75, 1 - bounceSquash);
          const sxz = 1 / Math.sqrt(sy);
          squashGroup.scale.set(sxz, sy, sxz);

          // Pointer drag is translation only. Bounces and rolling still animate after release.
          if (!toy.dragging && isPopToy) {
            if (speedPx > 8) {
              const rockZ = Math.max(-0.32, Math.min(0.32, -toy.vx / 650));
              const rockX = Math.max(-0.2, Math.min(0.2, toy.vy / 900));
              tiltEuler.set(0.18 + rockX, -0.35, rockZ);
              targetQuat.setFromEuler(tiltEuler);
              spinPivot.quaternion.slerp(targetQuat, Math.min(1, dt * 10));
            } else {
              spinPivot.quaternion.slerp(baseQuat, Math.min(1, dt * 8));
            }
          } else if (!toy.dragging && isRollBall) {
            const rolledDegrees = THREE.MathUtils.euclideanModulo(toy.angleDeg - prevRoll + 180, 360) - 180;
            spinPivot.rotateOnWorldAxis(WORLD_Z, -THREE.MathUtils.degToRad(rolledDegrees));
            if (speedPx > 8) spinPivot.rotateOnWorldAxis(WORLD_X, (toy.vy * dt) / 90);
          }
          prevRoll = toy.angleDeg;

          if (!isRollBall) {
            instance!.update(dt, 0, 0);
          }
          renderAtContact();
        };

        if (!isRollBall) {
          instance.update(0.016, 0, 0);
        }
        renderAtContact();
        rafId = requestAnimationFrame(renderTick);
      } catch {
        // Fallback: safe no-op in jsdom/offline
      }
    })();

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      instance?.dispose();
      renderer?.dispose();
    };
  }, [itemId, toyStateRef, hidden]);

  return (
    <canvas
      ref={canvasRef}
      data-workshop-toy={itemId}
      className="pointer-events-none absolute bottom-0 left-0 block w-full select-none"
      style={{ height: `${canvasAspect * 100}%` }}
    />
  );
};
