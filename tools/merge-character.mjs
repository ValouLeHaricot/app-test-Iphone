// Fusionne un personnage rigué Meshy et ses animations en un seul GLB léger,
// et extrait ses textures (base, normal, metal/rough) en fichiers à part.
// usage: node merge.mjs <dossier out_x> <nom> <sortie_dir>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, quantize, weld } from '@gltf-transform/functions';
import fs from 'node:fs';
import path from 'node:path';

const [dir, name, outDir] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const base = await io.read(path.join(dir, 'rigged.glb'));
const root = base.getRoot();
const buffer = root.listBuffers()[0];
const byName = new Map(root.listNodes().map((n) => [n.getName(), n]));

// Retirer les animations éventuelles du fichier rigué.
for (const a of root.listAnimations()) a.dispose();

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.glb') && f !== 'rigged.glb');
for (const f of files) {
  const role = path.basename(f, '.glb');
  const doc = await io.read(path.join(dir, f));
  const anims = doc.getRoot().listAnimations();
  if (!anims.length) continue;
  // Garder l’animation la plus longue du fichier.
  const src = anims.sort((a, b) => b.listChannels().length - a.listChannels().length)[0];
  const anim = base.createAnimation(role);
  const copyAcc = (acc) => base.createAccessor().setType(acc.getType()).setArray(acc.getArray().slice()).setBuffer(buffer);
  for (const ch of src.listChannels()) {
    const tn = ch.getTargetNode();
    const target = tn && byName.get(tn.getName());
    if (!target) continue;
    const tp = ch.getTargetPath();
    if (tp === 'scale' || (tp === 'translation' && tn.getName() !== 'Hips')) continue;
    const s = ch.getSampler();
    const sampler = base.createAnimationSampler().setInput(copyAcc(s.getInput())).setOutput(copyAcc(s.getOutput())).setInterpolation(s.getInterpolation());
    anim.addSampler(sampler).addChannel(base.createAnimationChannel().setTargetNode(target).setTargetPath(ch.getTargetPath()).setSampler(sampler));
  }
  console.log(name, role, anim.listChannels().length, 'canaux');
}

// Textures : extraites puis retirées du GLB.
const mat = root.listMaterials()[0];
const save = (tex, suffix) => {
  if (!tex) return console.log('pas de texture', suffix);
  fs.writeFileSync(path.join(outDir, `${name}_${suffix}.${tex.getMimeType() === 'image/png' ? 'png' : 'jpg'}`), tex.getImage());
};
save(mat.getBaseColorTexture(), 'base');
save(mat.getNormalTexture(), 'normal');
save(mat.getMetallicRoughnessTexture(), 'mr');
for (const t of root.listTextures()) t.dispose();

await base.transform(weld(), dedup(), prune({ keepAttributes: true }), quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 12 }));
await io.write(path.join(outDir, `${name}.glb`), base);
console.log('écrit', path.join(outDir, `${name}.glb`), fs.statSync(path.join(outDir, `${name}.glb`)).size);
