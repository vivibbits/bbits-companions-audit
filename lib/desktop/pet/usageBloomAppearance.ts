export const BLOOM_SKINS = { sage: 'Sage and stone', slate: 'Blue slate', clay: 'Clay and oat' } as const;
export const BLOOM_DECOR = { none: "None", leaf: "Leaf", star: "Gold star", moon: "Moon", blossom: "Blossom", crystal: "Crystal" } as const;
export const BLOOM_DECOR_COLORS = { none: "#766e60", leaf: "#a6cf73", star: "#ffd466", moon: "#c7aff8", blossom: "#ff94ad", crystal: "#81def4" } as const;
export const BLOOM_SWATCHES = { sage: ["#505247", "#c6b7a2"], slate: ["#495e75", "#c9d7dc"], clay: ["#926a5b", "#e4c6a6"] } as const;
export type BloomStyle = { skin: keyof typeof BLOOM_SKINS; decor: keyof typeof BLOOM_DECOR };
const key = 'lifequest.dev.usage-bloom.style.v1';
const initial: BloomStyle = {skin:'sage',decor:'none'};
function read(): Record<string,BloomStyle> {
  try {return JSON.parse(window.localStorage.getItem(key) ?? '{}') ?? {};} catch{return {};}
}
export const usageBloomStyle = (id:string):BloomStyle => {
  const v=read()[id];
  return {skin:v && Object.hasOwn(BLOOM_SKINS,v.skin)?v.skin:initial.skin,decor:v && Object.hasOwn(BLOOM_DECOR,v.decor)?v.decor:initial.decor};
};
export function setUsageBloomStyle(id:string, style:BloomStyle) {
  if(!/^workshop-usage_bloom_dev(?:#\d+)?$/.test(id))return;
  try{localStorage.setItem(key,JSON.stringify({...read(),[id]:style}));}catch{/* local preview only */}
  window.dispatchEvent(new CustomEvent('lq-usage-bloom-style',{detail:{id,style}}));
}
export function subscribeUsageBloomStyle(id:string, apply:(style:BloomStyle)=>void) {
  const listener=(e:Event)=>{const d=(e as CustomEvent<{id:string;style:BloomStyle}>).detail;if(d?.id===id)apply(d.style);};
  const storage=(e:StorageEvent)=>{if(e.key===key)apply(usageBloomStyle(id));};
  window.addEventListener('lq-usage-bloom-style',listener);window.addEventListener('storage',storage);
  return ()=>{window.removeEventListener('lq-usage-bloom-style',listener);window.removeEventListener('storage',storage);};
}
