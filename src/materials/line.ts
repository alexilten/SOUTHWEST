/** Light architectural lines. They sit just in front of the surfaces they outline and thin out with distance. */
import * as THREE from 'three';
/** height of the picture in css pixels */
export const LINE = { uH: { value: 800 } };
/** `lo` and `hi`: pixels per meter where the lines start to show and where they reach full strength */
export function lineMaterial(lo: number, hi: number) {
  const m = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uH = LINE.uH;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uH; varying float vFade;').replace('#include <project_vertex>', `#include <project_vertex>
      { bool persp = projectionMatrix[2][3] < -.5; float px = projectionMatrix[1][1] * uH * .5 / (persp ? max(-mvPosition.z, .01) : 1.); vFade = smoothstep(${lo.toFixed(2)}, ${hi.toFixed(2)}, px);
        vec4 q = mvPosition; if (persp) q.xyz *= .9991; else q.z += .06; vec4 g = projectionMatrix * q; gl_Position.z = g.z / g.w * gl_Position.w; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vFade;');
  };
  m.customProgramCacheKey = () => `line ${lo} ${hi}`;
  return m;
}
