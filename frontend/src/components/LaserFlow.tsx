import { useEffect, useRef, type RefObject } from 'react';

export interface LaserFlowProps {
  className?: string;
  isDark?: boolean;
  surfaceRef?: RefObject<HTMLElement | null>;
  beamPosition?: number;
  color?: string;
  intensity?: number;
  flare?: number;
  spread?: number;
  spill?: number;
  fog?: number;
  dust?: number;
  revealImage?: string;
  revealRadius?: number;
  revealOpacity?: number;
  beamWidth?: number;
  streaks?: number;
  dots?: number;
  pulse?: number;
  speed?: number;
  seed?: number;
  mouseInteraction?: boolean;
  intro?: boolean;
}

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [r, g, b];
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return [0.22, 0.28, 1.0];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Volumetric WebGL2 LaserFlow shader matching ReactBits LaserFlow parameters:
// smooth Gaussian core, volumetric fog/mist, soft floor spill (no hard polygon shape),
// vertical streaks, drifting dust motes, and optional mouse-driven surface spill.
const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform vec2 u_res;
uniform float u_time;
uniform float u_intro;
uniform vec3 u_color;
uniform float u_beamX;
uniform float u_floorY;
uniform float u_intensity;
uniform float u_flare;
uniform float u_spread;
uniform float u_spill;
uniform float u_fog;
uniform float u_dust;
uniform float u_beamWidth;
uniform float u_streaks;
uniform float u_dots;
uniform float u_pulse;
uniform float u_speed;
uniform float u_seed;
uniform vec2 u_mouse;
uniform float u_isDark;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031 + u_seed * 0.017);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.02;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y); // y=0 top, y=1 bottom
  float aspect = u_res.x / max(1.0, u_res.y);
  float t = u_time * u_speed;

  // Gentle beam position + optional subtle mouse pull
  float bx = u_beamX + (u_mouse.x - 0.5) * 0.035;
  float dx = (uv.x - bx) * aspect;
  float absDx = abs(dx);

  // Distance above floor horizon (0 at floorY, positive upward)
  float dyFloor = max(0.0, u_floorY - uv.y);
  float belowFloor = max(0.0, uv.y - u_floorY);

  // Intro sweep from top to floor
  float beamReveal = smoothstep(uv.y - 0.08, uv.y + 0.02, u_intro * 1.15);

  // Pulse modulation
  float pulseWave = 1.0 + 0.14 * u_pulse * sin(t * 2.4 - uv.y * 6.0);

  // 1. Volumetric Fog & Mist around the column
  float fogNoise = fbm(vec2(dx * 3.2, uv.y * 2.4 - t * 0.28));
  float fogNoise2 = fbm(vec2(dx * 5.8 - t * 0.12, uv.y * 4.5 - t * 0.45));
  float mistEnvelope = exp(-absDx * (3.2 / max(0.3, u_spread))) * (0.45 + 0.55 * fogNoise);
  float wisps = exp(-absDx * 5.5) * smoothstep(0.35, 0.82, fogNoise2) * (0.35 + u_fog * 1.4);

  // 2. Crisp Laser Core + Electric Halo
  float wScale = max(0.4, u_beamWidth);
  float coreSigma = 0.0055 * wScale;
  float haloSigma = 0.032 * wScale * (0.85 + 0.25 * u_spread);

  // Flare widens naturally near floor impact
  float impactProximity = exp(-dyFloor * 6.5);
  float impactWiden = 1.0 + impactProximity * 0.9 * u_flare;

  float core = exp(-(dx * dx) / (2.0 * coreSigma * coreSigma * impactWiden));
  float halo = exp(-(dx * dx) / (2.0 * haloSigma * haloSigma * (1.0 + impactProximity * 1.4)));

  // 3. Vertical Streaks inside beam
  float streakNoise = noise(vec2(dx * 95.0, uv.y * 3.0 - t * 1.8));
  float streakMask = exp(-absDx * 14.0) * smoothstep(0.55, 0.95, streakNoise) * u_streaks * 0.45;

  // 4. Smooth Gaussian Floor Flare & Horizontal Spill (spreads cleanly along bottom dock edge)
  float floorBand = exp(-dyFloor * 18.0) * exp(-belowFloor * 26.0);
  float horizSpread = exp(-(dx * dx) / (0.28 * max(0.3, u_spread) * max(0.3, u_flare)));
  float floorGlow = floorBand * horizSpread * 1.55 * u_flare;

  float wideSpillBand = exp(-dyFloor * 7.5) * exp(-belowFloor * 14.0);
  float wideSpill = wideSpillBand * exp(-(dx * dx) / (0.85 * max(0.4, u_spread))) * 0.62 * u_spill;

  // Concentrated impact hotspot right where beam meets floorY
  float impactSpot = exp(-((dx * dx) / 0.0045 + (dyFloor * dyFloor) / 0.0024)) * exp(-belowFloor * 38.0) * 1.75 * u_flare;

  // 5. Drifting Dust & Sparkle Dots
  vec2 dustUv = vec2(uv.x * aspect * 22.0, uv.y * 22.0 - t * 0.45);
  vec2 cell = floor(dustUv);
  vec2 local = fract(dustUv) - 0.5;
  float rnd = hash12(cell);
  float rnd2 = hash12(cell + 19.7);
  vec2 offset = vec2(rnd - 0.5, rnd2 - 0.5) * 0.65;
  float distDot = length(local - offset);
  float twinkle = 0.5 + 0.5 * sin(t * (2.5 + rnd * 4.0) + rnd2 * 6.28);
  float dotMask = smoothstep(0.09, 0.01, distDot) * step(0.84, rnd) * twinkle;
  float dustZone = exp(-absDx * 2.2) + floorBand * 0.7;
  float dustLight = dotMask * dustZone * (0.28 * u_dust + 0.25 * u_dots);

  // Combine intensities
  float energy = (
    core * 1.55 +
    halo * 0.65 +
    mistEnvelope * (0.22 + u_fog * 0.7) +
    wisps * 0.45 +
    streakMask +
    floorGlow +
    wideSpill +
    impactSpot +
    dustLight
  ) * u_intensity * 0.62 * pulseWave * beamReveal;

  // Color grading: electric blue outer -> ice blue mid -> pure white core
  vec3 baseBg = u_isDark > 0.5
    ? vec3(0.024, 0.027, 0.043)
    : vec3(0.955, 0.962, 0.985);

  vec3 beamHue = u_color;
  vec3 midHue = mix(beamHue, vec3(0.62, 0.72, 1.0), 0.45);
  vec3 hotWhite = vec3(0.97, 0.985, 1.0);

  if (u_isDark > 0.5) {
    vec3 glow =
      beamHue * (halo * 0.95 + mistEnvelope * 0.65 + wideSpill * 0.95) * u_intensity * 0.55 +
      midHue * (wisps * 0.6 + floorGlow * 0.85 + streakMask * 0.7 + dustLight) * u_intensity * 0.55 +
      hotWhite * clamp(core * 1.15 + impactSpot * 0.78 + floorGlow * 0.25, 0.0, 1.4) * u_intensity * 0.55;

    // Subtle filmic tone map
    vec3 col = baseBg + glow * beamReveal * pulseWave;
    col = col / (1.0 + col * 0.22);
    outColor = vec4(col, 1.0);
  } else {
    // Light mode: same flowing wisps, pulseWave, vertical streaks & dust as dark mode, soft-mapped so motion never clips
    vec3 deepCobalt = mix(beamHue, vec3(0.10, 0.18, 0.88), 0.55);
    vec3 brightIndigo = vec3(0.28, 0.42, 1.0);
    float flowField = (halo * 0.52 + mistEnvelope * 0.78 + wisps * 1.15 + wideSpill * 0.65 + floorGlow * 0.68) * u_intensity * 0.48 * pulseWave;
    float outerField = (flowField / (1.0 + flowField * 0.65)) * beamReveal;
    float streakAndDust = ((streakMask * 1.25 + dustLight * 1.45 + wisps * 0.55) * u_intensity * 0.52 * pulseWave) * beamReveal;

    vec3 col = mix(baseBg, deepCobalt, clamp(outerField, 0.0, 0.84));
    col = mix(col, brightIndigo, clamp((halo * 0.42 + floorGlow * 0.45) * pulseWave * beamReveal, 0.0, 0.68));
    col += vec3(0.38, 0.50, 1.0) * clamp(streakAndDust, 0.0, 0.55);
    col = mix(col, vec3(1.0, 1.0, 1.0), clamp((core * 0.92 + impactSpot * 0.55) * beamReveal, 0.0, 0.96));
    outColor = vec4(col, 1.0);
  }
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

export function LaserFlow({
  className = '',
  isDark = true,
  surfaceRef,
  beamPosition = 0.5,
  color = '#3847ff',
  intensity = 1.8,
  flare = 1.5,
  spread = 1.5,
  spill = 1,
  fog = 0.2,
  dust = 1.6,
  revealImage,
  revealRadius = 220,
  revealOpacity = 0.6,
  beamWidth = 1.5,
  streaks = 1.5,
  dots = 1,
  pulse = 1.5,
  speed = 1.5,
  seed = 3,
  mouseInteraction = true,
  intro = true,
}: LaserFlowProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const isDarkRef = useRef<boolean>(isDark);
  isDarkRef.current = isDark;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(prog, 'a_pos');
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uniforms = {
      res: gl.getUniformLocation(prog, 'u_res'),
      time: gl.getUniformLocation(prog, 'u_time'),
      intro: gl.getUniformLocation(prog, 'u_intro'),
      color: gl.getUniformLocation(prog, 'u_color'),
      beamX: gl.getUniformLocation(prog, 'u_beamX'),
      floorY: gl.getUniformLocation(prog, 'u_floorY'),
      intensity: gl.getUniformLocation(prog, 'u_intensity'),
      flare: gl.getUniformLocation(prog, 'u_flare'),
      spread: gl.getUniformLocation(prog, 'u_spread'),
      spill: gl.getUniformLocation(prog, 'u_spill'),
      fog: gl.getUniformLocation(prog, 'u_fog'),
      dust: gl.getUniformLocation(prog, 'u_dust'),
      beamWidth: gl.getUniformLocation(prog, 'u_beamWidth'),
      streaks: gl.getUniformLocation(prog, 'u_streaks'),
      dots: gl.getUniformLocation(prog, 'u_dots'),
      pulse: gl.getUniformLocation(prog, 'u_pulse'),
      speed: gl.getUniformLocation(prog, 'u_speed'),
      seed: gl.getUniformLocation(prog, 'u_seed'),
      mouse: gl.getUniformLocation(prog, 'u_mouse'),
      isDark: gl.getUniformLocation(prog, 'u_isDark'),
    };

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const onPointerMove = (e: MouseEvent) => {
      if (!mouseInteraction) return;
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      mouseRef.current = {
        x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
      };
      if (revealImage && container) {
        container.style.setProperty('--lf-mx', `${e.clientX - rect.left}px`);
        container.style.setProperty('--lf-my', `${e.clientY - rect.top}px`);
      }
    };
    if (mouseInteraction) {
      window.addEventListener('mousemove', onPointerMove, { passive: true });
    }

    const [cr, cg, cb] = hexToRgbNorm(color);
    let raf = 0;
    const t0 = performance.now();

    const frame = (now: number) => {
      const elapsed = (now - t0) / 1000;
      const introProg = intro ? Math.min(1, elapsed / 0.28) : 1;

      // Compute floorY dynamically from surfaceRef top edge if mounted inside container
      let floorY = 0.992;
      if (surfaceRef?.current) {
        const cRect = container.getBoundingClientRect();
        const sRect = surfaceRef.current.getBoundingClientRect();
        if (cRect.height > 10 && sRect.top > cRect.top && sRect.top <= cRect.bottom + 8) {
          floorY = Math.max(0.25, Math.min(1.0, (sRect.top - cRect.top) / cRect.height));
        }
      }

      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniform2f(uniforms.res, canvas.width, canvas.height);
      gl.uniform1f(uniforms.time, elapsed);
      gl.uniform1f(uniforms.intro, introProg);
      gl.uniform3f(uniforms.color, cr, cg, cb);
      gl.uniform1f(uniforms.beamX, beamPosition);
      gl.uniform1f(uniforms.floorY, floorY);
      gl.uniform1f(uniforms.intensity, intensity);
      gl.uniform1f(uniforms.flare, flare);
      gl.uniform1f(uniforms.spread, spread);
      gl.uniform1f(uniforms.spill, spill);
      gl.uniform1f(uniforms.fog, fog);
      gl.uniform1f(uniforms.dust, dust);
      gl.uniform1f(uniforms.beamWidth, beamWidth);
      gl.uniform1f(uniforms.streaks, streaks);
      gl.uniform1f(uniforms.dots, dots);
      gl.uniform1f(uniforms.pulse, pulse);
      gl.uniform1f(uniforms.speed, speed);
      gl.uniform1f(uniforms.seed, seed);
      gl.uniform2f(uniforms.mouse, mouseRef.current.x, mouseRef.current.y);
      gl.uniform1f(uniforms.isDark, isDarkRef.current ? 1.0 : 0.0);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      if (mouseInteraction) {
        window.removeEventListener('mousemove', onPointerMove);
      }
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [
    surfaceRef,
    beamPosition,
    color,
    intensity,
    flare,
    spread,
    spill,
    fog,
    dust,
    beamWidth,
    streaks,
    dots,
    pulse,
    speed,
    seed,
    mouseInteraction,
    intro,
    revealImage,
  ]);

  return (
    <div
      ref={containerRef}
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      {revealImage && (
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center"
          style={{
            backgroundImage: `url(${revealImage})`,
            opacity: revealOpacity,
            WebkitMaskImage: `radial-gradient(${revealRadius}px circle at var(--lf-mx, 50%) var(--lf-my, 50%), #000 0%, transparent 80%)`,
            maskImage: `radial-gradient(${revealRadius}px circle at var(--lf-mx, 50%) var(--lf-my, 50%), #000 0%, transparent 80%)`,
          }}
        />
      )}
    </div>
  );
}
