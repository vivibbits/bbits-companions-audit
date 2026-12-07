import * as THREE from 'three';

export interface MaterialAdapterOptions {
  /** Minimum opacity clamped for BLEND materials to avoid invisible/alpha-hole artifacts on transparent desktop overlays. */
  minBlendOpacity?: number;
  /** Emissive intensity boost for GLOW_* or emissive LED parts. */
  emissiveBoost?: number;
}

export interface AdaptedMaterialStats {
  adaptedCount: number;
  transparentCount: number;
  emissiveCount: number;
}

/**
 * Ensures imported Workshop PBR materials render cleanly on LifeQuest's transparent
 * desktop overlay (no environment map, premultiplied alpha WebGL canvas).
 * Preserves transparent acrylic (opacity < 1) and emissive RGB/LED materials while
 * preventing alpha-hole artifacts from depthWrite on translucent surfaces.
 */
export function adaptWorkshopMaterials(
  root: THREE.Object3D,
  options: MaterialAdapterOptions = {},
): AdaptedMaterialStats {
  const minBlendOpacity = options.minBlendOpacity ?? 0.22;
  const emissiveBoost = options.emissiveBoost ?? 1.25;
  const seen = new Set<THREE.Material>();
  let adaptedCount = 0;
  let transparentCount = 0;
  let emissiveCount = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      adaptedCount++;

      const std = mat as THREE.MeshStandardMaterial;
      const isTransparent = mat.transparent || (typeof mat.opacity === 'number' && mat.opacity < 0.999);

      if (isTransparent) {
        transparentCount++;
        if (typeof mat.opacity === 'number' && mat.opacity < minBlendOpacity) {
          mat.opacity = minBlendOpacity;
        }
        // Prevent transparent acrylic/glass from punching alpha-holes in the desktop overlay.
        mat.depthWrite = false;
        mat.needsUpdate = true;
      }

      if (std.isMeshStandardMaterial) {
        // Without an HDRI envMap on the desktop overlay, high metalness looks dark/black.
        // Cap metalness slightly and raise envMapIntensity fallback behavior via roughness tuning.
        if (std.metalness > 0.75) {
          std.metalness = 0.75;
        }
        if (std.emissive && (std.emissive.r > 0 || std.emissive.g > 0 || std.emissive.b > 0)) {
          emissiveCount++;
          std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 1, 1) * emissiveBoost;
        }
        std.needsUpdate = true;
      }
    }
  });

  return { adaptedCount, transparentCount, emissiveCount };
}
