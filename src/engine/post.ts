/** Image pipeline: ambient occlusion while moving, progressive sky and sun light when still. */
import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const quad = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false });
export class Post {
  beauty: THREE.WebGLRenderTarget; ao: THREE.WebGLRenderTarget; blur: THREE.WebGLRenderTarget; sum: THREE.WebGLRenderTarget;
  scene = new THREE.Scene(); cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); mesh: THREE.Mesh;
  mAO: THREE.ShaderMaterial; mBlur: THREE.ShaderMaterial; mAdd: THREE.ShaderMaterial; mOut: THREE.ShaderMaterial; n = 0;
  constructor(public r: THREE.WebGLRenderer, samples: number) {
    const depth = new THREE.DepthTexture(2, 2, THREE.UnsignedInt248Type); depth.format = THREE.DepthStencilFormat;
    this.beauty = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples, depthTexture: depth, stencilBuffer: true });
    const o = { type: THREE.UnsignedByteType, depthBuffer: false } as const;
    this.ao = new THREE.WebGLRenderTarget(2, 2, o); this.blur = new THREE.WebGLRenderTarget(2, 2, o);
    this.sum = new THREE.WebGLRenderTarget(2, 2, { type: THREE.FloatType, depthBuffer: false });
    const D = { value: depth }, P = { value: new THREE.Matrix4() }, PI = { value: new THREE.Matrix4() }, S = { value: new THREE.Vector2() }, R = { value: 2.5 };
    const pos = 'uniform sampler2D tD; uniform mat4 uP,uPI; uniform vec2 uS; uniform float uR,uPh; vec3 vp(vec2 uv){ float d=texture2D(tD,uv).r; vec4 q=uPI*vec4(vec3(uv,d)*2.-1.,1.); return q.xyz/q.w; }';
    const U = { tD: D, uP: P, uPI: PI, uS: S, uR: R, uPh: { value: 0 } };
    this.mAO = quad(/* glsl */`varying vec2 vUv; ${pos}
      void main(){ float d0=texture2D(tD,vUv).r; if(d0>=.99999){ gl_FragColor=vec4(1.); return; } vec3 p=vp(vUv); vec2 e=1./uS;
        vec3 a=vp(vUv+vec2(e.x,0.))-p,b=p-vp(vUv-vec2(e.x,0.)),c=vp(vUv+vec2(0.,e.y))-p,d=p-vp(vUv-vec2(0.,e.y));
        vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
        float occ=0.,ph=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831853+uPh;
        for(int s=0;s<2;s++){ float RR=s==0?uR:uR*.28; vec4 q0=uP*vec4(p,1.); vec4 q1=uP*vec4(p+vec3(RR,0.,0.),1.); float sr=clamp(abs(q1.x/q1.w-q0.x/q0.w)*.5,0.,.22);
          for(int i=0;i<9;i++){ float k=(float(i)+.5)/9.; float an=ph+float(i)*2.399963; vec2 u=vUv+vec2(cos(an),sin(an)*uS.x/uS.y)*sr*k; vec3 v=vp(u)-p; float vv=dot(v,v);
            occ+=max(0.,dot(v,n)-.02*RR-abs(p.z)*.0004)/(vv+.02*RR*RR)*RR*smoothstep(RR*RR*1.4,0.,vv)*(s==0?.62:.38); } }
        gl_FragColor=vec4(vec3(clamp(1.-occ*.17,0.,1.)),1.); }`, U);
    this.mBlur = quad(/* glsl */`varying vec2 vUv; uniform sampler2D tA; ${pos} void main(){ float z=vp(vUv).z,s=0.,w=0.; vec2 e=1./uS; for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){ vec2 u=vUv+vec2(float(i),float(j))*e; float k=1./(1.+abs(vp(u).z-z)*(60./(6.+abs(z)*.05))); s+=texture2D(tA,u).r*k; w+=k; } gl_FragColor=vec4(vec3(s/w),1.); }`, { ...U, tA: { value: this.ao.texture } });
    this.mAdd = quad('varying vec2 vUv; uniform sampler2D tB,tA; uniform float k,uAO; uniform vec3 uTint; void main(){ gl_FragColor=vec4(texture2D(tB,vUv).rgb*mix(uTint,vec3(1.),mix(1.,texture2D(tA,vUv).r,uAO)),k); }', { tB: { value: this.beauty.texture }, tA: { value: this.blur.texture }, uAO: { value: 0 }, uTint: { value: new THREE.Color(0.30, 0.27, 0.24) }, k: { value: 1 } });
    this.mAdd.transparent = true; this.mAdd.blending = THREE.NormalBlending;
    this.mOut = quad(/* glsl */`varying vec2 vUv; uniform sampler2D tB,tA,tS; uniform float uMix,uAO,uExp; uniform vec3 uTint;
      vec3 tone(vec3 c){ c*=uExp; vec3 x=max(c-.76,0.); return min(c,vec3(.76))+.24*(1.-exp(-x/.24)); }
      void main(){ vec3 b=texture2D(tB,vUv).rgb; float a=mix(1.,texture2D(tA,vUv).r,uAO); b*=mix(uTint,vec3(1.),a); if(uMix>0.) b=mix(b,texture2D(tS,vUv).rgb,uMix);
        gl_FragColor=vec4(tone(b),1.); 
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.; }`,
      { tB: { value: this.beauty.texture }, tA: { value: this.blur.texture }, tS: { value: this.sum.texture }, uMix: { value: 0 }, uAO: { value: 1 }, uExp: { value: 1 }, uTint: { value: new THREE.Color(0.30, 0.27, 0.24) } });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mAO); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  size(w: number, h: number) {
    this.beauty.setSize(w, h); this.sum.setSize(w, h); const a = Math.ceil(w / 2), b = Math.ceil(h / 2); this.ao.setSize(a, b); this.blur.setSize(a, b); (this.mAO.uniforms.uS.value as THREE.Vector2).set(a, b); this.n = 0;
  }
  private pass(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) { this.mesh.material = m; this.r.setRenderTarget(t); this.r.render(this.scene, this.cam); }
  occlusion(cam: THREE.Camera & { projectionMatrixInverse: THREE.Matrix4 }, radius: number, phase = 0) {
    this.mAO.uniforms.uPh.value = phase;
    this.mAO.uniforms.uP.value.copy(cam.projectionMatrix); this.mAO.uniforms.uPI.value.copy(cam.projectionMatrixInverse); this.mAO.uniforms.uR.value = radius;
    this.pass(this.mAO, this.ao); this.pass(this.mBlur, this.blur);
  }
  accumulate(ao = 0) { this.n++; this.mAdd.uniforms.uAO.value = ao; this.mAdd.uniforms.k.value = 1 / this.n; const c = this.r.autoClear; this.r.autoClear = false; this.pass(this.mAdd, this.sum); this.r.autoClear = c; }
  output(mix: number, ao: number) { this.mOut.uniforms.uMix.value = mix; this.mOut.uniforms.uAO.value = ao; this.pass(this.mOut, null); }
}
