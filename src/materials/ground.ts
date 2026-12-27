import * as THREE from 'three';
import { GROUND, GROUND_GLSL } from '../terrain/terrain';

const inject = (m: THREE.Material, frag: (s: string) => string) => {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, GROUND);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <project_vertex>', '#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = frag(sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;\n${GROUND_GLSL}`));
  };
};
/** Ground surface: draped roads and paths, optional contours and height tint, holes at the voids. */
export function groundMaterial(planes: THREE.Plane[]) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, clippingPlanes: planes, clipShadows: true, side: THREE.DoubleSide });
  inject(m, (s) => s.replace('#include <color_fragment>', `#include <color_fragment>
    if(inVoid(vWP)) discard;
    vec3 mk=texture2D(uMask,vec2((vWP.x-uHO.x)/(uHO.z-1.),1.-(vWP.z-uHO.y)/(uHO.w-1.))).rgb;
    diffuseColor.rgb=mix(diffuseColor.rgb,uRail,mk.b*.9); diffuseColor.rgb=mix(diffuseColor.rgb,uRoad,mk.r); diffuseColor.rgb=mix(diffuseColor.rgb,uPath,mk.g*.8);
    if(uHypso>0.){ float t=clamp((vWP.y+55.)/110.,0.,1.); vec3 h=mix(vec3(.62,.66,.60),mix(vec3(.80,.74,.62),vec3(.95,.92,.87),smoothstep(.45,1.,t)),smoothstep(0.,.5,t)); diffuseColor.rgb=mix(diffuseColor.rgb,h,uHypso*.8); }
    if(uContour>0.){ float e=vWP.y+175.; float w=max(fwidth(e),1e-4); float f1=abs(fract(e-.5)-.5)/w; float f5=abs(fract(e/5.-.5)-.5)*5./w;
      float fade=smoothstep(.45,.12,w); float l=max((1.-smoothstep(.4,1.1,f1))*.32*fade,(1.-smoothstep(.7,1.5,f5))*.6*smoothstep(2.2,.6,w)); diffuseColor.rgb*=1.-l*uContour; }
    diffuseColor.a*=uAlpha;`));
  return m;
}
export function skirtMaterial(planes: THREE.Plane[]) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, clippingPlanes: planes, clipShadows: true, side: THREE.DoubleSide });
  inject(m, (s) => s.replace('#include <color_fragment>', `#include <color_fragment>\n if(inVoid(vWP)) discard; diffuseColor.a*=uAlpha;`));
  return m;
}
export function groundDepth(planes: THREE.Plane[]) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, clippingPlanes: planes, side: THREE.DoubleSide });
  inject(m, (s) => s.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if(inVoid(vWP)) discard;'));
  return m;
}
/** Earth face where a section plane meets the ground: solved per pixel from the height field, minus the voids. */
export function earthCap(planes: THREE.Plane[], base: number) {
  const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, clippingPlanes: planes });
  inject(m, (s) => s.replace('#include <color_fragment>', `#include <color_fragment>
    vec2 q=vWP.xz-uHO.xy; if(q.x<0.||q.y<0.||q.x>uHO.z-1.||q.y>uHO.w-1.) discard;
    float gh=gH(vWP.xz); if(vWP.y>gh||vWP.y<${base.toFixed(1)}||inVoid(vWP)) discard;
    float dpt=gh-vWP.y; float px=fwidth(dpt); diffuseColor.rgb*=1.-.35*(1.-smoothstep(px*1.,px*2.4,dpt)); diffuseColor.rgb*=1.-.05*smoothstep(0.,30.,dpt);`));
  return m;
}
