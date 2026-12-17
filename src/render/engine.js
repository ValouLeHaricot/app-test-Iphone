// Rendu : scène, caméra qui glisse vers sa cible, halo lumineux et étalonnage
// noir et gris où seul le rouge garde sa couleur (repris du prototype validé).
import * as THREE from 'three';
import { lerp } from '../core/util.js';

const quadVS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const pass = (uniforms, fs) => new THREE.ShaderMaterial({ uniforms, vertexShader: quadVS, fragmentShader: fs, depthTest: false, depthWrite: false });

export class Engine {
  constructor(stage, canvas, { test = false } = {}) {
    this.stage = stage;
    this.test = test;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: test });
    const r = this.renderer;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.info.autoReset = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030304);
    this.scene.fog = new THREE.FogExp2(0x15161a, 0.05);
    this.camera = new THREE.PerspectiveCamera(44, 0.5, 0.1, 80);

    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.bloomA = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.bloomB = this.bloomA.clone();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);

    this.bright = pass({ t: { value: null }, px: { value: new THREE.Vector2() } },
      'varying vec2 u;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=vec3(0);for(int i=0;i<4;i++){vec2 o=vec2(i%2,i/2)*2.-1.;c+=min(texture2D(t,u+o*px).rgb,vec3(8.));}c*=.25;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.7,1.6,l),1.);}');
    this.blur = pass({ t: { value: null }, d: { value: new THREE.Vector2() } },
      'varying vec2 u;uniform sampler2D t;uniform vec2 d;void main(){vec3 c=texture2D(t,u).rgb*.2;c+=(texture2D(t,u+d*1.4).rgb+texture2D(t,u-d*1.4).rgb)*.2;c+=(texture2D(t,u+d*3.3).rgb+texture2D(t,u-d*3.3).rgb)*.13;c+=(texture2D(t,u+d*6.).rgb+texture2D(t,u-d*6.).rgb)*.07;gl_FragColor=vec4(c,1.);}');
    this.grade = pass(
      { t: { value: this.main.texture }, b: { value: this.bloomA.texture }, time: { value: 0 }, hurt: { value: 0 }, flash: { value: 0 }, fade: { value: 0 }, warm: { value: 0 } },
      `varying vec2 u;uniform sampler2D t,b;uniform float time,hurt,flash,fade,warm;
float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec3 c=texture2D(t,u).rgb+texture2D(b,u).rgb*.75;float l=dot(c,vec3(.3,.58,.12));
float red=clamp((c.r-max(c.g,c.b)*1.55)/(c.r+.004)*2.6,0.,1.);
float keep=max(red*.95+.05,warm*clamp((c.r-c.b*1.2)/(c.r+.004)*1.6,0.,1.)*.85);
c=mix(vec3(l)*vec3(.97,1.,1.05),c*mix(vec3(1.12,.8,.78),vec3(1.1,.86,.7),warm),keep);c+=flash*vec3(.5,.06,.04);
c=aces(c*1.25);vec2 q=u-.5;float v=smoothstep(.92,.25,length(q*vec2(.95,.8)));c*=mix(.25,1.,v);
c=mix(c,vec3(.32,.0,.0),hurt*(1.-v*.75)*.8);c=pow(c,vec3(1./2.2));c+=(h(u*917.+time)-.5)*.035;
gl_FragColor=vec4(c*fade,1.);}`,
    );

    // Caméra : position et cible lissées.
    this.camPos = new THREE.Vector3(0, 3, 8);
    this.camLook = new THREE.Vector3();
    this.camPosT = new THREE.Vector3(0, 3, 8);
    this.camLookT = new THREE.Vector3();
    this.fovT = 44;
    this.camSpeed = 3;
    this.shake = 0;
    this.hurt = 0;
    this.flash = 0;
    this.time = 0;
    this.pixelRatio = test ? 1.25 : Math.min(2, devicePixelRatio || 1);
    this.resize();
    new ResizeObserver(() => this.resize()).observe(stage);
    this.setupEnvironment();
  }

  setupEnvironment() {
    const env = new THREE.Scene();
    env.background = new THREE.Color(0.012, 0.012, 0.015);
    const panel = (x, y, z, w, h, c) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    for (const x of [-5, -1.6, 1.6, 5]) panel(x, 4, -9, 1.8, 6, new THREE.Color(2.6, 2.8, 3.1));
    panel(-7, 1, 5, 1.6, 1.6, new THREE.Color(3, 0.35, 0.12));
    panel(8, 1, -2, 1.4, 1.4, new THREE.Color(3, 0.35, 0.12));
    panel(2, 9, 7, 5, 3, new THREE.Color(0.35, 0.37, 0.42));
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(env, 0.03).texture;
    this.scene.environmentIntensity = 0.8;
  }

  resize() {
    this.w = this.stage.clientWidth || 1;
    this.h = this.stage.clientHeight || 1;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.w, this.h, false);
    const pw = Math.round(this.w * this.pixelRatio);
    const ph = Math.round(this.h * this.pixelRatio);
    this.main.setSize(pw, ph);
    this.bloomA.setSize(pw >> 2, ph >> 2);
    this.bloomB.setSize(pw >> 2, ph >> 2);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    this.bright.uniforms.px.value.set(1 / pw, 1 / ph);
  }

  /** Baisse la résolution si le téléphone n’arrive pas à suivre. */
  degrade() {
    if (this.pixelRatio <= 1.1) return false;
    this.pixelRatio = Math.max(1.1, this.pixelRatio - 0.25);
    this.resize();
    return true;
  }

  shot(pos, look, fov = 44, speed = 3) {
    this.camPosT.copy(pos);
    this.camLookT.copy(look);
    this.fovT = fov;
    this.camSpeed = speed;
  }

  snapCamera() {
    this.camPos.copy(this.camPosT);
    this.camLook.copy(this.camLookT);
    this.camera.fov = this.fovT;
    this.camera.updateProjectionMatrix();
  }

  updateCamera(dt) {
    this.time += dt;
    const t = 1 - Math.exp(-dt * this.camSpeed);
    this.camPos.lerp(this.camPosT, t);
    this.camLook.lerp(this.camLookT, t);
    if (Math.abs(this.camera.fov - this.fovT) > 0.01) {
      this.camera.fov = lerp(this.camera.fov, this.fovT, t);
      this.camera.updateProjectionMatrix();
    }
    this.shake *= Math.exp(-dt * 7);
    this.camera.position.copy(this.camPos);
    this.camera.position.x += (Math.random() - 0.5) * this.shake;
    this.camera.position.y += (Math.random() - 0.5) * this.shake;
    this.camera.lookAt(this.camLook);
    this.camera.updateMatrixWorld();
    this.hurt *= Math.exp(-dt * 2.2);
    this.flash *= Math.exp(-dt * 9);
  }

  /** Position écran (px) d’un point 3D. */
  project(v, out = { x: 0, y: 0 }) {
    const p = v.clone().project(this.camera);
    out.x = (p.x * 0.5 + 0.5) * this.w;
    out.y = (-p.y * 0.5 + 0.5) * this.h;
    out.behind = p.z > 1;
    return out;
  }

  pass(mat, target) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  render({ lowHp = 0, fadeSpeed = 0.8, dt = 1 / 60, warm = 0 } = {}) {
    const r = this.renderer;
    r.info.reset();
    r.setRenderTarget(this.main);
    r.render(this.scene, this.camera);
    this.bright.uniforms.t.value = this.main.texture;
    this.pass(this.bright, this.bloomA);
    for (const s of [1, 2.2]) {
      this.blur.uniforms.t.value = this.bloomA.texture;
      this.blur.uniforms.d.value.set(s / this.bloomA.width, 0);
      this.pass(this.blur, this.bloomB);
      this.blur.uniforms.t.value = this.bloomB.texture;
      this.blur.uniforms.d.value.set(0, s / this.bloomA.height);
      this.pass(this.blur, this.bloomA);
    }
    const u = this.grade.uniforms;
    u.time.value = this.time % 10;
    u.hurt.value = Math.max(this.hurt, lowHp);
    u.flash.value = this.flash * 0.05;
    u.warm.value = warm;
    const ft = this.fadeTarget ?? 1;
    const f = u.fade.value;
    u.fade.value = f < ft ? Math.min(ft, f + dt * fadeSpeed * 2) : Math.max(ft, f - dt * 3.5);
    this.pass(this.grade, null);
  }

  /** Fondu au noir (0) ou retour à l’image (1). */
  fadeTo(v) {
    this.fadeTarget = v;
  }

  setFade(v) {
    this.grade.uniforms.fade.value = v;
  }
}
