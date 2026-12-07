import type { PetClipName, PetFxEvent } from '../petBrain';
import type { PetKind } from '../petKinds';
import type { PetSoundId } from '../petSound';
import type { SmartObjectInstance } from './smartObjectInstance';
import type {
  UniversalPetVerb,
  WorkshopInteractionSlot,
  WorkshopVfxType,
} from './types';

export interface ResolvedPetVerb {
  verb: string;
  clip: PetClipName;
  fallbackUsed: boolean;
  proceduralSquashY?: number;
  proceduralSquashSec?: number;
  vfxHint?: PetFxEvent['kind'];
}

export const UNIVERSAL_VERB_TO_CLIP: Readonly<Record<UniversalPetVerb, PetClipName>> = Object.freeze({
  pet_sit: 'sit_down',
  pet_sleep: 'sleep',
  pet_hide_peek: 'peek_down',
  pet_bat: 'swat',
  pet_pounce: 'pounce',
  pet_press: 'happy_hop',
  pet_dance: 'crouch_wiggle',
  pet_bonked: 'social_startle_jump',
  pet_carry: 'trot',
  pet_push: 'walk',
  pet_eat_sniff: 'eat',
  pet_admire: 'look_around',
});

export function mapUniversalVerbToPetClip(verb: string): ResolvedPetVerb {
  const mapped = (UNIVERSAL_VERB_TO_CLIP as Record<string, PetClipName | undefined>)[verb];
  if (mapped) {
    return {
      verb,
      clip: mapped,
      fallbackUsed: false,
      ...(verb === 'pet_bonked' ? { proceduralSquashY: 0.55, proceduralSquashSec: 0.4 } : {}),
      ...(verb === 'pet_admire' ? { vfxHint: 'heart' } : {}),
      ...(verb === 'pet_sleep' ? { vfxHint: 'purr' } : {}),
    };
  }
  // Graceful fallback to 'idle' for unknown verbs
  return { verb, clip: 'idle', fallbackUsed: true };
}

const BUILTIN_SFX_MAP: Readonly<Record<string, PetSoundId>> = Object.freeze({
  'builtin:boing': 'boing',
  'builtin:tap': 'tap',
  'builtin:click': 'tap',
  'builtin:click_thock': 'tap',
  'builtin:swish': 'swish',
  'builtin:whoosh': 'whoosh',
  'builtin:crunch': 'crunch',
  'builtin:pad': 'pad',
  'builtin:soft_thud': 'pad',
  'builtin:thud': 'pad',
  'builtin:chirp': 'chirp',
  'builtin:bell_jingle': 'chirp',
  'builtin:music_note': 'chirp',
  'builtin:pip': 'pip',
  'builtin:squeak': 'squeak',
  'builtin:rubber_squawk': 'squeak',
  'builtin:zz': 'zz',
  'builtin:lift': 'lift',
  'builtin:drop': 'drop',
  'builtin:tok': 'tok',
  'builtin:shutter': 'shutter',
});

export function resolveWorkshopSfx(sfxRef: string | null | undefined): PetSoundId | null {
  if (!sfxRef) return null;
  if (sfxRef in BUILTIN_SFX_MAP) return BUILTIN_SFX_MAP[sfxRef];
  if (sfxRef.startsWith('builtin:')) return 'tap';
  return null;
}

export function resolveWorkshopVfx(vfx: WorkshopVfxType | null | undefined): PetFxEvent['kind'] | null {
  switch (vfx) {
    case 'sparkles':
    case 'music_notes':
      return 'sparkle';
    case 'hearts':
      return 'heart';
    case 'bonk_stars':
      return 'flash';
    case 'zzz':
      return 'purr';
    case 'splash':
      return 'puff';
    default:
      return null;
  }
}

export interface SmartObjectCandidate {
  instance: SmartObjectInstance;
  slot: WorkshopInteractionSlot;
  resolvedVerb: ResolvedPetVerb;
  score: number;
  distancePx: number;
}

export interface PetSmartBrainContext {
  petId: string;
  kind: PetKind;
  petX: number;
  petY: number;
  /** 0..1 energy level (lower energy boosts sleep/sit). */
  energy?: number;
  /** 0..1 happiness level (lower happiness boosts play/bat/dance). */
  happiness?: number;
  awarenessRadiusPx?: number;
}

function characterKeysForKind(kind: PetKind): string[] {
  if (kind === 'little-vivi') return ['little-vivi', 'cat'];
  return [kind];
}

export class PetSmartObjectBrain {
  private readonly cooldowns = new Map<string, number>();

  private cooldownKey(petId: string, instanceId: string, slotId: string): string {
    return `${petId}::${instanceId}::${slotId}`;
  }

  public isOnCooldown(petId: string, instanceId: string, slotId: string, nowSec: number): boolean {
    const until = this.cooldowns.get(this.cooldownKey(petId, instanceId, slotId)) ?? 0;
    return nowSec < until;
  }

  public markCooldown(
    petId: string,
    instanceId: string,
    slotId: string,
    nowSec: number,
    cooldownSeconds = 4,
  ): void {
    this.cooldowns.set(this.cooldownKey(petId, instanceId, slotId), nowSec + cooldownSeconds);
  }

  /**
   * Computes utility score: S = w_priority * m_need * m_character * d_distance
   * across all unreserved slots on spawned SmartObjectInstances.
   */
  public selectBestInteraction(
    ctx: PetSmartBrainContext,
    instances: ReadonlyArray<{ instance: SmartObjectInstance; x: number; y: number }>,
    nowSec: number,
  ): SmartObjectCandidate | null {
    const awareness = ctx.awarenessRadiusPx ?? 900;
    const energy = ctx.energy ?? 0.7;
    const happiness = ctx.happiness ?? 0.7;
    const charKeys = characterKeysForKind(ctx.kind);

    let best: SmartObjectCandidate | null = null;

    for (const entry of instances) {
      const { instance, x, y } = entry;
      const dx = x - ctx.petX;
      const dy = y - ctx.petY;
      const dist = Math.hypot(dx, dy);
      if (dist > awareness) continue;

      const dDistance = Math.max(0.25, 1 - dist / awareness);
      const overrides = instance.manifest.characterOverrides;
      let charOverride = undefined;
      if (overrides) {
        for (const k of charKeys) {
          if (overrides[k]) {
            charOverride = overrides[k];
            break;
          }
        }
      }

      for (const slot of instance.manifest.interactions) {
        if (!instance.isSlotFree(slot.socket)) continue;
        if (this.isOnCooldown(ctx.petId, instance.instanceId, slot.id, nowSec)) continue;

        const wPriority = slot.priorityWeight || 1;
        let mNeed = 1.0;
        if (slot.moodDelta?.energy && slot.moodDelta.energy > 0 && energy < 0.45) {
          mNeed *= 1.6;
        }
        if (slot.moodDelta?.happiness && slot.moodDelta.happiness > 0 && happiness < 0.5) {
          mNeed *= 1.4;
        }

        let mCharacter = 1.0;
        let verbStr = slot.petVerb;
        if (charOverride) {
          if (charOverride.preferredInteraction === slot.id) {
            mCharacter *= charOverride.priorityMultiplier ?? 2.0;
            if (charOverride.overridePetVerb) {
              verbStr = charOverride.overridePetVerb;
            }
          }
        }

        const score = wPriority * mNeed * mCharacter * dDistance;
        if (!best || score > best.score) {
          best = {
            instance,
            slot,
            resolvedVerb: mapUniversalVerbToPetClip(verbStr),
            score,
            distancePx: dist,
          };
        }
      }
    }

    return best;
  }

  public tryReserve(
    petId: string,
    candidate: SmartObjectCandidate,
    nowSec: number,
  ): boolean {
    const ok = candidate.instance.reserveSlot(candidate.slot.socket, petId);
    if (ok) {
      this.markCooldown(
        petId,
        candidate.instance.instanceId,
        candidate.slot.id,
        nowSec,
        candidate.slot.cooldownSeconds ?? 4,
      );
    }
    return ok;
  }
}
