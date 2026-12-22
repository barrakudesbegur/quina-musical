// Bundle a portable offline viewer from the exported, aligned STL parts.
import { readFileSync as read, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { Ray, Vector3, DoubleSide } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const [parts, output] = process.argv.slice(2);
if (!parts || !output) throw new Error('npm run build -- /path/to/Parts /path/to/view.html');

// Preserve engraving edges. Positions are in units of 1/700 mm,
// centred on the trophy and turned Y up. Three.js uses a right-handed frame.
function geometry(part) {
  const bytes = read(join(parts, part + '.stl'));
  const stl = new STLLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  stl.translate(0, 0, -41.865).rotateX(-Math.PI / 2);
  return mergeVertices(toCreasedNormals(stl, Math.PI / 4));
}

// Bake short-range ambient occlusion into one byte per vertex. This keeps
// the engraved details legible without running a postprocess on the phone.
const common = ['Base', 'Nino-1', 'Nino-2', 'Nino-3', 'Bola'].map(geometry);
const tree = new MeshBVH(mergeGeometries(common));
const samples = Array.from({ length: 42 }, (_, i) =>
  new Vector3().setFromSphericalCoords(1, Math.acos(1 - (2 * (i + 0.5)) / 42), i * 2.39996323),
);
function shade(mesh) {
  const ray = new Ray(),
    normal = new Vector3();
  const { position, normal: normals } = mesh.attributes;
  const light = new Uint8Array(position.count);
  for (let i = 0; i < light.length; i++) {
    normal.fromBufferAttribute(normals, i);
    ray.origin.fromBufferAttribute(position, i).addScaledVector(normal, 0.025);
    let sum = 0,
      blocked = 0;
    for (const dir of samples) {
      const cosine = normal.dot(dir);
      if (cosine <= 0) continue;
      sum += cosine;
      ray.direction.copy(dir);
      const hit = tree.raycastFirst(ray, DoubleSide, 0.025, 11);
      if (hit) blocked += cosine * (1 - hit.distance / 11);
    }
    light[i] = Math.round(255 * Math.max(0.1, 1 - blocked / sum));
  }
  return light;
}

function pack(mesh) {
  const positions = Int16Array.from(mesh.attributes.position.array, (n) => Math.round(n * 700));
  const normals = Int8Array.from(mesh.attributes.normal.array, (n) => Math.round(n * 127));
  const indices = mesh.index.array;
  const bytesOut = Buffer.concat(
    [indices, positions, normals, shade(mesh)].map((a) => Buffer.from(a.buffer)),
  );
  return {
    vertices: positions.length / 3,
    count: indices.length,
    bits: indices.BYTES_PER_ELEMENT,
    data: gzipSync(bytesOut).toString('base64'),
  };
}

const labels = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Desgraciat', 'Especial'];
const assets = {
  body: common.map(pack),
  rounds: labels.map((label) => ({ label, ...pack(geometry('Marca-' + label)) })),
};
const script = await build({
  entryPoints: ['viewer.js'],
  write: false,
  bundle: true,
  minify: true,
  legalComments: 'inline',
  target: 'es2022',
});
const font = '../../../node_modules/@fontsource/nunito/';
const html = read('index.html', 'utf8')
  .replace('__ICON__', read('../../../apps/player/public/icons/player-192.png').toString('base64'))
  .replace('__FONT__', read(font + 'files/nunito-latin-900-normal.woff2').toString('base64'))
  .replace('__CSS__', () => read('viewer.css', 'utf8'))
  .replace('__ASSETS__', () => JSON.stringify(assets))
  .replace('__SCRIPT__', () => script.outputFiles[0].text.replaceAll('</script', '<\\/script'));
const licenses = [font + 'LICENSE', 'node_modules/three/LICENSE']
  .map((path) => read(path, 'utf8'))
  .join('\n');
writeFileSync(output, html + '\n<!--\n' + licenses + '\n-->\n');
