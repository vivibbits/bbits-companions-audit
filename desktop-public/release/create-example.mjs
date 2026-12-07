import { mkdir, writeFile } from 'node:fs/promises';
import JSZip from 'jszip';

// A deliberately small, original example that imports without Blender or textures.
const vertices = [-0.6, 0, 0, 0.6, 0, 0, 0, 0.7, 0, 0, 0.2, 0.45];
const translation = [0, 0, 0, 0, 0.16, 0, 0, 0, 0];
const values = Buffer.alloc(96);
const geometry = new Float32Array(values.buffer, values.byteOffset, 12);
geometry.set(vertices);
new Uint16Array(values.buffer, values.byteOffset + 48, 12).set([0, 1, 2, 1, 0, 3, 2, 1, 3, 0, 2, 3]);
new Float32Array(values.buffer, values.byteOffset + 72, 3).set([0, 0.4, 0.8]);
const animation = Buffer.alloc(36);
new Float32Array(animation.buffer, animation.byteOffset, 9).set(translation);
const binary = Buffer.concat([values.subarray(0, 84), animation]);
const gltf = {
  asset: { version: '2.0', generator: 'LifeQuest Companion example' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ name: 'Pip', mesh: 0 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
  materials: [{ doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [1, 0.6, 0.25, 1], metallicFactor: 0, roughnessFactor: 0.85 } }],
  animations: [{ name: 'hop', samplers: [{ input: 2, output: 3 }], channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }] }],
  buffers: [{ byteLength: binary.length }],
  bufferViews: [[0, 48], [48, 24], [72, 12], [84, 36]].map(([byteOffset, byteLength]) => ({ buffer: 0, byteOffset, byteLength })),
  accessors: [
    { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [-0.6, 0, 0], max: [0.6, 0.7, 0.45] },
    { bufferView: 1, componentType: 5123, count: 12, type: 'SCALAR' },
    { bufferView: 2, componentType: 5126, count: 3, type: 'SCALAR', min: [0], max: [0.8] },
    { bufferView: 3, componentType: 5126, count: 3, type: 'VEC3' },
  ],
};

const json = Buffer.from(JSON.stringify(gltf));
const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
const header = Buffer.alloc(20);
header.write('glTF');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(header.length + padded.length + 8 + binary.length, 8);
header.writeUInt32LE(padded.length, 12);
header.write('JSON', 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(binary.length);
binHeader.write('BIN\0', 4);
const model = Buffer.concat([header, padded, binHeader, binary]);

const zip = new JSZip();
const date = new Date('2026-01-01T00:00:00Z');
zip.file('model.glb', model, { date });
zip.file('pet.json', JSON.stringify({ schemaVersion: '1.0', id: 'example.pip', name: 'Pip', clips: { idle: 'hop', walk: 'hop', celebrate: 'hop' } }, null, 2), { date });
const output = process.argv[2] || 'examples';
await mkdir(output, { recursive: true });
await writeFile(`${output}/pip.petpack`, await zip.generateAsync({ type: 'nodebuffer' }));
await writeFile(`${output}/amber-prop.glb`, model);
