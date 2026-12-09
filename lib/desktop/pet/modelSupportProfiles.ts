// Top-support profiles sampled vertically from the actual GLBs (metres in model coordinates).
// A balance point is an intentional companion pose, not a ledge for solid items.
export interface ModelSupport { topY: number; halfWidth: number; halfDepth?: number; centerX?: number; centerZ?: number; balance?: boolean }
export const modelToySupports: Readonly<Record<string, ModelSupport>> = {
  'vivi-pet-mushroom-hop-perch': { topY: .844, halfWidth: .243, halfDepth: .244, centerX: .046 },
  'vivi-pet-quilt-play-tunnel': { topY: 1.471, halfWidth: .183, halfDepth: .152, centerX: .081 },
  'workshop-cat_tree': { topY: 1.275, halfWidth: .164, halfDepth: .141, centerX: .202 },
  'workshop-giant_keycap': { topY: .923, halfWidth: .214, halfDepth: .249, centerX: .041, centerZ: -.057 },
  'workshop-mini_shopping_cart': { topY: .618, halfWidth: .165, halfDepth: .243, centerX: -.158, centerZ: .186 },
  'workshop-retro_boombox': { topY: 1.167, halfWidth: .159, halfDepth: .103, centerZ: -.018 },
};
export const noFurnitureSupport = new Set(['workshop-retro_boombox']);
export const modelBalanceSupports: Readonly<Record<string, ModelSupport>> = {
  'workshop-xmas_tree': { topY: 1.26, centerX: .008, centerZ: .012, halfWidth: .033, halfDepth: .033, balance: true },
  'workshop-xmas_tree_2': { topY: 1.26, centerX: .008, centerZ: .001, halfWidth: .033, halfDepth: .033, balance: true },
  'workshop-xmas_tree_felt': { topY: 1.33, centerX: .002, centerZ: .004, halfWidth: .032, halfDepth: .032, balance: true },
  'workshop-xmas_tree_snow': { topY: 1.33, centerX: .002, centerZ: .004, halfWidth: .032, halfDepth: .032, balance: true },
  'workshop-xmas_tree_pine': { topY: 1.336, centerX: .002, centerZ: .004, halfWidth: .032, halfDepth: .032, balance: true },
  // Device has decorative controls rather than a load-bearing flat. Use the closed shell behind its unfolding panel.
  'workshop-usage_bloom_dev': { topY: .89, centerZ: -.11, halfWidth: .10, halfDepth: .08, balance: true },
};

export function supportHalfSpan(support: ModelSupport, theta: number): number {
  if (support.halfDepth === undefined) return support.halfWidth;
  const c = Math.abs(Math.cos(theta)), s = Math.abs(Math.sin(theta));
  return Math.min(c < 1e-8 ? Infinity : support.halfWidth / c, s < 1e-8 ? Infinity : support.halfDepth / s);
}
