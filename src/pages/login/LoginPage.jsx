import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import * as THREE from "three";
import { LOGO_URL } from "../../services/AssetService";
import { loginCompany, forgotPassword } from "../../services/AuthService";

/* -------------------------------------------------------------------------- */
/*  REBS Ecosystem – full-height 3D control panel                              */
/*  Core "REBS" with three services: HRMS, CRM and Accounts.                   */
/*                                                                             */
/*  Anti-gravity hover: the module under your cursor lifts off its platform,   */
/*  its parts drift apart in zero-g, debris floats up and its shadow shrinks.  */
/*  The cursor also lifts and pushes the floating particles.                   */
/*  Drag = rotate, click a module = fly to it, click empty space = pop all     */
/*  modules into the air with a shockwave.                                     */
/* -------------------------------------------------------------------------- */

const BRAND = "#d13843"; // REBS theme red
const DEEP = "#5a0f16";
const INK = "#111111";

// Nebula-style face. If you own the real "Nebula" font and load it via
// @font-face, it is used automatically; otherwise Orbitron is the fallback.
const FONT = '"Nebula", "Orbitron", "Michroma", system-ui, sans-serif';
const FONT_HREF =
  "https://fonts.googleapis.com/css2?family=Orbitron:wght@800;900&display=swap";

const MODULES = [
  { name: "HRMS", desc: "Employees, attendance, leave and payroll." },
  { name: "CRM", desc: "Clients, leads, requests and follow-ups." },
  { name: "Accounts", desc: "Billing, invoices, payments and records." },
];

/* ---------- helpers ---------- */

// Loads the Orbitron stylesheet once, so no index.html change is needed.
function ensureNebulaFont() {
  if (typeof document === "undefined") return;
  if (document.getElementById("rebs-nebula-font")) return;
  const link = document.createElement("link");
  link.id = "rebs-nebula-font";
  link.rel = "stylesheet";
  link.href = FONT_HREF;
  document.head.appendChild(link);
}

function makeLabel(
  text,
  {
    bg = "rgba(255,255,255,0.94)",
    fg = INK,
    border = "rgba(17,17,17,0.18)",
    scale = 1,
  } = {},
) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");

  ctx.font = "700 38px Inter, system-ui, -apple-system, sans-serif";
  const w = Math.min(ctx.measureText(text).width + 60, 372);
  const x = (canvas.width - w) / 2;

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, 16, w, 64, 32);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, 49);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }),
  );
  sprite.scale.set(1.7 * scale, 0.425 * scale, 1);
  sprite.userData.base = [1.7 * scale, 0.425 * scale];
  sprite.renderOrder = 10;
  return sprite;
}

function makeGlowTexture(color) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, `${color}cc`);
  g.addColorStop(0.35, `${color}55`);
  g.addColorStop(1, `${color}00`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Draws wide, spaced, glowing "Nebula"-style text onto a canvas.
function drawNebulaText(canvas, text) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  ctx.font = `900 150px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  // manual letter-spacing (works in every browser)
  const spacing = 26;
  const widths = [...text].map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (text.length - 1);
  let x = (W - total) / 2;
  const y = H / 2 + 6;

  const grad = ctx.createLinearGradient(0, y - 70, 0, y + 70);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.55, "#ffe3e6");
  grad.addColorStop(1, "#ff9aa3");

  [...text].forEach((ch, i) => {
    // outer neon glow
    ctx.shadowColor = "rgba(255,255,255,0.9)";
    ctx.shadowBlur = 28;
    ctx.fillStyle = grad;
    ctx.fillText(ch, x, y);
    // crisp edge
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(90,15,22,0.55)";
    ctx.strokeText(ch, x, y);
    x += widths[i] + spacing;
  });
}

function makeNebulaLabel(text) {
  ensureNebulaFont();

  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 256;
  drawNebulaText(canvas, text);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }),
  );
  sprite.userData.base = [2.6, 0.87];
  sprite.scale.set(2.6, 0.87, 1);
  sprite.renderOrder = 11;

  // redraw once the web font is actually available
  document.fonts?.load(`900 150px ${FONT}`).then(() => {
    drawNebulaText(canvas, text);
    tex.needsUpdate = true;
  });

  return sprite;
}

const CORE_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying float vDisp;
  void main() {
    vec3 p = position;
    float d = sin(p.x * 2.6 + uTime * 1.1) * sin(p.y * 2.8 + uTime * 1.4) * sin(p.z * 2.4 + uTime * 0.9);
    p += normal * d * 0.16;
    vDisp = d;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vViewPos = -mv.xyz;
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

const CORE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uDeep;
  uniform float uTime;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying float vDisp;
  void main() {
    vec3 n = normalize(vNormalV);
    vec3 v = normalize(vViewPos);
    float fres = pow(1.0 - max(dot(n, v), 0.0), 2.4);
    float bands = 0.5 + 0.5 * sin(n.y * 9.0 - uTime * 1.6 + vDisp * 6.0);
    vec3 col = mix(uDeep, uColor, 0.5 + vDisp * 0.7);
    col = mix(col, uColor * 1.25, bands * 0.18);
    col += vec3(1.0, 0.82, 0.84) * fres * 0.95;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/* ---------- 3D scene component ---------- */

function EcosystemScene({ onActive }) {
  const mountRef = useRef(null);
  const activeCb = useRef(onActive);
  activeCb.current = onActive;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const brand = new THREE.Color(BRAND);
    const deep = new THREE.Color(DEEP);
    const ink = new THREE.Color(INK);
    const white = new THREE.Color(0xffffff);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    const camHome = new THREE.Vector3(0, 2.4, 17);
    // the system sits in the upper part of the panel; text lives below it
    const lookHome = new THREE.Vector3(0, -1.1, 0);
    camera.position.copy(camHome);
    const lookCur = lookHome.clone();
    camera.lookAt(lookCur);

    /* lights: ambient + key + core glow + a light that follows the mouse */
    scene.add(new THREE.AmbientLight(0xffffff, 1.0));
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(5, 8, 6);
    scene.add(key);
    const coreLight = new THREE.PointLight(brand, 20, 15, 1.6);
    scene.add(coreLight);
    const mouseLight = new THREE.PointLight(0xfff1f2, 0, 14, 1.4);
    scene.add(mouseLight);

    const root = new THREE.Group();
    scene.add(root);

    const disposables = [];
    const track = (o) => {
      disposables.push(o);
      return o;
    };

    /* shared materials */
    const whiteMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.25,
        metalness: 0.15,
      }),
    );
    const redMat = track(
      new THREE.MeshStandardMaterial({
        color: brand,
        roughness: 0.35,
        metalness: 0.3,
        emissive: brand,
        emissiveIntensity: 0.25,
      }),
    );
    const darkMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x1a1a1a,
        roughness: 0.4,
        metalness: 0.3,
      }),
    );

    /* ---- core ---- */
    const core = new THREE.Group();
    root.add(core);

    const coreMat = track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: brand },
          uDeep: { value: deep },
        },
        vertexShader: CORE_VERT,
        fragmentShader: CORE_FRAG,
      }),
    );
    const coreMesh = new THREE.Mesh(
      track(new THREE.IcosahedronGeometry(1, 24)),
      coreMat,
    );
    core.add(coreMesh);

    const shell = new THREE.Mesh(
      track(new THREE.IcosahedronGeometry(1.5, 1)),
      track(
        new THREE.MeshBasicMaterial({
          color: ink,
          wireframe: true,
          transparent: true,
          opacity: 0.22,
        }),
      ),
    );
    core.add(shell);

    const glowTex = track(makeGlowTexture(BRAND));
    const glow = new THREE.Sprite(
      track(
        new THREE.SpriteMaterial({
          map: glowTex,
          transparent: true,
          depthWrite: false,
        }),
      ),
    );
    glow.scale.set(7, 7, 1);
    glow.renderOrder = -1;
    core.add(glow);

    const gyros = [
      {
        r: 1.75,
        axis: new THREE.Vector3(1, 0.2, 0),
        speed: 0.55,
        color: brand,
        op: 0.95,
      },
      {
        r: 2.0,
        axis: new THREE.Vector3(0.2, 1, 0.3),
        speed: -0.4,
        color: ink,
        op: 0.5,
      },
    ].map((g) => {
      const mesh = new THREE.Mesh(
        track(new THREE.TorusGeometry(g.r, 0.014, 8, 180)),
        track(
          new THREE.MeshBasicMaterial({
            color: g.color,
            transparent: true,
            opacity: g.op,
          }),
        ),
      );
      mesh.rotation.set(
        Math.random() * 3,
        Math.random() * 3,
        Math.random() * 3,
      );
      core.add(mesh);
      return { mesh, ...g };
    });

    // "REBS" in Nebula-style lettering, inside the core circle
    const coreLabel = makeNebulaLabel("REBS");
    coreLabel.position.set(0, 0, 0);
    core.add(coreLabel);

    /* shockwaves */
    const WAVE_PERIOD = 4.2;
    const waveGeo = track(new THREE.RingGeometry(0.985, 1, 128));
    const waves = [0, 1, 2, 3].map((i) => {
      const mesh = new THREE.Mesh(
        waveGeo,
        track(
          new THREE.MeshBasicMaterial({
            color: brand,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        ),
      );
      mesh.rotation.x = -Math.PI / 2;
      root.add(mesh);
      return { mesh, auto: i < 3, offset: i * (WAVE_PERIOD / 3), t0: -1000 };
    });

    /* ---- orbit rings (decor) with travelling beads ---- */
    const makeRing = (radius, tiltX, tiltZ, opacity) => {
      const g = new THREE.Group();
      g.rotation.set(tiltX, 0, tiltZ);
      const pts = [];
      for (let i = 0; i < 180; i++) {
        const a = (i / 180) * Math.PI * 2;
        pts.push(
          new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius),
        );
      }
      g.add(
        new THREE.LineLoop(
          track(new THREE.BufferGeometry().setFromPoints(pts)),
          track(
            new THREE.LineBasicMaterial({
              color: ink,
              transparent: true,
              opacity,
            }),
          ),
        ),
      );
      root.add(g);
      return g;
    };

    const MAIN_R = 3.7;
    const MAIN_TILT = new THREE.Euler(0.32, 0, 0.1);
    makeRing(MAIN_R, MAIN_TILT.x, MAIN_TILT.z, 0.22);

    const decoRings = [
      { g: makeRing(2.6, -0.7, 0.35, 0.1), r: 2.6, speed: 0.5 },
      { g: makeRing(5.1, 0.2, -0.45, 0.1), r: 5.1, speed: -0.22 },
    ].map((d) => {
      const beads = [0, Math.PI].map((ph, k) => {
        const b = new THREE.Mesh(
          track(new THREE.SphereGeometry(0.06, 12, 12)),
          track(new THREE.MeshBasicMaterial({ color: k === 0 ? brand : ink })),
        );
        d.g.add(b);
        return { mesh: b, ph };
      });
      return { ...d, beads };
    });

    /* ---- module builders (each reacts to `lift` for the anti-gravity effect) ---- */

    // HRMS – a small team of people
    const buildHRMS = () => {
      const g = new THREE.Group();
      const people = [];
      const person = (x, z, s, mat, rise) => {
        const p = new THREE.Group();
        const head = new THREE.Mesh(
          track(new THREE.SphereGeometry(0.13, 24, 24)),
          mat,
        );
        head.position.y = 0.58;
        const body = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.09, 0.17, 0.36, 24)),
          mat,
        );
        body.position.y = 0.26;
        p.add(head, body);
        p.position.set(x, 0, z);
        p.scale.setScalar(s);
        g.add(p);
        people.push({ p, head, bx: x, bz: z, rise });
      };
      person(0, -0.12, 1.3, redMat, 0.45);
      person(-0.44, 0.2, 1, whiteMat, 0.25);
      person(0.44, 0.2, 1, darkMat, 0.3);
      const ring = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.8, 0.012, 8, 100)),
        track(
          new THREE.MeshBasicMaterial({
            color: brand,
            transparent: true,
            opacity: 0.8,
          }),
        ),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.04;
      g.add(ring);
      return {
        group: g,
        update: (t, dt, mul, lift) => {
          g.rotation.y += dt * 0.45 * mul;
          ring.scale.setScalar(1 + lift * 0.35);
          people.forEach((o, i) => {
            o.p.position.set(
              o.bx * (1 + lift * 0.7),
              lift * o.rise,
              o.bz * (1 + lift * 0.4),
            );
            o.p.rotation.z = Math.sin(t * 1.6 + i * 2) * 0.12 * lift;
            o.p.rotation.x = Math.cos(t * 1.3 + i) * 0.1 * lift;
            o.head.position.y = 0.58 + Math.sin(t * 2 + i) * 0.025;
          });
        },
      };
    };

    // CRM – a relationship network
    const buildCRM = () => {
      const g = new THREE.Group();
      const hub = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.17, 24, 24)),
        redMat,
      );
      g.add(hub);

      const ico = track(new THREE.IcosahedronGeometry(0.62, 0));
      const posAttr = ico.attributes.position;
      const seen = new Map();
      for (let i = 0; i < posAttr.count; i++) {
        const k = `${posAttr.getX(i).toFixed(3)}|${posAttr.getY(i).toFixed(3)}|${posAttr.getZ(i).toFixed(3)}`;
        if (!seen.has(k))
          seen.set(
            k,
            new THREE.Vector3(
              posAttr.getX(i),
              posAttr.getY(i),
              posAttr.getZ(i),
            ),
          );
      }
      const verts = [...seen.values()];

      const nodeGeo = track(new THREE.SphereGeometry(0.075, 16, 16));
      const nodes = verts.map((v, i) => {
        const n = new THREE.Mesh(nodeGeo, i % 3 === 0 ? redMat : whiteMat);
        n.position.copy(v);
        g.add(n);
        return n;
      });

      const spokes = [];
      verts.forEach((v) => spokes.push(0, 0, 0, v.x, v.y, v.z));
      const spokeGeo = track(new THREE.BufferGeometry());
      spokeGeo.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(spokes, 3),
      );
      const spokeLines = new THREE.LineSegments(
        spokeGeo,
        track(
          new THREE.LineBasicMaterial({
            color: brand,
            transparent: true,
            opacity: 0.7,
          }),
        ),
      );
      const edgeLines = new THREE.LineSegments(
        track(new THREE.EdgesGeometry(ico)),
        track(
          new THREE.LineBasicMaterial({
            color: ink,
            transparent: true,
            opacity: 0.35,
          }),
        ),
      );
      g.add(spokeLines, edgeLines);
      g.position.y = 0.72;

      return {
        group: g,
        update: (t, dt, mul, lift) => {
          g.rotation.y += dt * 0.6 * mul;
          g.rotation.x += dt * 0.22 * mul;
          const s = 1 + lift * 0.6;
          spokeLines.scale.setScalar(s);
          edgeLines.scale.setScalar(s);
          hub.scale.setScalar(1 + Math.sin(t * 3) * 0.12 + lift * 0.3);
          nodes.forEach((n, i) => {
            n.position.copy(verts[i]).multiplyScalar(s);
            n.scale.setScalar(1 + Math.sin(t * 2 + i) * 0.18);
          });
        },
      };
    };

    // Accounts – growing bars and a spinning coin
    const buildAccounts = () => {
      const g = new THREE.Group();
      const barGeo = track(new THREE.BoxGeometry(0.17, 1, 0.17));
      const mats = [redMat, darkMat, redMat, whiteMat];
      const base = [0.3, 0.52, 0.4, 0.72];
      const bars = base.map((h, i) => {
        const b = new THREE.Mesh(barGeo, mats[i]);
        b.position.x = -0.36 + i * 0.24;
        g.add(b);
        return b;
      });
      const coin = new THREE.Group();
      const coinBody = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 40)),
        redMat,
      );
      coinBody.rotation.x = Math.PI / 2;
      const coinRim = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.2, 0.012, 8, 40)),
        track(new THREE.MeshBasicMaterial({ color: 0xffffff })),
      );
      coin.add(coinBody, coinRim);
      g.add(coin);

      return {
        group: g,
        update: (t, dt, mul, lift) => {
          g.rotation.y = Math.sin(t * 0.5) * 0.45;
          bars.forEach((b, i) => {
            const h =
              base[i] * (0.8 + 0.28 * Math.sin(t * 1.6 + i * 1.1)) + 0.08;
            b.scale.y = h;
            b.position.y = h / 2 + lift * (0.1 + i * 0.2);
            b.rotation.y = lift * Math.sin(t * 1.4 + i) * 0.5;
          });
          coin.position.set(0, 1.0 + Math.sin(t * 2) * 0.05 + lift * 0.75, 0);
          coin.rotation.y += dt * (2.4 + lift * 3) * mul;
        },
      };
    };

    const builders = [buildHRMS, buildCRM, buildAccounts];

    /* ---- module nodes (platform + content + debris + label + links) ---- */
    const bodies = [];
    const platformGeo = track(new THREE.CylinderGeometry(1.0, 1.05, 0.1, 64));
    const rimGeo = track(new THREE.TorusGeometry(1.03, 0.014, 8, 100));
    const underGeo = track(new THREE.CircleGeometry(1.5, 48));
    const debrisGeo = track(new THREE.OctahedronGeometry(1, 0));
    const pulseGlowMat = track(
      new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      }),
    );

    const modules = MODULES.map((info, index) => {
      const node = new THREE.Group();
      const floater = new THREE.Group();
      node.add(floater);
      root.add(node);

      const platform = new THREE.Mesh(platformGeo, whiteMat);
      const rimMat = track(new THREE.MeshBasicMaterial({ color: brand }));
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.05;
      floater.add(platform, rim);

      // ground shadow: stays on the "floor" while the platform levitates
      const underMat = track(
        new THREE.MeshBasicMaterial({
          color: brand,
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
        }),
      );
      const under = new THREE.Mesh(underGeo, underMat);
      under.rotation.x = -Math.PI / 2;
      under.position.y = -0.2;
      node.add(under);

      const built = builders[index]();
      built.group.position.y += 0.06;
      floater.add(built.group);

      // zero-g debris around the platform
      const debris = Array.from({ length: 8 }, (_, j) => {
        const mesh = new THREE.Mesh(debrisGeo, j % 2 ? redMat : darkMat);
        const s = 0.04 + (j % 4) * 0.012;
        mesh.scale.setScalar(s);
        floater.add(mesh);
        return {
          mesh,
          ang: (j / 8) * Math.PI * 2,
          r: 1.2 + (j % 3) * 0.14,
          y: 0.05 + (j % 4) * 0.12,
          dir: j % 2 ? 1 : -1,
          rise: 0.5 + j * 0.09,
        };
      });

      const label = makeLabel(info.name);
      label.position.set(0, -0.55, 0.2);
      floater.add(label);

      const hit = new THREE.Mesh(
        track(new THREE.SphereGeometry(1.3, 10, 10)),
        track(new THREE.MeshBasicMaterial({ visible: false })),
      );
      hit.position.y = 0.5;
      hit.userData.index = index;
      floater.add(hit);
      bodies.push(hit);

      // energy link to the core
      const linkGeo = track(new THREE.BufferGeometry());
      linkGeo.setAttribute(
        "position",
        new THREE.BufferAttribute(new Float32Array(6), 3),
      );
      root.add(
        new THREE.Line(
          linkGeo,
          track(
            new THREE.LineBasicMaterial({
              color: brand,
              transparent: true,
              opacity: 0.55,
            }),
          ),
        ),
      );

      const pulses = [0, 0.5].map((offset, k) => {
        const p = new THREE.Mesh(
          track(new THREE.SphereGeometry(k === 0 ? 0.08 : 0.055, 12, 12)),
          track(new THREE.MeshBasicMaterial({ color: k === 0 ? brand : ink })),
        );
        if (k === 0) {
          const halo = new THREE.Sprite(pulseGlowMat);
          halo.scale.set(0.9, 0.9, 1);
          p.add(halo);
        }
        root.add(p);
        return { mesh: p, offset };
      });

      return {
        info,
        node,
        floater,
        built,
        rimMat,
        underMat,
        under,
        debris,
        label,
        linkGeo,
        pulses,
        hover: 0,
        bump: 0,
        lift: 0,
        liftV: 0,
      };
    });

    /* ---- floating motes: pushed away and lifted by the cursor ---- */
    const MOTES = 280;
    const base = new Float32Array(MOTES * 3);
    const off = new Float32Array(MOTES * 3);
    const mpos = new Float32Array(MOTES * 3);
    const mcol = new Float32Array(MOTES * 3);
    const phase = new Float32Array(MOTES);
    const c = new THREE.Color();
    for (let i = 0; i < MOTES; i++) {
      base[i * 3] = (Math.random() - 0.5) * 19;
      base[i * 3 + 1] = (Math.random() - 0.5) * 14;
      base[i * 3 + 2] = (Math.random() - 0.5) * 8;
      phase[i] = Math.random() * 6.28;
      c.copy(Math.random() < 0.45 ? brand : ink);
      mcol.set([c.r, c.g, c.b], i * 3);
    }
    const moteGeo = track(new THREE.BufferGeometry());
    moteGeo.setAttribute("position", new THREE.BufferAttribute(mpos, 3));
    moteGeo.setAttribute("color", new THREE.BufferAttribute(mcol, 3));
    scene.add(
      new THREE.Points(
        moteGeo,
        track(
          new THREE.PointsMaterial({
            size: 0.06,
            vertexColors: true,
            transparent: true,
            opacity: 0.6,
            depthWrite: false,
          }),
        ),
      ),
    );

    /* ---- sizing ---- */
    const resize = () => {
      const w = mount.clientWidth || 1;
      const h = mount.clientHeight || 1;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / h;
      camHome.z = THREE.MathUtils.clamp(
        16 / Math.min(1, camera.aspect * 1.1),
        14,
        26,
      );
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    /* ---- pointer: parallax, hover, drag-to-rotate, click ---- */
    const pointer = { x: 0, y: 0 };
    const ndc = new THREE.Vector2(9, 9);
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const cursorW = new THREE.Vector3(999, 999, 999);
    const lightTarget = new THREE.Vector3(0, 0, 4);
    let mouseInside = false;

    let hovered = -1;
    let focus = -1;
    let elapsed = 0;

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let downX = 0;
    let downY = 0;
    let vel = 0;
    let spinY = 0;
    let tiltX = 0;

    const onMove = (e) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
      const r = renderer.domElement.getBoundingClientRect();
      mouseInside =
        e.clientX >= r.left &&
        e.clientX <= r.right &&
        e.clientY >= r.top &&
        e.clientY <= r.bottom;
      if (mouseInside) {
        ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
        ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      } else {
        ndc.set(9, 9);
      }
      if (dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        vel = dx * 0.006;
        spinY += vel;
        tiltX = THREE.MathUtils.clamp(tiltX + dy * 0.004, -0.6, 0.6);
        lastX = e.clientX;
        lastY = e.clientY;
      }
    };
    const onDown = (e) => {
      dragging = true;
      lastX = downX = e.clientX;
      lastY = downY = e.clientY;
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };
    const onUp = (e) => {
      if (!dragging) return;
      dragging = false;
      renderer.domElement.releasePointerCapture?.(e.pointerId);
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist < 5) {
        if (hovered >= 0) {
          focus = focus === hovered ? -1 : hovered;
          modules[hovered].bump = 1;
          modules[hovered].liftV += 4;
        } else {
          // click in empty space: shockwave + every module pops into the air
          focus = -1;
          waves[3].t0 = elapsed;
          modules.forEach((m, i) => {
            m.liftV += 4 + i * 0.8;
          });
        }
      }
    };
    window.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);

    /* ---- loop ---- */
    const clock = new THREE.Clock();
    let raf = 0;
    let real = 0;
    let orbitAngle = 0;
    let speedScale = 1;
    let lastActive = -2;
    const v = new THREE.Vector3();
    const wp = new THREE.Vector3();
    const dirV = new THREE.Vector3();
    const camTarget = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();
    const tmpColor = new THREE.Color();

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(clock.getDelta(), 0.033);
      real += dt;
      if (!reduceMotion) elapsed += dt;
      const t = elapsed;
      const motion = reduceMotion ? 0 : 1;

      /* intro */
      const ip = reduceMotion ? 1 : Math.min(1, real / 1.8);
      const ease = 1 - Math.pow(1 - ip, 3);
      root.scale.setScalar(0.25 + 0.75 * ease);

      /* rotation: drag + inertia + idle + parallax */
      if (!dragging) {
        spinY += vel;
        vel *= 0.95;
        if (focus < 0) spinY += dt * 0.05 * motion;
        tiltX += (0 - tiltX) * 0.02;
      }
      const par = focus >= 0 ? 0.08 : 0.28;
      const targetY = spinY + pointer.x * par + (1 - ease) * 2.2;
      root.rotation.y += (targetY - root.rotation.y) * 0.08;
      root.rotation.x +=
        (tiltX + pointer.y * 0.2 * (focus >= 0 ? 0.3 : 1) - root.rotation.x) *
        0.06;

      /* core */
      coreMat.uniforms.uTime.value = t;
      coreMesh.rotation.y = t * 0.25;
      shell.rotation.y = -t * 0.2;
      shell.rotation.z = t * 0.1;
      core.rotation.y += (pointer.x * 0.6 - core.rotation.y) * 0.05;
      core.rotation.x += (pointer.y * 0.4 - core.rotation.x) * 0.05;
      gyros.forEach((g) => {
        g.mesh.rotateOnAxis(g.axis.clone().normalize(), g.speed * dt * motion);
      });
      const beat = 1 + Math.sin(t * 2.2) * 0.035;
      coreMesh.scale.setScalar(beat);
      // the REBS label breathes together with the core
      coreLabel.scale.set(
        coreLabel.userData.base[0] * beat,
        coreLabel.userData.base[1] * beat,
        1,
      );
      glow.material.opacity = 0.85 + Math.sin(t * 2.2) * 0.12;
      coreLight.intensity = 18 + Math.sin(t * 2.2) * 4;

      /* shockwaves */
      waves.forEach((w) => {
        let p;
        if (w.auto) p = ((t + w.offset) % WAVE_PERIOD) / WAVE_PERIOD;
        else p = (t - w.t0) / 2.4;
        if (p < 0 || p > 1) {
          w.mesh.material.opacity = 0;
          return;
        }
        const s = 1.6 + p * 5.2;
        w.mesh.scale.set(s, s, s);
        w.mesh.material.opacity = (1 - p) * (w.auto ? 0.3 : 0.7);
      });

      /* decor rings + beads */
      decoRings.forEach((d) => {
        d.beads.forEach(({ mesh, ph }) => {
          const a = t * d.speed + ph;
          mesh.position.set(Math.cos(a) * d.r, 0, Math.sin(a) * d.r);
        });
      });

      /* hover detection */
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects(bodies, false);
      hovered = hits.length && !dragging ? hits[0].object.userData.index : -1;
      mount.style.cursor = dragging
        ? "grabbing"
        : hovered >= 0
          ? "pointer"
          : "grab";

      // cursor in the world (for motes) and the cursor light
      if (mouseInside && ray.ray.intersectPlane(plane, v)) cursorW.copy(v);
      else cursorW.set(999, 999, 999);
      if (mouseInside) {
        dirV
          .set(ndc.x, ndc.y, 0.5)
          .unproject(camera)
          .sub(camera.position)
          .normalize();
        lightTarget.copy(camera.position).addScaledVector(dirV, 9);
        mouseLight.position.lerp(lightTarget, 0.25);
      }
      mouseLight.intensity +=
        ((mouseInside ? 26 : 0) - mouseLight.intensity) * 0.1;

      /* modules */
      const targetSpeed = focus >= 0 ? 0.08 : hovered >= 0 ? 0.3 : 1;
      speedScale += (targetSpeed - speedScale) * 0.06;
      orbitAngle += dt * 0.32 * speedScale * motion;

      modules.forEach((m, i) => {
        const a = orbitAngle + (i * Math.PI * 2) / 3;
        v.set(Math.cos(a) * MAIN_R, 0, Math.sin(a) * MAIN_R).applyEuler(
          MAIN_TILT,
        );
        m.node.position.copy(v);

        // spring-driven levitation = the anti-gravity feel (a little overshoot, then floats)
        const target = hovered === i || focus === i ? 1 : 0;
        m.liftV += ((target - m.lift) * 55 - m.liftV * 6.5) * dt;
        m.lift += m.liftV * dt;
        const lift = m.lift;
        const lc = THREE.MathUtils.clamp(lift, 0, 1);

        m.hover += (target - m.hover) * 0.14;
        m.bump *= 0.92;

        // zero-g wobble while lifted
        m.floater.position.y = Math.sin(t * 1.2 + i * 2) * 0.12 + lift * 0.95;
        m.floater.rotation.x = Math.sin(t * 1.1 + i) * 0.14 * lc;
        m.floater.rotation.z = Math.cos(t * 0.9 + i) * 0.12 * lc;
        m.floater.scale.setScalar(1 + m.hover * 0.12 + m.bump * 0.2);

        // shadow stays down and shrinks as the module rises
        m.under.scale.setScalar(1 - 0.35 * lc);
        m.underMat.opacity = 0.18 * (1 - 0.55 * lc);

        tmpColor.copy(brand).lerp(white, m.hover * 0.7);
        m.rimMat.color.copy(tmpColor);

        const [bw, bh] = m.label.userData.base;
        const ls = 1 + m.hover * 0.2;
        m.label.scale.set(bw * ls, bh * ls, 1);

        m.built.update(t, dt, motion * (1 + m.hover * 2.2), lc);

        m.debris.forEach((d, j) => {
          d.ang += dt * (0.3 + lc * 1.6) * d.dir * motion;
          d.mesh.position.set(
            Math.cos(d.ang) * d.r * (1 + lc * 0.25),
            d.y + Math.sin(t * 1.3 + j) * 0.08 + lc * d.rise,
            Math.sin(d.ang) * d.r * (1 + lc * 0.25),
          );
          d.mesh.rotation.x += dt * (1 + lc * 3) * motion;
          d.mesh.rotation.y += dt * (1.4 + lc * 3) * motion;
        });

        const pos = m.linkGeo.attributes.position;
        pos.setXYZ(0, 0, 0, 0);
        pos.setXYZ(
          1,
          m.node.position.x,
          m.node.position.y + lift * 0.5,
          m.node.position.z,
        );
        pos.needsUpdate = true;

        m.pulses.forEach(({ mesh, offset }) => {
          const k = 1 - ((t * (0.45 + m.hover * 0.6) + offset + i * 0.23) % 1);
          mesh.position.set(
            m.node.position.x * k,
            (m.node.position.y + lift * 0.5) * k,
            m.node.position.z * k,
          );
        });
      });

      /* motes: drift, get pushed away and lifted (anti-gravity) near the cursor */
      const pushR = 2.8;
      for (let i = 0; i < MOTES; i++) {
        const ix = i * 3;
        const bx = base[ix] + Math.sin(t * 0.4 + phase[i]) * 0.25;
        const by = base[ix + 1] + Math.cos(t * 0.5 + phase[i]) * 0.25;
        const bz = base[ix + 2];
        const dx = bx - cursorW.x;
        const dy = by - cursorW.y;
        const dz = bz - cursorW.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        let tx = 0;
        let ty = 0;
        let tz = 0;
        if (dist < pushR) {
          const f = 1 - dist / pushR;
          const push = f * f * 2.2;
          tx = (dx / dist) * push;
          ty = (dy / dist) * push + f * f * 1.6; // extra upward float
          tz = (dz / dist) * push;
        }
        off[ix] += (tx - off[ix]) * 0.1;
        off[ix + 1] += (ty - off[ix + 1]) * 0.1;
        off[ix + 2] += (tz - off[ix + 2]) * 0.1;
        mpos[ix] = bx + off[ix];
        mpos[ix + 1] = by + off[ix + 1];
        mpos[ix + 2] = bz + off[ix + 2];
      }
      moteGeo.attributes.position.needsUpdate = true;

      /* camera: home view, or fly to the focused module */
      if (focus >= 0) {
        modules[focus].node.getWorldPosition(wp);
        dirV.copy(wp).normalize();
        camTarget.copy(wp).addScaledVector(dirV, 4.4);
        camTarget.y += 0.9;
        lookTarget.copy(wp);
      } else {
        camTarget.copy(camHome);
        lookTarget.copy(lookHome);
      }
      camera.position.lerp(camTarget, 0.05);
      lookCur.lerp(lookTarget, 0.07);
      camera.lookAt(lookCur);

      /* tell the page which module is active */
      const active = focus >= 0 ? focus : hovered;
      if (active !== lastActive) {
        lastActive = active;
        activeCb.current?.(active >= 0 ? active : null);
      }

      renderer.render(scene, camera);
    };
    frame();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      disposables.forEach((d) => d.dispose && d.dispose());
      scene.traverse((obj) => {
        if (obj.material && obj.material.map) obj.material.map.dispose();
        if (obj.isSprite && obj.material) obj.material.dispose();
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === mount)
        mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="absolute inset-0" aria-hidden="true" />;
}

/* -------------------------------------------------------------------------- */
/*  Login page                                                                 */
/* -------------------------------------------------------------------------- */

export default function LoginPage() {
  const navigate = useNavigate();

  const [form, setForm] = useState({
    username: "",
    password: "",
    remember: false,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [activeModule, setActiveModule] = useState(null);

  // subtle 3D tilt on the form card
  const cardRef = useRef(null);
  const handleCardMove = (e) => {
    const el = cardRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - (r.left + r.width / 2)) / window.innerWidth;
    const py = (e.clientY - (r.top + r.height / 2)) / window.innerHeight;
    el.style.transform = `perspective(1200px) rotateY(${px * 10}deg) rotateX(${-py * 8}deg)`;
  };
  const handleCardLeave = () => {
    if (cardRef.current) {
      cardRef.current.style.transform =
        "perspective(1200px) rotateY(0deg) rotateX(0deg)";
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const trimmedEmail = form.username.trim();
    if (!trimmedEmail || !form.password) {
      setError("Please enter your employee ID / email and password.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      // Real API call to /platform/company/login via Cloudflare / Production
      await loginCompany({
        email: trimmedEmail,
        password: form.password,
      });

      toast.success("Login successful");

      // Redirect immediately to dashboard on successful login
      navigate("/dashboard", { replace: true });
    } catch (err) {
      toast.error(
        err.message ||
          "Invalid credentials or server connection failed. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      setError("");
      setGoogleLoading(true);
      await new Promise((resolve) => setTimeout(resolve, 800));
      console.log("Google login clicked");
    } catch {
      toast.error("Google sign-in failed. Please try again.");
    } finally {
      setGoogleLoading(false);
    }
  };

  // Triggers POST /tenant/password/forgot (email is fixed in AuthService)
  const handleForgotPassword = async (e) => {
    e.preventDefault();

    try {
      setError("");
      await forgotPassword();
      toast.success("Password reset email has been sent.");
    } catch (err) {
      toast.error(
        err.message || "Could not send reset email. Please try again.",
      );
    }
  };

  const inputClass =
    "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink placeholder:text-muted outline-none focus:border-brand focus:ring-4 focus:ring-brand/20";

  const active = activeModule !== null ? MODULES[activeModule] : null;

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Left branding panel (hidden on mobile) – the 3D scene fills it top to bottom */}
      <div className="relative hidden flex-1 overflow-hidden bg-gradient-to-br from-gray-200 via-gray-300 to-brand lg:flex">
        <EcosystemScene onActive={setActiveModule} />

        {/* Text sits on top of the scene; mouse events pass through to the 3D */}
        <div className="pointer-events-none relative z-10 flex flex-1 flex-col justify-between p-12">
          <div>
            <div className="flex items-center gap-3">
              <img src={LOGO_URL} alt="REBS logo" className="h-5 w-auto" />
            </div>

            <div className="mt-8 max-w-xs">
              {active ? (
                <>
                  <p className="text-base font-semibold text-black">
                    REBS {active.name}
                  </p>
                  <p className="text-sm text-black">{active.desc}</p>
                </>
              ) : (
                <>
                  <p className="text-base font-semibold text-black">
                    REBS Ecosystem
                  </p>
                  <p className="text-sm text-black">
                    HRMS, CRM and Accounts in one control panel.
                  </p>
                </>
              )}
            </div>
          </div>

          <div>
            <h2 className="text-4xl font-bold leading-tight">
              Manage your clients,
              <br />
              simply and smartly.
            </h2>
            <p className="mt-4 max-w-md">
              Track client activity, requests, billing and records in one secure
              admin place.
            </p>

            <p className="mt-8 text-sm text-black">
              © {new Date().getFullYear()} REBS. All rights reserved.
            </p>
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div
        className="relative flex flex-1 items-center justify-center p-6"
        onMouseMove={handleCardMove}
        onMouseLeave={handleCardLeave}
      >
        {/* Continues the left panel's gray + red edge and fades it out toward
            the right, so the two sides blend with no visible partition */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden bg-gradient-to-b from-gray-300 to-brand lg:block"
          style={{
            WebkitMaskImage:
              "linear-gradient(to right, #000 0%, rgba(0,0,0,0.55) 35%, rgba(0,0,0,0.18) 70%, transparent 100%)",
            maskImage:
              "linear-gradient(to right, #000 0%, rgba(0,0,0,0.55) 35%, rgba(0,0,0,0.18) 70%, transparent 100%)",
          }}
        />

        <form
          ref={cardRef}
          onSubmit={handleSubmit}
          noValidate
          style={{
            transition: "transform 0.15s ease-out",
            willChange: "transform",
          }}
          className="relative z-10 w-full max-w-sm rounded-xl border border-line bg-surface p-8 shadow-lg"
        >
          {/* Logo for mobile */}
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <img src={LOGO_URL} alt="REBS logo" className="h-12 w-auto" />
          </div>

          <h1 className="text-2xl font-semibold text-ink">Welcome back</h1>
          <p className="mb-6 mt-1 text-sm text-muted">
            Sign in to your account
          </p>

          {error && (
            <div className="mb-4 rounded-lg border border-brand/40 bg-brand/10 px-3 py-2 text-sm text-brand-hover">
              {error}
            </div>
          )}

          <label
            htmlFor="username"
            className="mb-1.5 block text-sm font-medium text-ink"
          >
            Email
          </label>
          <input
            id="username"
            name="username"
            type="email"
            autoComplete="username"
            placeholder="name@company.com"
            value={form.username}
            onChange={handleChange}
            className={`${inputClass} mb-4`}
          />

          <label
            htmlFor="password"
            className="mb-1.5 block text-sm font-medium text-ink"
          >
            Password
          </label>
          <div className="relative mb-4">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={form.password}
              onChange={handleChange}
              className={`${inputClass} pr-16`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium text-brand hover:text-brand-hover"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          <div className="mb-6 flex items-center justify-between text-sm">
            <label className="flex cursor-pointer items-center gap-2 text-ink">
              <input
                type="checkbox"
                name="remember"
                checked={form.remember}
                onChange={handleChange}
                className="h-4 w-4 cursor-pointer accent-black"
              />
              Remember me
            </label>
            <a
              href="#"
              onClick={handleForgotPassword}
              className="font-medium text-brand hover:text-brand-hover"
            >
              Forgot password?
            </a>
          </div>

          {/* Login button */}
          <button
            type="submit"
            disabled={loading || googleLoading}
            className="w-full rounded-lg bg-gradient-to-br from-gray-200 from-0% via-gray-300 via-5% to-brand to-30% py-2.5 font-semibold text-white shadow-sm transition hover:to-brand-hover disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading ? "Logging in..." : "Login"}
          </button>
          {/* Divider */}
          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-line" />
            <span className="h-px flex-1 bg-line" />
          </div>
        </form>
      </div>
    </div>
  );
}
