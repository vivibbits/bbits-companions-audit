import type { PetPropInput } from './placedProps';
import { isBoxPropId, isCartPropId } from './petItems';
import type { WorkAreaRect } from './perch';
import type { CatDimensions, PetClipName, PetFxEvent, PetGait, PetYawMode } from './petBrain';

export type PropFxKind = 'squash' | 'wobble' | 'jiggle' | 'flash' | 'knock' | 'nudge';

export interface PropFxEvent {
  id: string;
  kind: PropFxKind;
  seq: number;
  /** 'knock' / 'nudge': movement direction, away from the pet. */
  dir?: -1 | 1;
  /** 'squash' from a dropped pet's contact (BRIEF-I5 section 7): 1 = the I4 hop; higher drops squash harder. */
  strength?: number;
}

export interface CameraTriggerEvent {
  id: string;
  x: number;
  y: number;
}

export type PropBeat =
  | {
    do: 'go_to';
    x: number;
    gait: PetGait;
    inProp?: boolean;
    y?: number;
    /** Uses cross-screen edge navigation (used on initial approach). */
    approach?: boolean;
    propFx?: PropFxKind;
    propFxInterval?: number;
  }
  | { do: 'face'; facing: -1 | 1 }
  | {
    do: 'arc';
    clip: 'jump_up' | 'pounce' | 'hop_down' | 'happy_hop' | 'social_startle_jump';
    targetX: number;
    targetY: number;
    duration: number;
    arcHeight?: number;
    inPropOnStart?: boolean;
    boxExit?: boolean;
    inPropOnLand?: boolean;
    /** The whole arc is drawn in front of the prop (a bounce on the mushroom cap). */
    inPropThrough?: boolean;
    startFx?: PropFxKind;
    landFx?: PropFxKind;
  }
  | {
    do: 'play';
    clip: PetClipName;
    sec?: number;
    loop?: boolean;
    yaw?: PetYawMode;
    inProp?: boolean;
    y?: number;
    propFx?: PropFxKind;
    propFxAt?: number;
    /** With propFx 'squash': how hard (see PropFxEvent.strength). */
    propFxStrength?: number;
    /** With propFx 'knock': the far side the stacked item tumbles off. */
    knockDir?: -1 | 1;
    fx?: { kind: PetFxEvent['kind']; atProp?: boolean; count?: number };
    /** 'joy': she had fun (mood.played(): joy up, hearts). */
    onComplete?: 'feed_tray' | 'joy';
    triggerCameraAt?: number;
    isPose?: boolean;
    isNap?: boolean;
  };

export interface PropPlaySession {
  id: string;
  beats: PropBeat[];
  beat: number;
  elapsed: number;
  startX: number;
  startY: number;
  fxFired: boolean;
  propFxFired: boolean;
  cameraFired: boolean;
  lastLoopFxAt: number;
  side: -1 | 1;
  /** Compatibility phase tag for inspection & existing tests. */
  phase: 'approach' | 'through' | 'sniff' | 'eat' | 'pose' | 'play';
  clip: PetClipName;
  yaw: PetYawMode;
  duration: number;
  targetX: number;
  returned: boolean;
  /** Last observed prop position so dragging a prop carries an occupying pet 1:1. */
  lastPropX?: number;
  lastPropY?: number;
  lastPropFeetY?: number;
  onBoxLid?: boolean;
  onBalanceTop?: boolean;
  lastCartVx?: number;
  cartSpeedSmooth?: number;
  cartReaction?: 'happy_hop' | 'social_startle_jump';
  cartReactionUntil?: number;
  cartFxAt?: number;
  /** Travel guard state is local to a beat; intentional seated play and box waits do not use it. */
  travelBest?: number;
  travelStillSec?: number;
  waitingForLid?: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return hi < lo ? (lo + hi) / 2 : v < lo ? lo : v > hi ? hi : v;
}

function workAreaBoundsFor(prop: PetPropInput, areas: readonly WorkAreaRect[], dims: CatDimensions): { lo: number; hi: number } {
  const wa = areas.find((a) => prop.x >= a.x && prop.x <= a.x + a.w && Math.abs(a.y + a.h - prop.y) <= 12)
    ?? areas.find((a) => prop.x >= a.x && prop.x <= a.x + a.w)
    ?? areas[0]
    ?? { x: 0, y: 0, w: 1280, h: 760 };
  const margin = Math.min(dims.groundEdgeMargin, Math.max(dims.edgeMargin, wa.w * 0.25));
  return { lo: wa.x + margin, hi: Math.max(wa.x + margin, wa.x + wa.w - margin) };
}

export function buildBoxExit(prop: PetPropInput, areas: readonly WorkAreaRect[], dims: CatDimensions, side: -1 | 1, fromLid = false): PropBeat[] {
  const { lo, hi } = workAreaBoundsFor(prop, areas, dims);
  const reach = prop.halfW + 38 * dims.scale;
  const preferred = clamp(prop.x + side * reach, lo, hi);
  const other = clamp(prop.x - side * reach, lo, hi);
  const targetX = Math.abs(preferred - prop.x) < prop.halfW && Math.abs(other - prop.x) > Math.abs(preferred - prop.x)
    ? other : preferred;
  return [
    { do: 'face', facing: targetX < prop.x ? -1 : 1 },
    {
      do: 'arc', clip: fromLid ? 'hop_down' : 'pounce', targetX, targetY: prop.y, duration: 0.65,
      boxExit: true,
      ...(!fromLid ? { inPropOnStart: true, startFx: 'wobble' } as const : {}),
    },
  ];
}

/**
 * Where a pet can land on a perch surface whose top may hold items: the centre when it is empty,
 * else the middle of the widest free gap at least `needPx` wide, else null (occupied: no perching).
 */
export function perchSpot(prop: PetPropInput, needPx: number): number | null {
  const items = prop.topItems ?? [];
  if (!items.length) return prop.x;
  const half = prop.surfaceHalfW ?? prop.innerHalfW;
  const lo = prop.x - half;
  const hi = prop.x + half;
  let best: { x: number; w: number } | null = null;
  let cursor = lo;
  for (const it of [...items].sort((a, b) => a.x1 - b.x1)) {
    const w = Math.min(it.x1, hi) - cursor;
    if (!best || w > best.w) best = { x: cursor + w / 2, w };
    cursor = Math.max(cursor, it.x2);
  }
  if (hi - cursor > (best?.w ?? -Infinity)) best = { x: (cursor + hi) / 2, w: hi - cursor };
  return best && best.w >= needPx ? best.x : null;
}

/** Share of swat sessions at a stacked item that knock it off the far side (BRIEF-I5 section 3). */
export const KNOCK_OFF_CHANCE = 0.10;

export interface PropPlayScriptContext {
  prop: PetPropInput;
  petX: number;
  petY: number;
  dims: CatDimensions;
  areas: readonly WorkAreaRect[];
  rng: () => number;
  canEatTray: boolean;
  allowMushroomNap: boolean;
  poseSide: -1 | 1;
  leadHappyHop?: boolean;
  /** True only for an owner-directed play request, never idle exploration. */
  allowDisplacement?: boolean;
  /**
   * Shared items (multi-pet only): another pet already plays here. Tunnel: enter from the end
   * opposite `peerX` and peek `slot` steps further inside. Absent = the solo script, unchanged.
   */
  peerX?: number;
  slot?: number;
}

/** Builds a short, lively 8-25 s solo play session script for a placed item. */
export function buildPropPlayBeats(ctx: PropPlayScriptContext): { beats: PropBeat[]; side: -1 | 1 } {
  const { prop, petX, dims, areas, rng } = ctx;
  const s = dims.scale;
  const { lo, hi } = workAreaBoundsFor(prop, areas, dims);
  const cx = (x: number) => clamp(x, lo, hi);
  const side: -1 | 1 = petX <= prop.x ? -1 : 1;
  const beats: PropBeat[] = [];
  const rngRange = (a: number, b: number) => a + (b - a) * rng();

  if (ctx.leadHappyHop) {
    beats.push({ do: 'face', facing: prop.x >= petX ? 1 : -1 });
    beats.push({ do: 'play', clip: 'happy_hop', yaw: 'three_quarter' });
  }

  if (prop.on) {
    // Stacked item (BRIEF-I5 section 3), played from the floor: look up at it, wiggle, swat up -> it wobbles.
    // Regular exploration is decorative. Only a deliberate play request can displace a stack.
    const faceItem: -1 | 1 = side === -1 ? 1 : -1;
    const mayMove = !!ctx.allowDisplacement && !prop.locked;
    const knock = mayMove && rng() < KNOCK_OFF_CHANCE;
    beats.push({ do: 'go_to', x: cx(prop.x + side * (prop.halfW + 14 * s)), gait: 'trot', approach: true });
    beats.push({ do: 'face', facing: faceItem });
    beats.push({ do: 'play', clip: 'look_around', sec: 1.4, loop: true, yaw: 'three_quarter' });
    beats.push({ do: 'play', clip: 'crouch_wiggle', sec: 1.0, loop: true, yaw: 'profile' });
    beats.push({ do: 'play', clip: 'swat', yaw: 'profile', ...(!prop.locked ? { propFx: 'wobble', propFxAt: 0.2 } : {}) });
    beats.push({ do: 'play', clip: 'crouch_wiggle', sec: 0.6, loop: true, yaw: 'profile' });
    if (knock) {
      beats.push({ do: 'play', clip: 'swat', yaw: 'profile', propFx: 'knock', propFxAt: 0.25, knockDir: faceItem });
      const innocent: PetClipName = rng() < 0.5 ? 'happy_hop' : 'look_around';
      beats.push({ do: 'play', clip: innocent, sec: innocent === 'look_around' ? 1.6 : undefined, loop: innocent === 'look_around', yaw: 'three_quarter' });
    } else {
      beats.push({ do: 'play', clip: 'swat', yaw: 'profile', ...(mayMove
        ? { propFx: 'nudge', propFxAt: 0.2, knockDir: faceItem }
        : !prop.locked ? { propFx: 'wobble', propFxAt: 0.2 } : {}) });
      beats.push({ do: 'play', clip: 'look_around', sec: 1.2, loop: true, yaw: 'three_quarter' });
    }
    return { beats, side };
  }

  switch (prop.behaviour) {
    case 'perch': {
      if (isCartPropId(prop.id)) {
        // Mini shopping cart: hop into the wire basket and ride cozily while the owner can drive it left/right.
        const launchOffset = prop.halfW + 18 * s;
        const landOffset = prop.halfW + 36 * s;
        let curSide: -1 | 1 = side;
        if (Math.abs(cx(prop.x + curSide * launchOffset) - prop.x) < prop.halfW * 0.5) curSide = (curSide === 1 ? -1 : 1);
        let exitSide: -1 | 1 = curSide === 1 ? -1 : 1;
        if (Math.abs(cx(prop.x + exitSide * landOffset) - prop.x) < prop.halfW * 0.6) exitSide = curSide;
        beats.push({ do: 'go_to', x: cx(prop.x + curSide * launchOffset), gait: 'trot', approach: true });
        beats.push({ do: 'face', facing: curSide === -1 ? 1 : -1 });
        beats.push({ do: 'play', clip: 'crouch_wiggle', sec: 0.55, loop: true, yaw: 'profile' });
        beats.push({
          do: 'arc',
          clip: 'jump_up',
          targetX: prop.x,
          targetY: prop.feetY - 96 * s,
          duration: 0.34,
          arcHeight: 36 * s,
        });
        beats.push({
          do: 'arc',
          clip: 'hop_down',
          targetX: prop.x,
          targetY: prop.feetY,
          duration: 0.22,
          arcHeight: 6 * s,
          inPropOnLand: true,
          landFx: 'wobble',
        });
        beats.push({ do: 'play', clip: 'land', sec: 0.25, yaw: 'profile', inProp: true, y: prop.feetY });
        beats.push({ do: 'play', clip: 'sit_down', yaw: 'profile', inProp: true, y: prop.feetY });
        beats.push({ do: 'play', clip: 'idle', sec: rngRange(6.5, 10.5), loop: true, yaw: 'profile', inProp: true, y: prop.feetY });
        beats.push({ do: 'play', clip: 'look_around', sec: rngRange(2.0, 3.0), loop: true, yaw: 'three_quarter', inProp: true, y: prop.feetY });
        beats.push({ do: 'play', clip: 'stand_up', yaw: 'profile', inProp: true, y: prop.feetY });
        beats.push({ do: 'face', facing: exitSide });
        beats.push({
          do: 'arc',
          clip: 'jump_up',
          targetX: prop.x,
          targetY: prop.feetY - 96 * s,
          duration: 0.24,
          arcHeight: 16 * s,
          inPropOnStart: true,
          startFx: 'wobble',
        });
        beats.push({
          do: 'arc',
          clip: 'hop_down',
          targetX: cx(prop.x + exitSide * landOffset),
          targetY: prop.y,
          duration: 0.42,
          arcHeight: 38 * s,
        });
        beats.push({ do: 'play', clip: 'land', sec: 0.3, yaw: 'profile' });
        break;
      }

      // Mushroom hop perch: trot to it -> jump_up onto cap -> happy_hop or look_around ->
      // pounce off front onto floor (or hop_down) -> trot small lap -> jump up again; 2-3 rounds.
      // Nap on top only 1 in 6 sessions and for 40-90 s max.
      const rounds = 2 + (rng() < 0.45 ? 1 : 0);
      const willNap = ctx.allowMushroomNap && rng() < 1 / 6;
      const perchX = perchSpot(prop, dims.hitW) ?? prop.x;
      const launchOffset = prop.halfW + 16 * s;
      const landOffset = prop.halfW + 34 * s;
      const lapOffset = prop.halfW + 76 * s;

      let curSide: -1 | 1 = side;
      if (Math.abs(cx(prop.x + curSide * launchOffset) - prop.x) < prop.halfW * 0.5) curSide = (curSide === 1 ? -1 : 1);

      beats.push({ do: 'go_to', x: cx(prop.x + curSide * launchOffset), gait: 'trot', approach: true });
      for (let r = 0; r < rounds; r++) {
        beats.push({ do: 'face', facing: curSide === -1 ? 1 : -1 });
        beats.push({
          do: 'arc',
          clip: 'jump_up',
          targetX: perchX,
          targetY: prop.feetY,
          duration: 0.55,
          arcHeight: 46 * s,
          inPropOnLand: true,
          landFx: 'squash',
        });

        const topClip: PetClipName = r === 0
          ? (rng() < 0.55 ? 'happy_hop' : 'look_around')
          : (r % 2 === 1 ? 'look_around' : 'happy_hop');
        beats.push({
          do: 'play',
          clip: topClip,
          sec: topClip === 'look_around' ? 1.5 : undefined,
          loop: topClip === 'look_around',
          yaw: 'three_quarter',
          inProp: true,
          y: prop.feetY,
        });

        const isLast = r === rounds - 1;
        let exitSide: -1 | 1 = r % 2 === 0 ? (curSide === 1 ? -1 : 1) : curSide;
        if (Math.abs(cx(prop.x + exitSide * landOffset) - prop.x) < prop.halfW * 0.6) {
          exitSide = (exitSide === 1 ? -1 : 1);
        }

        if (isLast && willNap) {
          const napSec = rngRange(40, 80);
          beats.push({ do: 'play', clip: 'lie_down', yaw: 'three_quarter', inProp: true, y: prop.feetY });
          beats.push({ do: 'play', clip: 'sleep', sec: napSec, loop: true, yaw: 'three_quarter', inProp: true, y: prop.feetY, isNap: true });
          beats.push({ do: 'play', clip: 'wake_up', yaw: 'three_quarter', inProp: true, y: prop.feetY });
          beats.push({ do: 'play', clip: 'stand_up', yaw: 'three_quarter', inProp: true, y: prop.feetY });
          beats.push({ do: 'face', facing: exitSide });
          beats.push({
            do: 'arc',
            clip: 'hop_down',
            targetX: cx(prop.x + exitSide * landOffset),
            targetY: prop.y,
            duration: 0.55,
            arcHeight: 28 * s,
            inPropOnStart: true,
            startFx: 'squash',
          });
          beats.push({ do: 'play', clip: 'land', sec: 0.35, yaw: 'profile' });
        } else {
          const offClip: 'pounce' | 'hop_down' = (!isLast || rng() < 0.65) ? 'pounce' : 'hop_down';
          beats.push({ do: 'face', facing: exitSide });
          beats.push({
            do: 'arc',
            clip: offClip,
            targetX: cx(prop.x + exitSide * landOffset),
            targetY: prop.y,
            duration: 0.52,
            arcHeight: offClip === 'pounce' ? 38 * s : 26 * s,
            inPropOnStart: true,
            startFx: 'squash',
          });
          beats.push({ do: 'play', clip: 'land', sec: 0.32, yaw: 'profile' });

          if (!isLast) {
            const lapOut = cx(prop.x + exitSide * lapOffset);
            const nextLaunch = cx(prop.x + exitSide * launchOffset);
            beats.push({ do: 'go_to', x: lapOut, gait: 'trot' });
            beats.push({ do: 'go_to', x: nextLaunch, gait: 'trot' });
            curSide = exitSide;
          }
        }
      }
      break;
    }

    case 'tunnel': {
      if (isBoxPropId(prop.id)) {
        // Open-top cardboard box: trot beside -> crouch_wiggle -> jump UP & OVER the top rim INTO the box ->
        // peek/look around & sit inside (front wall covers lower body, flaps react) -> jump UP & OUT over the rim.
        const launchOffset = prop.halfW + 20 * s;
        let entrySide: -1 | 1 = side;
        if (Math.abs(cx(prop.x + entrySide * launchOffset) - prop.x) < prop.halfW * 0.5) entrySide = (entrySide === 1 ? -1 : 1);
        const exitSide = entrySide === 1 ? -1 : 1;
        const jumpArcH = Math.max(108 * s, prop.halfW * 1.15 + 48 * s);
        const insideX = cx(prop.x + (ctx.slot ? (ctx.slot % 2 ? 1 : -1) * Math.min(18 * s, prop.halfW * 0.25) : 0));

        beats.push({ do: 'go_to', x: cx(prop.x + entrySide * launchOffset), gait: 'trot', approach: true });
        beats.push({ do: 'face', facing: entrySide === -1 ? 1 : -1 });
        beats.push({ do: 'play', clip: 'crouch_wiggle', sec: 0.65, loop: true, yaw: 'profile' });
        beats.push({
          do: 'arc',
          clip: 'jump_up',
          targetX: insideX,
          targetY: prop.feetY,
          duration: 0.62,
          arcHeight: jumpArcH,
          inPropOnLand: true,
          landFx: 'squash',
        });
        beats.push({ do: 'play', clip: 'land', sec: 0.26, yaw: 'three_quarter', inProp: true, y: prop.feetY });
        beats.push({ do: 'play', clip: 'look_around', sec: rngRange(2.0, 3.0), loop: true, yaw: 'three_quarter', inProp: true, y: prop.feetY });
        beats.push({ do: 'play', clip: 'happy_hop', yaw: 'three_quarter', inProp: true, y: prop.feetY, propFx: 'wobble', propFxAt: 0.1 });
        beats.push({ do: 'play', clip: 'sit_down', yaw: 'three_quarter', inProp: true, y: prop.feetY });
        beats.push({ do: 'play', clip: 'idle', sec: rngRange(4.5, 7.5), loop: true, yaw: 'three_quarter', inProp: true, y: prop.feetY });
        beats.push({ do: 'play', clip: 'stand_up', yaw: 'three_quarter', inProp: true, y: prop.feetY });
        beats.push(...buildBoxExit(prop, areas, dims, exitSide));
        beats.push({ do: 'play', clip: 'land', sec: 0.32, yaw: 'profile' });
        break;
      }

      // Quilt play tunnel: crouch_wiggle at near opening 1 s -> run through (front half over her) ->
      // stop at far opening and look_around 1.5 s with rear still inside -> pounce out ->
      // turn and dash back through; 1-3 passes (weighted toward 2-3 passes so dash-back happens regularly).
      const passRoll = rng();
      const passes = passRoll < 0.65 ? 2 : 3;
      const nearOffset = prop.halfW + 26 * s;
      const peekOffset = Math.max(6 * s, prop.halfW - 10 * s);
      const outOffset = prop.halfW + 58 * s;

      let entrySide: -1 | 1 = ctx.peerX === undefined ? side : ctx.peerX <= prop.x ? 1 : -1;
      // A second pet in the tunnel stops to peek a little further in, so the two do not stack up.
      const peekInset = (ctx.slot ?? 0) * 0.45 * dims.hitW;
      beats.push({ do: 'go_to', x: cx(prop.x + entrySide * nearOffset), gait: 'trot', approach: true });

      for (let p = 0; p < passes; p++) {
        const dir: -1 | 1 = entrySide === -1 ? 1 : -1;
        const farPeekX = cx(prop.x + dir * Math.max(6 * s, peekOffset - peekInset));
        const farOutX = cx(prop.x + dir * outOffset);

        beats.push({ do: 'face', facing: dir });
        beats.push({ do: 'play', clip: 'crouch_wiggle', sec: 1.0, loop: true, yaw: 'profile' });
        beats.push({
          do: 'go_to',
          x: farPeekX,
          gait: 'run',
          inProp: true,
          y: prop.feetY,
          propFx: 'wobble',
          propFxInterval: 0.34,
        });
        beats.push({
          do: 'play',
          clip: 'look_around',
          sec: 1.5,
          loop: true,
          yaw: 'profile',
          inProp: true,
          y: prop.feetY,
        });
        beats.push({
          do: 'arc',
          clip: 'pounce',
          targetX: farOutX,
          targetY: prop.y,
          duration: 0.5,
          arcHeight: 34 * s,
          inPropOnStart: true,
        });
        beats.push({ do: 'play', clip: 'land', sec: 0.32, yaw: 'profile' });

        if (p < passes - 1) {
          entrySide = dir;
          beats.push({ do: 'face', facing: (dir === 1 ? -1 : 1) });
          beats.push({ do: 'go_to', x: cx(prop.x + entrySide * nearOffset), gait: 'run' });
        }
      }
      break;
    }

    case 'sniff': {
      // Biscuit scent tray: social_sniff at one end -> walk along -> social_sniff at the other end ->
      // swat a biscuit -> eat (if off 5 min cooldown) -> happy_hop.
      const endOffset = prop.halfW * 0.85 + 14 * s;
      const end1 = cx(prop.x + side * endOffset);
      const end2 = cx(prop.x - side * endOffset);
      beats.push({ do: 'go_to', x: end1, gait: 'trot', approach: true });
      beats.push({ do: 'face', facing: side === -1 ? 1 : -1 });
      beats.push({ do: 'play', clip: 'social_sniff', sec: 1.8, loop: true, yaw: 'profile' });
      beats.push({ do: 'go_to', x: end2, gait: 'walk' });
      beats.push({ do: 'face', facing: side });
      beats.push({ do: 'play', clip: 'social_sniff', sec: 1.8, loop: true, yaw: 'profile' });
      beats.push({ do: 'play', clip: 'swat', yaw: 'profile', propFx: 'jiggle', propFxAt: 0.2 });
      if (ctx.canEatTray) {
        beats.push({ do: 'play', clip: 'eat', sec: 2.5, loop: true, yaw: 'three_quarter', onComplete: 'feed_tray' });
      } else {
        beats.push({ do: 'play', clip: 'swat', yaw: 'profile', propFx: 'jiggle', propFxAt: 0.2 });
        beats.push({ do: 'play', clip: 'look_around', sec: 1.2, loop: true, yaw: 'three_quarter' });
      }
      beats.push({ do: 'play', clip: 'happy_hop', yaw: 'three_quarter' });
      break;
    }

    case 'pose': {
      // Meadow photo arch: trot through under the arch back and forth 2 times,
      // then sit three-quarter facing the viewer 3-5 s (pose).
      const sideOffset = prop.halfW + 22 * s;
      const nearX = cx(prop.x + side * sideOffset);
      const farX = cx(prop.x - side * sideOffset);
      const poseX = cx(prop.x + ctx.poseSide * Math.min(prop.innerHalfW * 0.55, 85 * s));
      const poseSec = rngRange(3, 5);

      beats.push({ do: 'go_to', x: nearX, gait: 'trot', approach: true });
      // Back and forth 2 times
      beats.push({ do: 'go_to', x: farX, gait: 'trot' });
      beats.push({ do: 'go_to', x: nearX, gait: 'trot' });
      beats.push({ do: 'go_to', x: farX, gait: 'trot' });
      beats.push({ do: 'go_to', x: poseX, gait: 'trot' });
      beats.push({ do: 'face', facing: ctx.poseSide === -1 ? 1 : -1 });
      beats.push({ do: 'play', clip: 'sit_down', yaw: 'three_quarter', isPose: true });
      beats.push({ do: 'play', clip: 'idle', sec: poseSec, loop: true, yaw: 'three_quarter', isPose: true });
      beats.push({ do: 'play', clip: 'stand_up', yaw: 'three_quarter' });
      break;
    }

    case 'admire': {
      // Star rosette: crouch_wiggle 1 s -> pounce at it -> swat it 2 times -> sit beside it with a sparkle.
      const crouchX = cx(prop.x + side * (prop.halfW + 96 * s));
      const swatX = cx(prop.x + side * (prop.halfW + 34 * s));
      const faceProp: -1 | 1 = side === -1 ? 1 : -1;
      beats.push({ do: 'go_to', x: crouchX, gait: 'trot', approach: true });
      beats.push({ do: 'face', facing: faceProp });
      beats.push({ do: 'play', clip: 'crouch_wiggle', sec: 1.0, loop: true, yaw: 'profile' });
      beats.push({
        do: 'arc',
        clip: 'pounce',
        targetX: swatX,
        targetY: prop.y,
        duration: 0.5,
        arcHeight: 36 * s,
        landFx: 'wobble',
      });
      beats.push({ do: 'face', facing: faceProp });
      beats.push({ do: 'play', clip: 'swat', yaw: 'profile', propFx: 'wobble', propFxAt: 0.2 });
      beats.push({ do: 'play', clip: 'swat', yaw: 'profile', propFx: 'wobble', propFxAt: 0.2 });
      beats.push({
        do: 'play',
        clip: 'sit_down',
        yaw: 'three_quarter',
        fx: { kind: 'sparkle', atProp: true, count: 1 },
      });
      beats.push({ do: 'play', clip: 'idle', sec: rngRange(2.8, 4.2), loop: true, yaw: 'three_quarter' });
      beats.push({ do: 'play', clip: 'stand_up', yaw: 'three_quarter' });
      break;
    }

    case 'camera': {
      // Daisy pocket camera: walks up and swats the camera -> camera flashes by itself ->
      // first time in session she does social_startle_jump, then happy_hop;
      // second playful swat in session goes straight to happy_hop (no second startle).
      const nearX = cx(prop.x + side * (prop.halfW + 36 * s));
      const faceProp: -1 | 1 = side === -1 ? 1 : -1;
      beats.push({ do: 'go_to', x: nearX, gait: 'trot', approach: true });
      beats.push({ do: 'face', facing: faceProp });
      beats.push({ do: 'play', clip: 'look_around', sec: 1.2, loop: true, yaw: 'three_quarter' });
      beats.push({ do: 'play', clip: 'swat', yaw: 'profile', propFx: 'flash', propFxAt: 0.2, triggerCameraAt: 0.2 });
      beats.push({ do: 'play', clip: 'social_startle_jump', yaw: 'profile' });
      beats.push({ do: 'play', clip: 'happy_hop', yaw: 'three_quarter' });
      beats.push({ do: 'play', clip: 'crouch_wiggle', sec: 0.9, loop: true, yaw: 'profile' });
      beats.push({ do: 'play', clip: 'swat', yaw: 'profile', propFx: 'flash', propFxAt: 0.2, triggerCameraAt: 0.2 });
      beats.push({ do: 'play', clip: 'happy_hop', yaw: 'three_quarter' });
      break;
    }
  }

  return { beats, side };
}

/** Derives a human-readable phase tag for inspection, sims, and compatibility checks. */
export function propBeatPhase(beat: PropBeat | undefined): PropPlaySession['phase'] {
  if (!beat) return 'play';
  if (beat.do === 'go_to') {
    if (beat.approach) return 'approach';
    if (beat.inProp) return 'through';
    return 'play';
  }
  if (beat.do === 'play') {
    if (beat.clip === 'social_sniff') return 'sniff';
    if (beat.clip === 'eat') return 'eat';
    if (beat.isPose) return 'pose';
  }
  return 'play';
}

/** Whether the current beat puts the pet inside/on-top of the prop (for z-order / front-half clipping). */
export function propBeatInProp(beat: PropBeat | undefined, elapsed: number): boolean {
  if (!beat) return false;
  if (beat.do === 'go_to') return !!beat.inProp;
  if (beat.do === 'play') return !!beat.inProp;
  if (beat.do === 'arc') {
    if (beat.inPropThrough) return true;
    const t = elapsed / Math.max(0.05, beat.duration);
    if (beat.inPropOnStart && t < 0.45) return true;
    if (beat.inPropOnLand && t > 0.55) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// Drop a pet onto an item (BRIEF-I5 section 7). The owner carries a pet and lets go: she lands on an item's
// `petSurface` (mushroom cap, tunnel top, arch crest), or next to an item, and plays. Beats start where she landed.
// ---------------------------------------------------------------------------------------------

/** Where a dropped pet came down: on the item's top, next to it, at a tunnel opening, or below a top that was taken. */
export type DropLanding = 'top' | 'beside' | 'opening' | 'wait';

/** Gravity of the brain's fall (px/s^2, not scaled), so a bounce takes as long as a real hop of that height. */
export const DROP_GRAVITY_PX = 2400;
/** A drop from higher than this many of her hit heights is "very high": she startles first, then plays. */
export const VERY_HIGH_DROP_HIT_H = 2.5;
/** Small items (no top) count as "dropped next to" within this many px (at scale 1) of their edge. */
export const DROP_BESIDE_PX = 40;

export interface DropPlayContext extends PropPlayScriptContext {
  landing: DropLanding;
  /** Anchor px she fell from the owner's release to where she landed. */
  dropHeight: number;
  veryHigh: boolean;
  /** Screen top of her work area: bounces stay inside the screen. */
  screenTop: number;
  /** Mushroom shared with another pet (multi-pet only): her own spot on the cap. */
  slotX?: number;
}

/**
 * Mushroom trampoline: heights (px) of the bounces after a drop of `dropHeight` onto a top at anchor y `topY`.
 * About 55 % then 30 % (then 15 %) of the drop, strictly decreasing; a third bounce only for drops of ~130 px+ (scale 1).
 * Capped at her 240 px canvas height (scaled) and so her whole canvas (224 px above the anchor) stays on screen.
 */
export function trampolineBounces(dropHeight: number, topY: number, screenTop: number, scale: number): number[] {
  const s = scale;
  const base = Math.max(dropHeight, 60 * s);
  const cap = Math.max(8 * s, Math.min(240 * s, topY - screenTop - 224 * s - 4));
  const h1 = Math.min(0.55 * base, cap);
  const h2 = Math.min(0.30 * base, h1 * 0.6);
  const out = [h1, h2];
  const h3 = Math.min(0.15 * base, h2 * 0.55);
  if (h3 >= 20 * s) out.push(h3);
  return out;
}

/** Mushroom squash strength for a contact after falling `h` px (1 = the I4 hop; up to 1.8 for very high drops). */
export function contactStrength(h: number, scale: number): number {
  return Math.round(clamp(0.6 + h / (160 * scale), 0.6, 1.8) * 100) / 100;
}

function landBeat(sec: number, extra: Partial<Extract<PropBeat, { do: 'play' }>> = {}): PropBeat {
  return { do: 'play', clip: 'land', sec, yaw: 'three_quarter', ...extra };
}

/** Every drop interaction ends happy on the floor: `happy_hop` (face happy) with a sparkle. */
function happyEnding(beats: PropBeat[]): PropBeat[] {
  const last = beats[beats.length - 1];
  if (last?.do === 'play' && last.clip === 'happy_hop' && last.y === undefined && !last.inProp) {
    beats[beats.length - 1] = { ...last, fx: { kind: 'sparkle', count: 2 } };
  } else {
    beats.push({ do: 'play', clip: 'happy_hop', yaw: 'three_quarter', fx: { kind: 'sparkle', count: 2 } });
  }
  return beats;
}

/** Builds the beats of a drop interaction. She is already standing where she landed (`petX`, `petY`). */
export function buildDropPlayBeats(ctx: DropPlayContext): { beats: PropBeat[]; side: -1 | 1 } {
  const { prop, petX, petY, dims, areas, rng } = ctx;
  const s = dims.scale;
  const { lo, hi } = workAreaBoundsFor(prop, areas, dims);
  const cx = (x: number) => clamp(x, lo, hi);
  const side: -1 | 1 = petX <= prop.x ? -1 : 1;
  const beats: PropBeat[] = [];
  const startle = (onTop: number | null) => {
    if (!ctx.veryHigh) return;
    beats.push({ do: 'play', clip: 'social_startle_jump', yaw: 'profile', ...(onTop !== null ? { inProp: true, y: onTop } : {}) });
  };

  if (ctx.landing === 'top' && isCartPropId(prop.id)) {
    // Dropped into the shopping cart basket: settle right inside to ride while the owner drives it left/right.
    const basketY = petY;
    const landOffset = prop.halfW + 36 * s;
    let exitSide: -1 | 1 = rng() < 0.5 ? -1 : 1;
    if (Math.abs(cx(prop.x + exitSide * landOffset) - prop.x) < prop.halfW * 0.6) exitSide = (exitSide === 1 ? -1 : 1);
    beats.push(landBeat(0.28, { inProp: true, y: basketY, propFx: 'wobble', propFxAt: 0 }));
    startle(basketY);
    beats.push({ do: 'play', clip: 'sit_down', yaw: 'profile', inProp: true, y: basketY });
    beats.push({ do: 'play', clip: 'idle', sec: 8.0 + 4.0 * rng(), loop: true, yaw: 'profile', inProp: true, y: basketY });
    beats.push({ do: 'play', clip: 'look_around', sec: 2.2, loop: true, yaw: 'three_quarter', inProp: true, y: basketY });
    beats.push({ do: 'play', clip: 'stand_up', yaw: 'profile', inProp: true, y: basketY });
    beats.push({ do: 'face', facing: exitSide });
    beats.push({
      do: 'arc',
      clip: 'jump_up',
      targetX: prop.x,
      targetY: basketY - 96 * s,
      duration: 0.24,
      arcHeight: 16 * s,
      inPropOnStart: true,
      startFx: 'wobble',
    });
    beats.push({
      do: 'arc',
      clip: 'hop_down',
      targetX: cx(prop.x + exitSide * landOffset),
      targetY: prop.y,
      duration: 0.42,
      arcHeight: 38 * s,
    });
    beats.push(landBeat(0.3, { yaw: 'profile' }));
    return { beats: happyEnding(beats), side };
  }

  if (ctx.landing === 'top' && prop.behaviour === 'perch') {
    // Trampoline: contact squash -> bounce (happy_hop pose going up) -> contact ... -> settle -> I4 mushroom play.
    const top = petY;
    const heights = trampolineBounces(ctx.dropHeight, top, ctx.screenTop, s);
    const perchX = ctx.slotX ?? perchSpot(prop, dims.hitW) ?? prop.x;
    let fallen = ctx.dropHeight;
    for (let i = 0; i <= heights.length; i++) {
      const last = i === heights.length;
      beats.push(landBeat(last ? 0.32 : 0.14, {
        inProp: true, y: top, propFx: 'squash', propFxAt: 0, propFxStrength: contactStrength(fallen, s),
        fx: i === 0 ? { kind: 'sparkle', count: 3 } : last ? { kind: 'sparkle', count: 2 } : undefined,
        onComplete: last ? 'joy' : undefined,
      }));
      if (last) break;
      const h = heights[i];
      beats.push({
        do: 'arc', clip: 'happy_hop', targetX: petX + (perchX - petX) * (i + 1) / heights.length, targetY: top,
        duration: Math.max(0.24, 2 * Math.sqrt((2 * h) / DROP_GRAVITY_PX)), arcHeight: h, inPropThrough: true,
      });
      fallen = h;
    }
    startle(top);
    if (ctx.slotX !== undefined) {
      // Sharing the cap: after bouncing beside her friend she hops off her own side (the I4 play
      // would jump back up to the middle, onto the other pet).
      const off: -1 | 1 = ctx.slotX >= prop.x ? 1 : -1;
      beats.push({ do: 'play', clip: 'happy_hop', yaw: 'three_quarter', inProp: true, y: top });
      beats.push({ do: 'face', facing: off });
      beats.push({ do: 'arc', clip: 'hop_down', targetX: cx(prop.x + off * (prop.halfW + 34 * s)), targetY: prop.y, duration: 0.55, arcHeight: 26 * s, inPropOnStart: true, startFx: 'squash' });
      beats.push(landBeat(0.32, { yaw: 'profile' }));
      return { beats: happyEnding(beats), side };
    }
    // Then the I4 mushroom play from the cap: everything after its first jump up (on-top clip, hop off, hop back on).
    const play = buildPropPlayBeats({ ...ctx, petX: perchX, allowMushroomNap: false, leadHappyHop: false }).beats;
    const firstJump = play.findIndex((b) => b.do === 'arc' && b.clip === 'jump_up');
    beats.push(...play.slice(firstJump + 1));
    return { beats: happyEnding(beats), side };
  }

  if (ctx.landing === 'top' && isBoxPropId(prop.id) && prop.boxClosed) {
    beats.push(landBeat(0.32, { y: petY }));
    beats.push({ do: 'play', clip: 'sit_down', yaw: 'three_quarter', y: petY });
    beats.push({ do: 'play', clip: 'idle', sec: 4.5, loop: true, yaw: 'three_quarter', y: petY });
    beats.push(...buildBoxExit(prop, areas, dims, side, true));
    beats.push(landBeat(0.32, { yaw: 'profile' }));
    return { beats, side };
  }

  if (ctx.landing === 'top' && isBoxPropId(prop.id)) {
    // Dropped from above straight into the cardboard box: lands inside (flaps bounce), peeks out, sits cozy, then leaps up & out over the rim.
    const insideY = petY;
    const exitSide = rng() < 0.5 ? -1 : 1;
    beats.push(landBeat(0.32, { inProp: true, y: insideY, propFx: 'squash', propFxAt: 0, propFxStrength: contactStrength(ctx.dropHeight, s) }));
    startle(insideY);
    beats.push({ do: 'play', clip: 'look_around', sec: 2.0 + 1.0 * rng(), loop: true, yaw: 'three_quarter', inProp: true, y: insideY });
    beats.push({ do: 'play', clip: 'happy_hop', yaw: 'three_quarter', inProp: true, y: insideY, propFx: 'wobble', propFxAt: 0.1 });
    beats.push({ do: 'play', clip: 'sit_down', yaw: 'three_quarter', inProp: true, y: insideY });
    beats.push({ do: 'play', clip: 'idle', sec: 4.5 + 3.0 * rng(), loop: true, yaw: 'three_quarter', inProp: true, y: insideY });
    beats.push({ do: 'play', clip: 'stand_up', yaw: 'three_quarter', inProp: true, y: insideY });
    beats.push(...buildBoxExit(prop, areas, dims, exitSide));
    beats.push(landBeat(0.32, { yaw: 'profile' }));
    return { beats: happyEnding(beats), side };
  }

  if (ctx.landing === 'top' && prop.behaviour === 'tunnel') {
    // Lands on top, walks along it, looks around, peeks down at an end, hops down (or pounces off and runs in).
    const top = petY;
    const half = prop.petTopHalfW ?? prop.surfaceHalfW ?? prop.halfW * 0.8;
    const endReach = Math.max(0, half - 12 * s);
    const topLo = prop.x - endReach;
    const topHi = prop.x + endReach;
    let dir: -1 | 1 = ctx.peerX !== undefined ? (ctx.peerX >= prop.x ? -1 : 1) : petX >= prop.x ? -1 : 1;
    let endX = prop.x + dir * endReach;
    if (prop.topItems?.length) {
      // Stay in the free span on her side of any stacked item rather than walking through it.
      const items = [...prop.topItems].sort((a, b) => a.x1 - b.x1);
      let freeLo = topLo;
      let freeHi = topHi;
      for (const it of items) {
        if (it.x2 <= petX + 1e-6) freeLo = Math.max(freeLo, it.x2);
        else if (it.x1 >= petX - 1e-6) freeHi = Math.min(freeHi, it.x1);
      }
      if (freeLo <= topLo + 1 && (freeHi < topHi - 1 || petX <= prop.x)) {
        dir = -1;
        endX = topLo;
      } else if (freeHi >= topHi - 1) {
        dir = 1;
        endX = topHi;
      } else {
        dir = Math.abs(petX - freeLo) >= Math.abs(freeHi - petX) ? -1 : 1;
        endX = dir === -1 ? freeLo : freeHi;
      }
    }
    beats.push(landBeat(0.32, { inProp: true, y: top, propFx: 'wobble', propFxAt: 0 }));
    startle(top);
    beats.push({ do: 'face', facing: dir });
    beats.push({ do: 'go_to', x: endX, gait: 'walk', inProp: true, y: top, propFx: 'wobble', propFxInterval: 0.6 });
    beats.push({ do: 'play', clip: 'look_around', sec: 1.4, loop: true, yaw: 'three_quarter', inProp: true, y: top });
    beats.push({ do: 'face', facing: dir });
    beats.push({ do: 'play', clip: 'peek_down', sec: 1.6, loop: true, yaw: 'three_quarter', inProp: true, y: top });
    if (rng() < 0.4) {
      // Pounce off the end, turn, and run into the tunnel through that (near) opening and out of the far one.
      const nearX = cx(prop.x + dir * (prop.halfW + 26 * s));
      const peekX = cx(prop.x - dir * Math.max(6 * s, prop.halfW - 10 * s));
      const outX = cx(prop.x - dir * (prop.halfW + 58 * s));
      beats.push({ do: 'arc', clip: 'pounce', targetX: nearX, targetY: prop.y, duration: 0.5, arcHeight: 30 * s, inPropOnStart: true });
      beats.push(landBeat(0.3, { yaw: 'profile' }));
      beats.push({ do: 'face', facing: (-dir) as -1 | 1 });
      beats.push({ do: 'play', clip: 'crouch_wiggle', sec: 0.6, loop: true, yaw: 'profile' });
      beats.push({ do: 'go_to', x: peekX, gait: 'run', inProp: true, y: prop.feetY, propFx: 'wobble', propFxInterval: 0.34 });
      beats.push({ do: 'play', clip: 'look_around', sec: 1.0, loop: true, yaw: 'profile', inProp: true, y: prop.feetY });
      beats.push({ do: 'arc', clip: 'pounce', targetX: outX, targetY: prop.y, duration: 0.5, arcHeight: 34 * s, inPropOnStart: true });
      beats.push(landBeat(0.32, { yaw: 'profile' }));
    } else {
      beats.push({ do: 'arc', clip: 'hop_down', targetX: cx(prop.x + dir * (prop.halfW + 30 * s)), targetY: prop.y, duration: 0.55, arcHeight: 24 * s, inPropOnStart: true });
      beats.push(landBeat(0.32, { yaw: 'profile' }));
    }
    return { beats: happyEnding(beats), side };
  }

  if (ctx.landing === 'top') {
    // Arch crest: lands balancing (crouch_wiggle -> look_around), then hop_down and a little pounce to the floor.
    const top = petY;
    const dir: -1 | 1 = rng() < 0.5 ? -1 : 1;
    beats.push(landBeat(0.32, { inProp: true, y: top }));
    startle(top);
    beats.push({ do: 'play', clip: 'crouch_wiggle', sec: 1.2, loop: true, yaw: 'profile', inProp: true, y: top });
    beats.push({ do: 'play', clip: 'look_around', sec: 1.5, loop: true, yaw: 'three_quarter', inProp: true, y: top });
    beats.push({ do: 'face', facing: dir });
    beats.push({ do: 'arc', clip: 'hop_down', targetX: cx(prop.x + dir * prop.halfW * 0.45), targetY: prop.y, duration: 0.6, arcHeight: 20 * s, inPropOnStart: true });
    beats.push(landBeat(0.25, { yaw: 'profile' }));
    beats.push({ do: 'arc', clip: 'pounce', targetX: cx(prop.x + dir * (prop.halfW + 34 * s)), targetY: prop.y, duration: 0.45, arcHeight: 26 * s });
    beats.push(landBeat(0.3, { yaw: 'profile' }));
    return { beats: happyEnding(beats), side };
  }

  if (ctx.landing === 'wait') {
    // The top is taken by another pet: she waits on the floor below, looking up, then is happy anyway.
    beats.push(landBeat(0.32));
    startle(null);
    beats.push({ do: 'face', facing: prop.x >= petX ? 1 : -1 });
    beats.push({ do: 'play', clip: 'look_around', sec: 1.6, loop: true, yaw: 'three_quarter' });
    beats.push({ do: 'play', clip: 'sit_down', yaw: 'three_quarter' });
    beats.push({ do: 'play', clip: 'idle', sec: 3, loop: true, yaw: 'three_quarter' });
    beats.push({ do: 'play', clip: 'stand_up', yaw: 'three_quarter' });
    return { beats: happyEnding(beats), side };
  }

  if (ctx.landing === 'opening' && prop.behaviour === 'tunnel') {
    // Dropped at a tunnel opening: she goes in and runs through.
    const dir: -1 | 1 = petX <= prop.x ? 1 : -1;
    const peekInset = (ctx.slot ?? 0) * 0.45 * dims.hitW;
    beats.push(landBeat(0.3, { yaw: 'profile' }));
    startle(null);
    beats.push({ do: 'face', facing: dir });
    beats.push({ do: 'play', clip: 'crouch_wiggle', sec: 0.6, loop: true, yaw: 'profile' });
    beats.push({ do: 'go_to', x: cx(prop.x + dir * Math.max(6 * s, prop.halfW - 10 * s - peekInset)), gait: 'run', inProp: true, y: prop.feetY, propFx: 'wobble', propFxInterval: 0.34 });
    beats.push({ do: 'play', clip: 'look_around', sec: 1.0, loop: true, yaw: 'profile', inProp: true, y: prop.feetY });
    beats.push({ do: 'arc', clip: 'pounce', targetX: cx(prop.x + dir * (prop.halfW + 58 * s)), targetY: prop.y, duration: 0.5, arcHeight: 34 * s, inPropOnStart: true });
    beats.push(landBeat(0.32, { yaw: 'profile' }));
    return { beats: happyEnding(beats), side };
  }

  // Dropped next to (or in front of) the item: the same play session as clicking it, at once.
  beats.push(landBeat(0.3));
  startle(null);
  beats.push(...buildPropPlayBeats({ ...ctx, allowMushroomNap: false, leadHappyHop: false }).beats);
  return { beats: happyEnding(beats), side };
}
