"use client"

/**
 * Voile décorative WebGL (Phase 4 — « L'atelier prend le large »).
 *
 * Maillage procédural d'une voile triangulaire, ondulée au vent par un
 * vertex shader, avec tissage et plis dans le fragment shader. Réaction
 * douce à la souris. Purement décorative (aria-hidden, pointer-events none).
 *
 * Garde-fous :
 * - WebGL brut, 0 dépendance (Three.js seul dépasserait le budget 200 ko gzip).
 * - Lazy : le canvas ne démarre que dans le viewport (IntersectionObserver).
 * - Fallback SVG (plan de voile en traits fins) si WebGL indisponible,
 *   mobile, ou prefers-reduced-motion.
 * - DPR plafonné à 1.5, pause hors viewport, aucun modèle externe.
 */

import { useEffect, useRef, useState } from "react"
import { decisionVoile3d, doitDessinerVoile3d } from "@/lib/voile3d"
import { PlanDeVoile } from "@/components/decor/plan-de-voile"

const VERT = `
attribute vec2 aPos;
attribute vec2 aUv;
uniform float uTemps;
uniform vec2 uSouris;
uniform float uForce;
varying vec2 vUv;
varying vec3 vNormale;
varying float vPlis;

// Hauteur de la toile en un point (u : guindant -> chute, v : bas -> haut).
float creux(vec2 uv) {
  float leech = smoothstep(0.0, 1.0, uv.x);
  float amp = mix(0.012, 0.22, leech);
  float onde = sin(uv.x * 6.2 + uTemps * 0.95) * 0.65
             + sin(uv.y * 4.4 - uTemps * 0.70) * 0.35;
  float z = onde * amp;
  // Creux (camber) : ventre parabolique, plus profond vers le bas de la chute.
  z += sin(3.14159 * clamp(uv.x, 0.0, 1.0)) * 0.20 * (1.0 - uv.y * 0.30);
  // Plis fins des laizes.
  z += sin(uv.x * 19.0 + uTemps * 0.35) * 0.010 * leech;
  // Coup de vent : la toile se creuse vers le pointeur.
  z += smoothstep(0.50, 0.0, distance(uv, uSouris)) * uForce * 0.12;
  return z;
}

void main() {
  vUv = aUv;
  float e = 0.012;
  float z = creux(aUv);
  float dzu = (creux(aUv + vec2(e, 0.0)) - creux(aUv - vec2(e, 0.0))) / (2.0 * e);
  float dzv = (creux(aUv + vec2(0.0, e)) - creux(aUv - vec2(0.0, e))) / (2.0 * e);
  float v = 1.0 - aUv.y;
  float largeur = 0.25 + 0.75 * v;
  // Tangentes de la surface -> normale réelle (éclairage par pli).
  vec3 tu = vec3(largeur, 0.0, dzu);
  vec3 tv = vec3(0.75 * aUv.x, 1.0, dzv);
  vec3 n = normalize(cross(tu, tv));

  vec3 p = vec3(aPos, z);
  // Caméra orbitale douce : le pointeur fait pivoter la voile.
  float yaw = (uSouris.x - 0.5) * 0.9 + sin(uTemps * 0.35) * 0.10;
  float pitch = (uSouris.y - 0.5) * 0.35;
  mat3 ry = mat3(cos(yaw), 0.0, -sin(yaw), 0.0, 1.0, 0.0, sin(yaw), 0.0, cos(yaw));
  mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cos(pitch), sin(pitch), 0.0, -sin(pitch), cos(pitch));
  p = rx * ry * p;
  vNormale = rx * ry * n;
  vPlis = z;
  vec2 cadre = (p.xy * vec2(1.55, 1.75) + vec2(0.0, 0.0)) * 3.0;
  gl_Position = vec4(cadre, -p.z * 0.4, 3.0 - p.z * 1.2);
}
`

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 uCouleur;
uniform vec3 uSignal;
uniform float uNuit;
uniform float uTemps;
varying vec2 vUv;
varying vec3 vNormale;
varying float vPlis;

float trait(float x, float largeur) {
  return smoothstep(largeur, 0.0, min(x, 1.0 - x));
}

void main() {
  vec3 n = normalize(vNormale);
  if (!gl_FrontFacing) n = -n;
  vec3 lumiere = normalize(vec3(-0.45, 0.70, 0.80));
  float diff = clamp(dot(n, lumiere), 0.0, 1.0);
  float rim = smoothstep(0.55, 0.95, 1.0 - clamp(n.z, 0.0, 1.0)) * 0.6;
  vec3 demi = normalize(lumiere + vec3(0.0, 0.0, 1.0));
  float spec = pow(clamp(dot(n, demi), 0.0, 1.0), 38.0);

  // Stratifié : fond sombre ou pâle selon le quart, dégradé du haut vers le bas.
  vec3 nuitHaut = vec3(0.020, 0.100, 0.130);
  vec3 nuitBas  = vec3(0.030, 0.230, 0.260);
  vec3 jourHaut = vec3(0.900, 0.960, 0.950);
  vec3 jourBas  = vec3(0.700, 0.880, 0.880);
  vec3 haut = mix(jourHaut, nuitHaut, uNuit);
  vec3 bas  = mix(jourBas, nuitBas, uNuit);
  vec3 base = mix(bas, haut, vUv.y);
  base *= mix(0.62, 1.12, diff);

  // Chemins de charge : fibres qui rayonnent depuis le point d'écoute.
  float ang = atan(vUv.y + 0.02, 1.04 - vUv.x);
  float fibres = trait(fract(ang * 15.0 / 3.14159), 0.07);
  // Laizes : coupes horizontales, une couture toutes les ~1/9 de hauteur.
  float laize = trait(fract(vUv.y * 9.0), 0.035);
  // Trame de la toile.
  float trame = sin(vUv.x * 260.0) * sin(vUv.y * 260.0) * 0.012;

  // Impulsion d'énergie qui parcourt les coutures vers la chute.
  float pouls = 0.5 + 0.5 * sin(vUv.x * 7.0 - vUv.y * 3.0 - uTemps * 1.6);
  float lueur = (fibres * 0.55 + laize * 0.75) * (0.35 + 0.65 * pouls);
  vec3 encre = mix(uCouleur * 0.85, uCouleur, uNuit);
  vec3 col = base + trame;
  col = mix(col, encre, clamp(lueur, 0.0, 1.0) * mix(0.55, 0.9, uNuit));
  col += encre * lueur * 0.18 * uNuit;
  // Reflet de toile laminée + liseré de lumière chaude sur la tranche.
  col += vec3(1.0) * spec * 0.45;
  col += uCouleur * rim * 0.10;

  // Chute et pied : fil d'insigne ambre cousu en pointillé.
  float chute = smoothstep(0.962, 0.982, vUv.x);
  float pied = smoothstep(0.045, 0.022, vUv.y);
  float point = step(0.45, fract(vUv.y * 46.0 + vUv.x * 46.0));
  col = mix(col, uSignal, clamp(chute + pied, 0.0, 1.0) * (0.55 + 0.35 * point));

  // Fondu des bords : la voile se détache du fond sans rectangle plat.
  float bord = smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.985, vUv.x)
             * smoothstep(0.0, 0.025, vUv.y) * smoothstep(1.0, 0.985, vUv.y);
  gl_FragColor = vec4(col * bord, bord);
}
`

function compiler(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    if (process.env.NODE_ENV !== "production") console.warn("[voile] shader :", gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function lireCouleur(variable: string, repli: string) {
  if (typeof window === "undefined") return repli
  const valeur = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
  return valeur || repli
}

function hexVersRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "")
  if (h.length !== 6) return [0.5, 0.4, 0.2]
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
  ]
}

/** Plan de voile coté — repli 2D : le même dessin que la planche d'accueil. */
export function VoilePlan({ className }: { className?: string }) {
  return <PlanDeVoile className={className} />
}

export function VoileDecor({ className, force = 1 }: { className?: string; force?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [fallback, setFallback] = useState(false)
  // Fondu de 400 ms : le formulaire est déjà peint quand la voile apparaît.
  const [pret, setPret] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    // Garde de capacité (section 8) : écran large, mouvement non réduit,
    // WebGL réellement disponible. La décision vit dans lib/voile3d.ts pour
    // être testable sans navigateur.
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true, depth: true })
    const capacite = decisionVoile3d({
      largeur: window.innerWidth,
      mouvementReduit: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      webgl: Boolean(gl),
    })
    if (!capacite.active || !gl) {
      setFallback(true)
      return
    }

    const vs = compiler(gl, gl.VERTEX_SHADER, VERT)
    const fs = compiler(gl, gl.FRAGMENT_SHADER, FRAG)
    if (!vs || !fs) {
      setFallback(true)
      return
    }
    const programme = gl.createProgram()
    if (!programme) {
      setFallback(true)
      return
    }
    gl.attachShader(programme, vs)
    gl.attachShader(programme, fs)
    gl.linkProgram(programme)
    if (!gl.getProgramParameter(programme, gl.LINK_STATUS)) {
      setFallback(true)
      return
    }
    gl.useProgram(programme)

    // Maillage procédural : voile triangulaire (guindant vertical, chute courbe).
    const SEG_X = 36
    const SEG_Y = 28
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    for (let j = 0; j <= SEG_Y; j++) {
      for (let i = 0; i <= SEG_X; i++) {
        const u = i / SEG_X
        const v = j / SEG_Y
        // Guindant à x=0, chute qui s'évase vers le bas (forme triangulaire).
        const largeur = 0.25 + 0.75 * v
        positions.push(-0.5 + u * largeur, 0.5 - v)
        uvs.push(u, 1 - v)
      }
    }
    for (let j = 0; j < SEG_Y; j++) {
      for (let i = 0; i < SEG_X; i++) {
        const a = j * (SEG_X + 1) + i
        const b = a + 1
        const c = a + SEG_X + 1
        const d = c + 1
        indices.push(a, b, c, b, d, c)
      }
    }
    const tamponPos = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, tamponPos)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW)
    const tamponUv = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, tamponUv)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uvs), gl.STATIC_DRAW)
    const tamponIdx = gl.createBuffer()
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tamponIdx)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW)

    const locPos = gl.getAttribLocation(programme, "aPos")
    const locUv = gl.getAttribLocation(programme, "aUv")
    gl.enableVertexAttribArray(locPos)
    gl.bindBuffer(gl.ARRAY_BUFFER, tamponPos)
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0)
    gl.enableVertexAttribArray(locUv)
    gl.bindBuffer(gl.ARRAY_BUFFER, tamponUv)
    gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, 0, 0)

    const locTemps = gl.getUniformLocation(programme, "uTemps")
    const locSouris = gl.getUniformLocation(programme, "uSouris")
    const locForce = gl.getUniformLocation(programme, "uForce")
    const locCouleur = gl.getUniformLocation(programme, "uCouleur")
    const locSignal = gl.getUniformLocation(programme, "uSignal")
    const locNuit = gl.getUniformLocation(programme, "uNuit")

    // Les couleurs suivent les jetons du quart en cours (jour / nuit).
    const appliquerPalette = () => {
      const [cr, cg, cb] = hexVersRgb(lireCouleur("--primary", "#00706a"))
      const [sr, sg, sb] = hexVersRgb(lireCouleur("--sx-signal", "#e59a1f"))
      gl.uniform3f(locCouleur, cr, cg, cb)
      gl.uniform3f(locSignal, sr, sg, sb)
      gl.uniform1f(locNuit, document.documentElement.classList.contains("dark") ? 1 : 0)
    }
    appliquerPalette()
    const veilleQuart = new MutationObserver(appliquerPalette)
    veilleQuart.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    gl.uniform1f(locForce, force)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)

    let souris: [number, number] = [0.5, 0.5]
    let sourisLissee: [number, number] = [0.5, 0.5]
    let raf = 0
    let dansVue = true
    let ongletVisible = !document.hidden
    let premiereImage = true
    let demarre = performance.now()
    let temps = 0

    const redimensionner = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const rect = canvas.getBoundingClientRect()
      canvas.width = Math.max(1, Math.floor(rect.width * dpr))
      canvas.height = Math.max(1, Math.floor(rect.height * dpr))
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
    redimensionner()
    window.addEventListener("resize", redimensionner)

    const surSouris = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect()
      souris = [
        Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
        Math.min(1, Math.max(0, 1 - (e.clientY - rect.top) / rect.height)),
      ]
    }
    window.addEventListener("mousemove", surSouris)

    // Le temps ne saute pas après une pause : on recale l'origine.
    const recalerOrigine = () => {
      demarre = performance.now() - temps * 1000
    }
    const observateur = new IntersectionObserver(
      ([entree]) => {
        dansVue = entree.isIntersecting
        if (dansVue) recalerOrigine()
      },
      { threshold: 0.05 },
    )
    observateur.observe(canvas)

    // Pause sur visibilitychange (section 8) : onglet caché = aucun dessin.
    const surVisibilite = () => {
      ongletVisible = !document.hidden
      if (ongletVisible) recalerOrigine()
    }
    document.addEventListener("visibilitychange", surVisibilite)

    const boucle = (maintenant: number) => {
      raf = requestAnimationFrame(boucle)
      if (!doitDessinerVoile3d({ active: true, dansVue, ongletVisible })) return
      temps = (maintenant - demarre) / 1000
      if (premiereImage) {
        premiereImage = false
        setPret(true)
      }
      gl.uniform1f(locTemps, temps)
      // Le pointeur est lissé : la voile pivote sans à-coup.
      sourisLissee = [
        sourisLissee[0] + (souris[0] - sourisLissee[0]) * 0.06,
        sourisLissee[1] + (souris[1] - sourisLissee[1]) * 0.06,
      ]
      gl.uniform2f(locSouris, sourisLissee[0], sourisLissee[1])
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0)
    }
    raf = requestAnimationFrame(boucle)

    return () => {
      cancelAnimationFrame(raf)
      observateur.disconnect()
      veilleQuart.disconnect()
      window.removeEventListener("resize", redimensionner)
      window.removeEventListener("mousemove", surSouris)
      document.removeEventListener("visibilitychange", surVisibilite)
      // Pas de loseContext() : en développement (StrictMode) l'effet est rejoué sur
      // le MÊME canvas, qui rendrait alors un contexte déjà perdu. Le canvas
      // démonté libère son contexte tout seul.
    }
  }, [force])

  if (fallback) {
    // Même encombrement que le canvas : aucun décalage de mise en page.
    return <VoilePlan className={className} />
  }
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`${className ?? ""} transition-opacity duration-[320ms] ${
        pret ? "opacity-100" : "opacity-0"
      }`}
    />
  )
}
