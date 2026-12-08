import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import * as THREE from "three";
import { LOGO_URL } from "../../services/AssetService";
import { loginCompany, forgotPassword } from "../../services/AuthService";

/* -------------------------------------------------------------------------- */
/*  REBS Ecosystem – minimal 3D org chart                                      */
/*  A "REBS" hub connected to three services: HRMS, CRM and Accounts.          */
/*  Clean white cards, flat vector icons, thin connector lines.                */
/*                                                                             */
/*  Hover a card = it lifts toward you, tilts to the cursor and its icon       */
/*  animates. Click a card = camera flies to it. Click empty space = every     */
/*  card hops. Drag = gently rotate the whole chart.                           */
/*                                                                             */
/*  Typography: Nebula only ships a regular weight, so every text on this      */
/*  page uses weight 400 (no bold / semibold / medium).                        */
/* -------------------------------------------------------------------------- */

const BRAND = "#d13843"; // REBS theme red
const INK = "#111111";

// Nebula (regular only). Orbitron 400 is the fallback if Nebula isn't loaded.
const FONT = '"Nebula", "Orbitron", "Michroma", system-ui, sans-serif';
const FONT_HREF =
  "https://fonts.googleapis.com/css2?family=Orbitron:wght@400&display=swap";

// If you own Nebula, point this at your font file, e.g. "/fonts/Nebula-Regular.woff2".
// Leave empty to use only the Orbitron fallback.
const NEBULA_URL = "";

const MODULES = [
  { name: "HRMS", desc: "Employees, attendance, leave and payroll." },
  { name: "CRM", desc: "Clients, leads, requests and follow-ups." },
  { name: "Accounts", desc: "Billing, invoices, payments and records." },
];

/* ---------- helpers ---------- */

// Loads the fallback stylesheet (and the Nebula @font-face, if a URL is set) once.
function ensureNebulaFont() {
  if (typeof document === "undefined") return;
  if (document.getElementById("rebs-nebula-font")) return;

  const link = document.createElement("link");
  link.id = "rebs-nebula-font";
  link.rel = "stylesheet";
  link.href = FONT_HREF;
  document.head.appendChild(link);

  if (NEBULA_URL) {
    const style = document.createElement("style");
    style.id = "rebs-nebula-face";
    style.textContent = `@font-face{font-family:"Nebula";src:url("${NEBULA_URL}") format("woff2");font-weight:400;font-style:normal;font-display:swap;}`;
    document.head.appendChild(style);
  }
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
  ensureNebulaFont();

  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 96;

  const draw = () => {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = `400 34px ${FONT}`;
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
  };
  draw();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  // redraw once the font is actually available
  document.fonts?.load(`400 34px ${FONT}`).then(() => {
    draw();
    tex.needsUpdate = true;
  });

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

// soft ground shadow under each floating card
function makeShadowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(17,17,17,0.38)");
  g.addColorStop(0.5, "rgba(17,17,17,0.14)");
  g.addColorStop(1, "rgba(17,17,17,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function roundedRectShape(w, h, r) {
  const x = -w / 2;
  const y = -h / 2;
  const s = new THREE.Shape();
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// Draws wide, spaced "Nebula"-style text (regular weight) onto a canvas.
function drawNebulaText(canvas, text) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  ctx.font = `400 170px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  // manual letter-spacing (works in every browser)
  const spacing = 22;
  const widths = [...text].map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (text.length - 1);
  let x = (W - total) / 2;
  const y = H / 2 + 6;

  // pure flat black: no gradient, glow or outline
  ctx.fillStyle = "#000000";
  ctx.shadowBlur = 0;
  ctx.shadowColor = "transparent";

  [...text].forEach((ch, i) => {
    ctx.fillText(ch, x, y);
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
  document.fonts?.load(`400 170px ${FONT}`).then(() => {
    drawNebulaText(canvas, text);
    tex.needsUpdate = true;
  });

  return sprite;
}

/* ---------- 3D scene component ---------- */

function EcosystemScene() {
  const mountRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const brand = new THREE.Color(BRAND);
    const ink = new THREE.Color(INK);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    const camHome = new THREE.Vector3(0, 1.2, 13);
    // the chart sits in the upper part of the panel; text lives below it
    const lookHome = new THREE.Vector3(0, -0.35, 0);
    camera.position.copy(camHome);
    const lookCur = lookHome.clone();
    camera.lookAt(lookCur);

    /* lights: ambient + key + a soft light that follows the mouse */
    scene.add(new THREE.AmbientLight(0xffffff, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 1.3);
    key.position.set(4, 7, 8);
    scene.add(key);
    const mouseLight = new THREE.PointLight(0xfff1f2, 0, 14, 1.4);
    scene.add(mouseLight);

    const root = new THREE.Group();
    scene.add(root);

    const disposables = [];
    const track = (o) => {
      disposables.push(o);
      return o;
    };

    /* materials: flat (unlit) for the vector look, standard for the 3D bodies */
    const flat = (color, opacity = 1) =>
      track(
        new THREE.MeshBasicMaterial({
          color,
          transparent: opacity < 1,
          opacity,
          side: THREE.DoubleSide,
        }),
      );
    const inkFlat = flat(ink);
    const inkSoft = flat(ink, 0.35);
    const brandFlat = flat(brand);
    const grayFlat = flat(0xd9d9d9);
    const spineMat = flat(ink, 0.32);
    const redMat = track(
      new THREE.MeshStandardMaterial({
        color: brand,
        roughness: 0.35,
        metalness: 0.2,
        emissive: brand,
        emissiveIntensity: 0.25,
      }),
    );

    /* tiny shape helpers (all share unit geometries and are scaled) */
    const unitPlane = track(new THREE.PlaneGeometry(1, 1));
    const unitDisc = track(new THREE.CircleGeometry(1, 48));
    const unitHalf = track(new THREE.CircleGeometry(1, 48, 0, Math.PI));
    const bar = (mat, w, h, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(unitPlane, mat);
      m.scale.set(w, h, 1);
      m.position.set(x, y, z);
      return m;
    };
    const disc = (mat, r, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(unitDisc, mat);
      m.scale.set(r, r, 1);
      m.position.set(x, y, z);
      return m;
    };
    const half = (mat, r, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(unitHalf, mat);
      m.scale.set(r, r, 1);
      m.position.set(x, y, z);
      return m;
    };
    const ringMesh = (
      mat,
      r,
      w,
      x = 0,
      y = 0,
      z = 0,
      start = 0,
      len = Math.PI * 2,
    ) => {
      const m = new THREE.Mesh(
        track(new THREE.RingGeometry(r - w, r, 64, 1, start, len)),
        mat,
      );
      m.position.set(x, y, z);
      return m;
    };

    /* ---- layout ---- */
    const CARD_W = 1.4;
    const CARD_H = 1.8;
    const SPACING = 1.9;
    const CARD_Y = -0.6;
    const BUS_Y = 0.7;
    const HUB_Y = 2.3;
    const FLOOR_Y = -1.72;
    const ICON_Z = 0.075;

    /* ---- hub: red REBS disc ---- */
    const hub = new THREE.Group();
    hub.position.set(0, HUB_Y, 0);
    root.add(hub);

    const hubDisc = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.9, 0.9, 0.14, 64)),
      redMat,
    );
    hubDisc.rotation.x = Math.PI / 2;
    hub.add(hubDisc);
    hub.add(ringMesh(flat(ink, 0.28), 1.08, 0.014, 0, 0, -0.02));
    hub.add(ringMesh(flat(brand, 0.55), 1.2, 0.01, 0, 0, -0.03));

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
    glow.scale.set(5.8, 5.8, 1);
    glow.position.z = -0.3;
    glow.renderOrder = -1;
    hub.add(glow);

    // "REBS" in Nebula-style lettering, inside the red circle
    const coreLabel = makeNebulaLabel("REBS");
    coreLabel.userData.base = [2.0, 0.67];
    coreLabel.scale.set(2.0, 0.67, 1);
    coreLabel.position.set(0, 0, 0.14);
    hub.add(coreLabel);

    /* ---- org-chart connectors: hub -> bus -> cards ---- */
    const spineStart = HUB_Y - 1.2;
    root.add(
      bar(
        spineMat,
        0.014,
        spineStart - BUS_Y,
        0,
        (spineStart + BUS_Y) / 2,
        -0.01,
      ),
    );
    root.add(
      bar(spineMat, SPACING * (MODULES.length - 1), 0.014, 0, BUS_Y, -0.01),
    );
    root.add(disc(brandFlat, 0.04, 0, BUS_Y, 0));

    /* ---- icon builders: flat vector icons drawn on the card face ---- */

    // HRMS – flat team of people
    const buildHRMS = () => {
      const g = new THREE.Group();
      g.position.y = -0.1;
      g.add(bar(inkSoft, 1.1, 0.02, 0, 0.06, -0.002));

      // side people (outlined)
      const side = (x) => {
        const p = new THREE.Group();
        p.position.x = x;
        p.add(
          ringMesh(inkFlat, 0.2, 0.02, 0, 0.06, 0, 0, Math.PI),
          ringMesh(inkFlat, 0.1, 0.02, 0, 0.38),
        );
        g.add(p);
        return p;
      };
      const left = side(-0.45);
      const right = side(0.45);

      // centre person (filled)
      const centre = new THREE.Group();
      centre.position.z = 0.004;
      centre.add(half(brandFlat, 0.28, 0, 0.06), disc(brandFlat, 0.14, 0, 0.5));
      g.add(centre);

      return {
        group: g,
        update: (t, lc) => {
          centre.position.y = Math.sin(t * 2) * 0.012 + lc * 0.06;
          left.position.y = lc * 0.04 + Math.sin(t * 1.7 + 1) * 0.01;
          right.position.y = lc * 0.04 + Math.sin(t * 1.7 + 2) * 0.01;
          left.position.x = -0.45 - lc * 0.03;
          right.position.x = 0.45 + lc * 0.03;
        },
      };
    };

    // CRM – flat relationship network
    const buildCRM = () => {
      const g = new THREE.Group();
      const net = new THREE.Group();
      net.position.set(0, 0.24, 0);
      const R = 0.4;
      const N = 5;
      const nodes = [];
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2 + Math.PI / 2;
        const nx = Math.cos(a) * R;
        const ny = Math.sin(a) * R;
        const a2 = ((k + 1) / N) * Math.PI * 2 + Math.PI / 2;
        const x2 = Math.cos(a2) * R;
        const y2 = Math.sin(a2) * R;

        const spoke = bar(inkSoft, R, 0.016, nx / 2, ny / 2, -0.001);
        spoke.rotation.z = a;
        const chord = bar(
          inkSoft,
          Math.hypot(x2 - nx, y2 - ny),
          0.012,
          (nx + x2) / 2,
          (ny + y2) / 2,
          -0.002,
        );
        chord.rotation.z = Math.atan2(y2 - ny, x2 - nx);
        const node = disc(k % 2 ? inkFlat : brandFlat, 0.06, nx, ny, 0.002);
        net.add(spoke, chord, node);
        nodes.push(node);
      }
      const hubDot = disc(brandFlat, 0.1, 0, 0, 0.003);
      net.add(hubDot, ringMesh(brandFlat, 0.16, 0.012, 0, 0, 0.003));
      g.add(net);
      return {
        group: g,
        update: (t, lc) => {
          net.rotation.z = t * (0.25 + lc * 1.2);
          hubDot.scale.setScalar(0.1 * (1 + Math.sin(t * 3) * 0.1 + lc * 0.25));
          nodes.forEach((n, i) =>
            n.scale.setScalar(0.06 * (1 + Math.sin(t * 2 + i) * 0.15)),
          );
        },
      };
    };

    // Accounts – bars + coin
    const buildAccounts = () => {
      const g = new THREE.Group();
      const baseY = -0.18;
      g.add(bar(inkFlat, 0.95, 0.03, 0, baseY));
      const hs = [0.34, 0.52, 0.7];
      const xs = [-0.32, -0.1, 0.12];
      const mats = [inkFlat, inkFlat, brandFlat];
      const bars = hs.map((h, i) => {
        const b = bar(mats[i], 0.15, 1, xs[i], baseY + 0.015);
        g.add(b);
        return b;
      });
      const coin = new THREE.Group();
      coin.add(ringMesh(inkFlat, 0.17, 0.025), disc(brandFlat, 0.09));
      g.add(coin);
      return {
        group: g,
        update: (t, lc) => {
          bars.forEach((b, i) => {
            const h = hs[i] * (0.92 + 0.1 * Math.sin(t * 1.6 + i * 1.2));
            const hh = h + lc * 0.08 * (i + 1);
            b.scale.y = hh;
            b.position.y = baseY + 0.015 + hh / 2;
          });
          coin.position.set(0.42, 0.4 + Math.sin(t * 2) * 0.02 + lc * 0.08, 0);
        },
      };
    };

    const iconBuilders = [buildHRMS, buildCRM, buildAccounts];

    /* ---- cards ---- */
    const bodies = [];
    const cardGeo = track(
      new THREE.ExtrudeGeometry(
        roundedRectShape(CARD_W - 0.04, CARD_H - 0.04, 0.16),
        {
          depth: 0.1,
          bevelEnabled: true,
          bevelThickness: 0.02,
          bevelSize: 0.02,
          bevelSegments: 3,
          curveSegments: 12,
        },
      ),
    );
    cardGeo.center();
    const shadowTex = track(makeShadowTexture());
    const shadowGeo = track(new THREE.PlaneGeometry(1.9, 0.75));
    const pulseGlowMat = track(
      new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      }),
    );

    const cards = MODULES.map((info, index) => {
      const x = (index - (MODULES.length - 1) / 2) * SPACING;

      const node = new THREE.Group();
      node.position.set(x, CARD_Y, 0);
      root.add(node);
      const floater = new THREE.Group();
      node.add(floater);

      const cardMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.4,
          metalness: 0.05,
          emissive: brand,
          emissiveIntensity: 0,
        }),
      );
      floater.add(new THREE.Mesh(cardGeo, cardMat));

      // accent strip + placeholder text lines
      floater.add(bar(brandFlat, 0.3, 0.045, -0.4, 0.76, ICON_Z));
      floater.add(bar(grayFlat, 0.8, 0.05, 0, -0.5, ICON_Z));
      floater.add(bar(grayFlat, 0.5, 0.05, -0.15, -0.65, ICON_Z));

      const icon = iconBuilders[index]();
      icon.group.position.z = ICON_Z;
      floater.add(icon.group);

      const label = makeLabel(info.name, { scale: 0.9 });
      label.position.set(0, -1.18, 0.1);
      floater.add(label);

      const hit = new THREE.Mesh(
        track(new THREE.BoxGeometry(1.5, 2.0, 0.6)),
        track(new THREE.MeshBasicMaterial({ visible: false })),
      );
      hit.userData.index = index;
      floater.add(hit);
      bodies.push(hit);

      // soft ground shadow (stays on the floor while the card lifts)
      const shadowMat = track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
        }),
      );
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(x, FLOOR_Y, 0);
      root.add(shadow);

      // connector: bus -> card top (stretches as the card lifts)
      const drop = bar(spineMat, 0.014, 1, x, 0, -0.01);
      root.add(drop);
      root.add(disc(brandFlat, 0.035, x, BUS_Y, 0));

      // data pulses travelling hub -> card
      const pulses = [0, 0.5].map((offset, k) => {
        const p = new THREE.Mesh(
          track(new THREE.CircleGeometry(k === 0 ? 0.055 : 0.035, 24)),
          k === 0 ? brandFlat : inkFlat,
        );
        if (k === 0) {
          const halo = new THREE.Sprite(pulseGlowMat);
          halo.scale.set(0.5, 0.5, 1);
          p.add(halo);
        }
        root.add(p);
        return { mesh: p, offset };
      });

      return {
        info,
        x,
        node,
        floater,
        cardMat,
        icon,
        label,
        shadow,
        shadowMat,
        drop,
        pulses,
        hover: 0,
        bump: 0,
        lift: 0,
        liftV: 0,
      };
    });

    const setPulse = (mesh, u, x, topY) => {
      const hubB = HUB_Y - 0.9;
      const l1 = hubB - BUS_Y;
      const l2 = Math.abs(x);
      const l3 = Math.max(0.02, BUS_Y - topY);
      const d = u * (l1 + l2 + l3);
      if (d < l1) mesh.position.set(0, hubB - d, 0.02);
      else if (d < l1 + l2)
        mesh.position.set(Math.sign(x) * (d - l1), BUS_Y, 0.02);
      else mesh.position.set(x, BUS_Y - (d - l1 - l2), 0.02);
    };

    /* ---- sizing ---- */
    const resize = () => {
      const w = mount.clientWidth || 1;
      const h = mount.clientHeight || 1;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // fit the whole chart horizontally, never closer than the vertical fit
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const fitW = 4.6 / (tanHalf * camera.aspect);
      camHome.z = THREE.MathUtils.clamp(Math.max(fitW, 14), 14, 34);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    /* ---- pointer: parallax, hover, drag-to-rotate, click ---- */
    const pointer = { x: 0, y: 0 };
    const ndc = new THREE.Vector2(9, 9);
    const ray = new THREE.Raycaster();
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
        vel = dx * 0.005;
        spinY = THREE.MathUtils.clamp(spinY + vel, -0.8, 0.8);
        tiltX = THREE.MathUtils.clamp(tiltX + dy * 0.003, -0.3, 0.3);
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
          cards[hovered].bump = 1;
          cards[hovered].liftV += 4;
        } else {
          // click in empty space: every card hops
          focus = -1;
          cards.forEach((m, i) => {
            m.liftV += 3.5 + i * 0.7;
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
    const wp = new THREE.Vector3();
    const dirV = new THREE.Vector3();
    const camTarget = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(clock.getDelta(), 0.033);
      real += dt;
      if (!reduceMotion) elapsed += dt;
      const t = elapsed;
      const motion = reduceMotion ? 0 : 1;

      /* intro */
      const ip = reduceMotion ? 1 : Math.min(1, real / 1.6);
      const ease = 1 - Math.pow(1 - ip, 3);
      root.scale.setScalar(0.5 + 0.5 * ease);

      /* rotation: drag + inertia (eases back to centre) + parallax */
      if (!dragging) {
        spinY = THREE.MathUtils.clamp(spinY + vel, -0.8, 0.8);
        vel *= 0.95;
        spinY += (0 - spinY) * 0.015;
        tiltX += (0 - tiltX) * 0.03;
      }
      const par = focus >= 0 ? 0.06 : 0.22;
      const targetY = spinY + pointer.x * par + (1 - ease) * 1.2;
      root.rotation.y += (targetY - root.rotation.y) * 0.08;
      root.rotation.x +=
        (tiltX + pointer.y * 0.1 * (focus >= 0 ? 0.3 : 1) - root.rotation.x) *
        0.06;

      /* hub */
      hub.position.y = HUB_Y + Math.sin(t * 1.1) * 0.05;
      hub.rotation.y += (pointer.x * 0.35 - hub.rotation.y) * 0.05;
      hub.rotation.x += (pointer.y * 0.2 - hub.rotation.x) * 0.05;
      const beat = 1 + Math.sin(t * 2.2) * 0.025;
      hubDisc.scale.setScalar(beat);
      coreLabel.scale.set(
        coreLabel.userData.base[0] * beat,
        coreLabel.userData.base[1] * beat,
        1,
      );
      glow.material.opacity = 0.8 + Math.sin(t * 2.2) * 0.1;

      /* hover detection */
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects(bodies, false);
      hovered = hits.length && !dragging ? hits[0].object.userData.index : -1;
      mount.style.cursor = dragging
        ? "grabbing"
        : hovered >= 0
          ? "pointer"
          : "grab";

      // cursor light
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

      /* cards */
      cards.forEach((m, i) => {
        // spring-driven lift: a little overshoot, then it floats
        const target = hovered === i || focus === i ? 1 : 0;
        m.liftV += ((target - m.lift) * 55 - m.liftV * 6.5) * dt;
        m.lift += m.liftV * dt;
        const lift = m.lift;
        const lc = THREE.MathUtils.clamp(lift, 0, 1);

        m.hover += (target - m.hover) * 0.14;
        m.bump *= 0.92;

        m.floater.position.set(
          0,
          Math.sin(t * 1.1 + i * 1.7) * 0.06 + lift * 0.28,
          lift * 0.6,
        );
        m.floater.rotation.y =
          Math.sin(t * 0.6 + i) * 0.04 * motion + pointer.x * 0.28 * lc;
        m.floater.rotation.x = pointer.y * 0.16 * lc;
        m.floater.scale.setScalar(1 + m.hover * 0.05 + m.bump * 0.1);

        m.cardMat.emissiveIntensity = m.hover * 0.1;

        // shadow stays down and shrinks as the card rises
        m.shadow.scale.setScalar(1 - 0.3 * lc);
        m.shadowMat.opacity = 1 - 0.5 * lc;

        const [bw, bh] = m.label.userData.base;
        const ls = 1 + m.hover * 0.12;
        m.label.scale.set(bw * ls, bh * ls, 1);

        m.icon.update(t, lc);

        // connector follows the lifted card
        const topY =
          CARD_Y + m.floater.position.y + (CARD_H / 2) * m.floater.scale.x;
        const len = Math.max(0.02, BUS_Y - topY);
        m.drop.scale.y = len;
        m.drop.position.y = BUS_Y - len / 2;

        m.pulses.forEach(({ mesh, offset }) => {
          const u = (t * (0.22 + m.hover * 0.4) + offset + i * 0.17) % 1;
          setPulse(mesh, u, m.x, topY);
        });
      });

      /* camera: home view, or fly to the focused card */
      if (focus >= 0) {
        cards[focus].floater.getWorldPosition(wp);
        camTarget.set(wp.x * 0.85, wp.y + 0.4, wp.z + 4.8);
        lookTarget.copy(wp);
      } else {
        camTarget.copy(camHome);
        lookTarget.copy(lookHome);
      }
      camera.position.lerp(camTarget, 0.05);
      lookCur.lerp(lookTarget, 0.07);
      camera.lookAt(lookCur);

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
/*  Minimal HRMS vector decor – thin line icons for the right panel            */
/*  (calendar = leave, clock = attendance, team = people, ID badge = profile,  */
/*  bars = payroll / reports). Pure inline SVG, no images, scales crisply.     */
/* -------------------------------------------------------------------------- */

const svgProps = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
};

function HrmsVectorDecor() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 hidden overflow-hidden text-gray-500 lg:block"
    >
      {/* faint dot grid */}
      <div
        className="absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            "radial-gradient(circle, currentColor 1px, transparent 1.2px)",
          backgroundSize: "24px 24px",
          WebkitMaskImage:
            "radial-gradient(ellipse at 70% 50%, #000 0%, transparent 75%)",
          maskImage:
            "radial-gradient(ellipse at 70% 50%, #000 0%, transparent 75%)",
        }}
      />

      {/* clock – attendance */}
      <svg
        viewBox="0 0 100 100"
        {...svgProps}
        className="absolute left-[16%] top-14 w-14 opacity-50"
      >
        <circle cx="50" cy="50" r="36" />
        <path d="M50 18v4M50 78v4M18 50h4M78 50h4" />
        <path d="M50 29v21l14 8" />
        <circle cx="50" cy="50" r="2.5" fill="currentColor" stroke="none" />
        <g className="text-brand">
          <path d="M50 29v21" />
        </g>
      </svg>

      {/* calendar – leave */}
      <svg
        viewBox="0 0 120 120"
        {...svgProps}
        className="absolute right-10 top-10 w-24 opacity-50"
      >
        <rect x="14" y="24" width="92" height="82" rx="12" />
        <path d="M14 48h92M40 14v18M80 14v18" />
        <g fill="currentColor" stroke="none">
          <circle cx="38" cy="66" r="2.5" />
          <circle cx="60" cy="66" r="2.5" />
          <circle cx="82" cy="66" r="2.5" />
          <circle cx="38" cy="86" r="2.5" />
          <circle cx="82" cy="86" r="2.5" />
        </g>
        <g className="text-brand">
          <circle cx="60" cy="86" r="7" />
        </g>
      </svg>

      {/* bar chart – payroll / reports */}
      <svg
        viewBox="0 0 100 80"
        {...svgProps}
        className="absolute right-6 top-[46%] w-16 opacity-45"
      >
        <path d="M8 70h84" />
        <rect x="20" y="44" width="12" height="26" rx="3" />
        <rect x="44" y="28" width="12" height="42" rx="3" />
        <g className="text-brand">
          <rect x="68" y="12" width="12" height="58" rx="3" />
        </g>
      </svg>

      {/* ID badge – employee profile */}
      <svg
        viewBox="0 0 120 150"
        {...svgProps}
        className="absolute bottom-10 left-[10%] w-20 opacity-50"
      >
        <rect x="16" y="22" width="88" height="112" rx="12" />
        <rect x="46" y="10" width="28" height="14" rx="7" />
        <circle cx="60" cy="56" r="14" />
        <path d="M34 98c3-15 14-23 26-23s23 8 26 23" />
        <path d="M42 114h36M50 124h20" />
      </svg>

      {/* team – people */}
      <svg
        viewBox="0 0 160 100"
        {...svgProps}
        className="absolute bottom-8 right-10 w-36 opacity-50"
      >
        <circle cx="34" cy="44" r="10" />
        <path d="M14 88c1-14 9-22 20-22" />
        <circle cx="126" cy="44" r="10" />
        <path d="M146 88c-1-14-9-22-20-22" />
        <g className="text-brand">
          <circle cx="80" cy="34" r="14" />
          <path d="M52 90c2-20 13-30 28-30s26 10 28 30" />
        </g>
      </svg>

      {/* tiny accents */}
      <svg
        viewBox="0 0 24 24"
        {...svgProps}
        className="absolute left-[34%] top-28 w-3 opacity-50 text-brand"
      >
        <path d="M12 4v16M4 12h16" />
      </svg>
      <svg
        viewBox="0 0 24 24"
        {...svgProps}
        className="absolute bottom-[22%] right-[30%] w-3 opacity-50"
      >
        <path d="M12 4v16M4 12h16" />
      </svg>
      <svg
        viewBox="0 0 24 24"
        {...svgProps}
        className="absolute right-[26%] top-24 w-2.5 opacity-50"
      >
        <circle cx="12" cy="12" r="8" />
      </svg>
      <svg
        viewBox="0 0 24 24"
        {...svgProps}
        className="absolute bottom-24 left-[30%] w-2.5 opacity-50 text-brand"
      >
        <circle cx="12" cy="12" r="8" />
      </svg>
    </div>
  );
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

  // make sure the Nebula / fallback font is loaded for the page text too
  useEffect(() => {
    ensureNebulaFont();
  }, []);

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
    "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm font-normal text-ink placeholder:text-muted outline-none focus:border-brand focus:ring-4 focus:ring-brand/20";

  return (
    <div
      className="flex min-h-screen bg-canvas font-normal"
      style={{ fontFamily: FONT }}
    >
      {/* Left branding panel (hidden on mobile) – the 3D scene fills it top to bottom */}
      <div className="relative hidden flex-1 overflow-hidden bg-gradient-to-br from-gray-200 via-gray-300 to-brand lg:flex">
        <EcosystemScene />

        {/* Text sits on top of the scene; mouse events pass through to the 3D */}
        <div className="pointer-events-none relative z-10 flex flex-1 flex-col justify-between p-12">
          <div>
            <div className="flex items-center gap-3">
              <img src={LOGO_URL} alt="REBS logo" className="h-5 w-auto" />
            </div>
          </div>

          <div>
            <h2 className="text-4xl font-normal leading-tight">
              Manage your clients,
              <br />
              simply and smartly.
            </h2>
            <p className="mt-4 max-w-md font-normal">
              Track client activity, requests, billing and records in one secure
              admin place.
            </p>

            <p className="mt-8 text-sm font-normal text-black">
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
        {/* soft gray wash: lingers further into the right area */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-gray-300 via-gray-200/70 to-transparent lg:block"
        />
        {/* red edge: same colors as the left panel's edge, fades out quickly
            so the gray takes over */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden bg-gradient-to-b from-gray-300 to-brand lg:block"
          style={{
            WebkitMaskImage:
              "linear-gradient(to right, #000 0%, rgba(0,0,0,0.08) 8%, rgba(0,0,0,0.02) 20%, transparent 34%)",
            maskImage:
              "linear-gradient(to right, #000 0%, rgba(0,0,0,0.08) 8%, rgba(0,0,0,0.02) 20%, transparent 34%)",
          }}
        />

        {/* minimal HRMS line-art, sits behind the form card */}
        <HrmsVectorDecor />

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

          <h1 className="text-2xl font-normal text-ink">Welcome back</h1>
          <p className="mb-6 mt-1 text-sm font-normal text-muted">
            Sign in to your account
          </p>

          {error && (
            <div className="mb-4 rounded-lg border border-brand/40 bg-brand/10 px-3 py-2 text-sm font-normal text-brand-hover">
              {error}
            </div>
          )}

          <label
            htmlFor="username"
            className="mb-1.5 block text-sm font-normal text-ink"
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
            className="mb-1.5 block text-sm font-normal text-ink"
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
              className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-normal text-brand hover:text-brand-hover"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          <div className="mb-6 flex items-center justify-between text-sm font-normal">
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
              className="font-normal text-brand hover:text-brand-hover"
            >
              Forgot password?
            </a>
          </div>

          {/* Login button */}
          <button
            type="submit"
            disabled={loading || googleLoading}
            className="w-full rounded-lg bg-gradient-to-br from-gray-200 from-0% via-gray-300 via-5% to-brand to-30% py-2.5 font-normal text-white shadow-sm transition hover:to-brand-hover disabled:cursor-not-allowed disabled:opacity-70"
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
