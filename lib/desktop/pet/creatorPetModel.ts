import { Box3, Group, Vector3, type AnimationClip, type Object3D } from 'three';
import type { CreatorPetVisual } from './petKinds';

export function fitCreatorPetModel(model: Object3D, fit?: CreatorPetVisual['desktopFit']): Group {
  const holder = new Group();
  holder.add(model);
  // Imported skins can use scaled armatures; their uninitialized cached bounds may
  // be orders of magnitude larger than the visible pose. Measure the actual
  // posed vertices on load, never per animation frame.
  if (fit) model.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(model, Boolean(fit));
  if (bounds.isEmpty()) return holder;
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const scale = 1.12 * (fit?.scale ?? 1) / Math.max(size.x, size.y, size.z, 0.001);
  holder.scale.setScalar(scale);
  holder.position.set(-center.x * scale, -bounds.min.y * scale + (fit?.groundOffset ?? 0), -center.z * scale);
  return holder;
}

/** Translate the creator's four portable actions into the shared desktop pose names. */
export function creatorAnimationAliases(
  actions: CreatorPetVisual['actions'], clips: readonly Pick<AnimationClip, 'name'>[],
): [string, string][] {
  const names = new Set(clips.map(clip => clip.name));
  const aliases: [string, string][] = [];
  const idle = actions.idle ?? (names.has('idle') ? 'idle' : clips[0]?.name);
  if (idle && names.has(idle)) aliases.push(['idle', idle]);
  if (actions.walk && names.has(actions.walk)) aliases.push(['walk', actions.walk]);
  if (actions.focus && names.has(actions.focus) && !names.has('sleep')) aliases.push(['sleep', actions.focus]);
  if (actions.celebrate && names.has(actions.celebrate)) aliases.push(['happy_hop', actions.celebrate]);
  return aliases;
}
