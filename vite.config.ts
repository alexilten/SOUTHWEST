import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
/** The DWG writer looks up every entity with a linear search, which stalls on a large model. Give it a map instead. */
const fastDwg: Plugin = {
  name: 'fast-dwg', transform(code, id) {
    if (!id.includes('DwgObjectWriter')) return; const a = 'if (!ownedObjectHandles.includes(handle)) {', b = 'const entity = entities.find((item) => item.handle === handle);', c = 'const flags = record.combinedFlags;', d = 'for (const handle of ownedEntityHandles) {';
    if (![a, b, c, d].every((x) => code.includes(x))) throw new Error('acad-ts changed: check the fast-dwg patch');
    return { code: code.replace(d, `const ownedSet = new Set(ownedObjectHandles);\n${d}`).replace(a, 'if (!ownedSet.has(handle)) {').replace(c, `const byHandle = new Map(entities.map((e) => [e.handle, e]));\n${c}`).replace(b, 'const entity = byHandle.get(handle);'), map: null };
  }
};
// keepNames: the DXF writer looks its classes up by name
export default defineConfig({ base: './', plugins: [react(), fastDwg], esbuild: { keepNames: true }, build: { target: 'es2022', chunkSizeWarningLimit: 1600 } });
