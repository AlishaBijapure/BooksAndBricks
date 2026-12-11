/* ==========================================================================
   Books & Bricks Café — Full-Scene Scroll-Controlled Coffee Pour Engine
   - 100 Optimized WebP Frames (6.0 MB Desktop 1600x900 / 2.3 MB Mobile 588x756)
   - Coarse-to-fine progressive preloading (instant first paint, zero spinner)
   - Permanent foreground typography with coffee pouring & pooling behind it
   ========================================================================== */

(() => {
  'use strict';

  // ----- Sequence Configuration -----
  const FRAME_COUNT = 100;
  const LAST_FRAME = FRAME_COUNT - 1;
  const PANCAKE_COUNT = 179;
  const PANCAKE_LAST = PANCAKE_COUNT - 1;
  const PANCAKE_ASPECT = 1200 / 680;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ----- DOM Elements -----
  const mainHeader = document.getElementById('main-header');
  const heroSection = document.getElementById('hero');
  const heroOverlay = document.getElementById('hero-overlay');
  const scrollCue = document.getElementById('scroll-instruction');
  const heroCanvas = document.getElementById('hero-cup-canvas');
  const atmoCanvas = document.getElementById('hero-atmosphere-canvas');
  const journeyWrap = document.getElementById('more');
  const story1El = document.getElementById('our-story');
  const story2El = document.getElementById('story2');
  const philEl = document.getElementById('philosophy-section');
  const visitEl = document.getElementById('visit-us');
  const pancakeCanvas = document.getElementById('pancake-canvas');
  const chapterCue = document.getElementById('chapter-scroll-cue');
  const chapterLockFill = document.getElementById('chapter-lock-fill');
  const chapterCueText = document.getElementById('chapter-cue-text');
  const chapterRail = document.getElementById('chapter-rail');
  const chapterDots = chapterRail ? Array.from(chapterRail.querySelectorAll('.chapter-dot')) : [];
  const brewFill = document.getElementById('brew-fill');

  const heroCtx = heroCanvas ? heroCanvas.getContext('2d', { alpha: false }) : null;
  const atmoCtx = atmoCanvas ? atmoCanvas.getContext('2d') : null;
  const pancakeCtx = pancakeCanvas ? pancakeCanvas.getContext('2d') : null;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  // ----- Cached Viewport Metrics -----
  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  let heroTrackH = vh * 3.0;
  let heroScrollSpan = vh * 2.0;
  let journeyTop = vh * 4.0;
  let journeySpan = vh * 5.4;
  let journeyHeight = vh * 6.4;
  let s1Top = vh * 4.0;
  let s1PinSpan = vh * 1.3;
  let s1PinEnd = vh * 5.3;
  let s2Top = vh * 6.3;
  let s2PinSpan = vh * 0.65;
  let s2PinEnd = vh * 6.95;
  let s3Top = vh * 7.95;
  let s3PinSpan = vh * 0.60;
  let s3PinEnd = vh * 8.55;
  let s4Top = vh * 9.55;
  let s4PinSpan = vh * 0.65;
  let s4PinEnd = vh * 10.20;
  let maxScroll = 4000;
  let lastHeroBox = { x: 0, y: 0, drawW: vw, drawH: vh };
  let pointerXNorm = 0; // -1..1 for subtle steam breeze interaction

  // Pre-rendered ultra-soft Gaussian vapor puff sprite (zero per-frame blur stall, zero sharp edges)
  const steamPuff = (() => {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 96;
    const gctx = c.getContext && c.getContext('2d');
    if (gctx) {
      const g = gctx.createRadialGradient(48, 48, 0, 48, 48, 48);
      g.addColorStop(0.0, 'rgba(255, 245, 232, 0.36)');
      g.addColorStop(0.28, 'rgba(255, 243, 228, 0.22)');
      g.addColorStop(0.58, 'rgba(252, 236, 214, 0.08)');
      g.addColorStop(0.84, 'rgba(250, 230, 206, 0.015)');
      g.addColorStop(1.0, 'rgba(250, 230, 206, 0)');
      gctx.fillStyle = g;
      gctx.fillRect(0, 0, 96, 96);
    }
    return c;
  })();

  function drawSteamPlume(ctx, originX, originY, cupR, steamH, timeSec, fade, breezeNorm) {
    if (!ctx || fade <= 0.01) return;
    ctx.save();
    for (let w = 0; w < 3; w++) {
      const spread = (w - 1) * cupR * 0.44;
      const speed = 0.26 + w * 0.045;
      const phase = w * 1.9;
      for (let i = 0; i < 6; i++) {
        const u = ((timeSec * speed + i / 6 + w * 0.17) % 1);
        const env = Math.sin(u * Math.PI); // 0 at rim, peaks smoothly in mid-air, 0 at top
        const sway =
          Math.sin(u * 4.2 - timeSec * 1.35 + phase) * cupR * (0.14 + u * 0.46) +
          Math.cos(u * 2.4 - timeSec * 0.8 + phase) * cupR * 0.16 * u;
        const breeze = breezeNorm * cupR * 0.55 * u * u;
        const px = originX + spread * (1 + u * 0.48) + sway + breeze;
        const py = originY - u * steamH;
        const r = cupR * (0.44 + u * 0.88);
        ctx.globalAlpha = clamp(env * env * 0.34 * fade, 0, 1);
        ctx.drawImage(steamPuff, px - r, py - r, r * 2, r * 2);
      }
    }
    ctx.restore();
  }

  function drawSoftEllipticalShadow(ctx, cx, cy, rx, ry, alpha) {
    if (!ctx || alpha <= 0.01 || rx <= 1 || ry <= 1) return;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);

    // Wide ambient penumbra
    const ambR = rx * 1.24;
    const amb = ctx.createRadialGradient(0, 0, ambR * 0.05, 0, 0, ambR);
    amb.addColorStop(0.0, `rgba(18, 8, 2, ${(0.18 * alpha).toFixed(3)})`);
    amb.addColorStop(0.32, `rgba(18, 8, 2, ${(0.11 * alpha).toFixed(3)})`);
    amb.addColorStop(0.64, `rgba(18, 8, 2, ${(0.045 * alpha).toFixed(3)})`);
    amb.addColorStop(0.86, `rgba(18, 8, 2, ${(0.012 * alpha).toFixed(3)})`);
    amb.addColorStop(1.0, 'rgba(18, 8, 2, 0)');
    ctx.fillStyle = amb;
    ctx.beginPath();
    ctx.arc(0, 0, ambR, 0, Math.PI * 2);
    ctx.fill();

    // Soft inner contact shadow
    const core = ctx.createRadialGradient(0, 0, rx * 0.06, 0, 0, rx);
    core.addColorStop(0.0, `rgba(14, 6, 2, ${(0.24 * alpha).toFixed(3)})`);
    core.addColorStop(0.45, `rgba(14, 6, 2, ${(0.13 * alpha).toFixed(3)})`);
    core.addColorStop(0.78, `rgba(14, 6, 2, ${(0.035 * alpha).toFixed(3)})`);
    core.addColorStop(1.0, 'rgba(14, 6, 2, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Pre-rendered warm golden bokeh mote sprite (eliminates 18 radial-gradient allocations/frame)
  const bokehSprite = (() => {
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const gctx = c.getContext && c.getContext('2d');
    if (gctx) {
      const g = gctx.createRadialGradient(24, 24, 0, 24, 24, 24);
      g.addColorStop(0.0, 'rgba(252, 214, 162, 1)');
      g.addColorStop(0.5, 'rgba(218, 152, 84, 0.45)');
      g.addColorStop(1.0, 'rgba(218, 152, 84, 0)');
      gctx.fillStyle = g;
      gctx.fillRect(0, 0, 48, 48);
    }
    return c;
  })();

  // Out-of-focus warm golden cafe dust/bokeh motes
  const bokehMotes = Array.from({ length: 18 }, (_, i) => ({
    xFrac: 0.1 + ((i * 41) % 80) / 100,
    yFrac: ((i * 59) % 100) / 100,
    r: 2.0 + (i % 5) * 1.9,
    speed: 9 + (i % 4) * 5,
    drift: 0.35 + (i % 3) * 0.22,
    phase: i * 1.5,
    alpha: 0.045 + (i % 4) * 0.025
  }));

  // ==========================================================================
  // 1. Progressive Coarse-to-Fine Frame Loader
  // ==========================================================================
  const useMobileSet = vw < 768;
  const frameDir = useMobileSet ? 'frames/m/' : 'frames/d/';
  const pancakeDir = useMobileSet ? 'frames/p_m/' : 'frames/p_d/';
  const defaultW = useMobileSet ? 588 : 1600;
  const defaultH = useMobileSet ? 756 : 900;
  const frames = new Array(FRAME_COUNT).fill(null);
  const pancakeFrames = new Array(PANCAKE_COUNT).fill(null);
  let cupSprite = null;
  let pancakePreloadStarted = false;
  const pad = (n) => String(n).padStart(3, '0');

  function buildProgressiveOrder(count) {
    const last = count - 1;
    const order = [];
    const seen = new Set();
    for (const step of [last, 16, 8, 4, 2, 1]) {
      for (let i = 0; i < count; i += step) {
        if (!seen.has(i)) {
          seen.add(i);
          order.push(i);
        }
      }
    }
    if (!seen.has(last)) order.push(last);
    return order;
  }

  function startFramePreload() {
    const queue = buildProgressiveOrder(FRAME_COUNT);
    let active = 0;
    const MAX_PARALLEL = 6;

    const pump = () => {
      while (active < MAX_PARALLEL && queue.length > 0) {
        const idx = queue.shift();
        const img = new Image();
        img.decoding = 'async';
        active++;
        img.onload = () => {
          const done = () => {
            frames[idx] = img;
            active--;
            needsDraw = true;
            pump();
          };
          if (typeof img.decode === 'function') {
            img.decode().then(done, done);
          } else {
            done();
          }
        };
        img.onerror = () => {
          active--;
          pump();
        };
        img.src = `${frameDir}f_${pad(idx)}.webp?v=5`;
      }
    };
    pump();
  }

  function startPancakePreload() {
    if (pancakePreloadStarted || !pancakeCanvas) return;
    pancakePreloadStarted = true;

    // Preload standalone Books & Bricks cup sprite for Chapter IV right-edge slide-in
    const cupImg = new Image();
    cupImg.decoding = 'async';
    cupImg.onload = () => {
      const done = () => {
        cupSprite = cupImg;
        needsDraw = true;
      };
      if (typeof cupImg.decode === 'function') {
        cupImg.decode().then(done, done);
      } else {
        done();
      }
    };
    cupImg.src = useMobileSet ? 'frames/cup_m.webp?v=1' : 'frames/cup_d.webp?v=1';

    const queue = buildProgressiveOrder(PANCAKE_COUNT);
    let active = 0;
    const MAX_PARALLEL = 4;

    const pump = () => {
      while (active < MAX_PARALLEL && queue.length > 0) {
        const idx = queue.shift();
        const img = new Image();
        img.decoding = 'async';
        active++;
        img.onload = () => {
          const done = () => {
            pancakeFrames[idx] = img;
            active--;
            needsDraw = true;
            pump();
          };
          if (typeof img.decode === 'function') {
            img.decode().then(done, done);
          } else {
            done();
          }
        };
        img.onerror = () => {
          active--;
          pump();
        };
        img.src = `${pancakeDir}p_${pad(idx)}.webp?v=2`;
      }
    };
    pump();
  }

  function getNearestFrame(arr, idx) {
    if (arr[idx]) return arr[idx];
    for (let d = 1; d < arr.length; d++) {
      if (idx - d >= 0 && arr[idx - d]) return arr[idx - d];
      if (idx + d < arr.length && arr[idx + d]) return arr[idx + d];
    }
    return null;
  }

  // ==========================================================================
  // 2. Canvas Sizing & Full-Bleed Cover Renderer
  // ==========================================================================
  function resize() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    if (heroCanvas && heroCtx) {
      heroCanvas.width = Math.round(vw * dpr);
      heroCanvas.height = Math.round(vh * dpr);
      heroCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      heroCtx.imageSmoothingEnabled = true;
      heroCtx.imageSmoothingQuality = 'high';
    }

    if (atmoCanvas && atmoCtx) {
      atmoCanvas.width = Math.round(vw * dpr);
      atmoCanvas.height = Math.round(vh * dpr);
      atmoCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    if (pancakeCanvas && pancakeCtx) {
      pancakeCanvas.width = Math.round(vw * dpr);
      pancakeCanvas.height = Math.round(vh * dpr);
      pancakeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      pancakeCtx.imageSmoothingEnabled = true;
      pancakeCtx.imageSmoothingQuality = 'high';
    }

    const curScroll = window.scrollY || 0;
    const docTop = (el) => (el ? el.getBoundingClientRect().top + curScroll : 0);

    if (heroSection) {
      heroTrackH = heroSection.offsetHeight;
      heroScrollSpan = Math.max(1, heroTrackH - vh);
    }
    if (journeyWrap) {
      journeyTop = docTop(journeyWrap);
      journeyHeight = journeyWrap.offsetHeight;
      journeySpan = Math.max(1, journeyHeight - vh);
    }
    if (story1El) {
      s1Top = docTop(story1El);
      s1PinSpan = Math.max(1, story1El.offsetHeight - vh);
      s1PinEnd = s1Top + s1PinSpan;
    } else {
      s1Top = journeyTop;
      s1PinSpan = Math.max(1, vh * 1.3);
      s1PinEnd = s1Top + s1PinSpan;
    }
    if (story2El) {
      s2Top = docTop(story2El);
      s2PinSpan = Math.max(1, story2El.offsetHeight - vh);
      s2PinEnd = s2Top + s2PinSpan;
    } else {
      s2Top = s1PinEnd + vh;
      s2PinSpan = Math.max(1, vh * 0.65);
      s2PinEnd = s2Top + s2PinSpan;
    }
    if (philEl) {
      s3Top = docTop(philEl);
      s3PinSpan = Math.max(1, philEl.offsetHeight - vh);
      s3PinEnd = s3Top + s3PinSpan;
    } else {
      s3Top = s2PinEnd + vh;
      s3PinSpan = Math.max(1, vh * 0.60);
      s3PinEnd = s3Top + s3PinSpan;
    }
    if (visitEl) {
      s4Top = docTop(visitEl);
      s4PinSpan = Math.max(1, visitEl.offsetHeight - vh);
      s4PinEnd = s4Top + s4PinSpan;
    } else {
      s4Top = s3PinEnd + vh;
      s4PinSpan = Math.max(1, vh * 0.65);
      s4PinEnd = s4Top + s4PinSpan;
    }
    maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    needsDraw = true;
  }

  function drawHeroFrame(progress) {
    if (!heroCtx) return;
    const fFloat = clamp(progress, 0, 1) * LAST_FRAME;
    const f0 = clamp(Math.floor(fFloat), 0, LAST_FRAME);
    const f1 = clamp(Math.ceil(fFloat), 0, LAST_FRAME);
    const blend = fFloat - f0;
    const img0 = getNearestFrame(frames, f0);
    const img1 = getNearestFrame(frames, f1);
    if (!img0) return;

    const iw = img0.naturalWidth || defaultW;
    const ih = img0.naturalHeight || defaultH;

    // Edge-to-edge cover scaling + subtle 2.5% cinematic camera push-in on scroll
    // On mobile portrait, zoom out (~72% height) while framing with chocolate brown top/bottom
    const zoom = reduceMotion ? 1 : 1 + progress * 0.025;
    const isMobilePortrait = useMobileSet && vh > vw;
    const targetCoverH = isMobilePortrait ? vh * 0.72 : vh;
    const scale = Math.max(vw / iw, targetCoverH / ih) * zoom;
    const drawW = iw * scale;
    const drawH = ih * scale;
    const x = (vw - drawW) * 0.5;
    const y = (vh - drawH) * 0.5;
    lastHeroBox = { x, y, drawW, drawH };

    const drawPair = () => {
      heroCtx.drawImage(img0, x, y, drawW, drawH);
      if (f1 !== f0 && blend > 0.02 && img1 && img1 !== img0 && !reduceMotion) {
        heroCtx.save();
        heroCtx.globalAlpha = blend;
        heroCtx.drawImage(img1, x, y, drawW, drawH);
        heroCtx.restore();
      }
    };

    if (y > 0.5) {
      // Plain chocolate brown backdrop above and below the mobile Hero frame with soft edge feathering
      heroCtx.fillStyle = '#261208';
      heroCtx.fillRect(0, 0, vw, vh);
      drawPair();

      const feather = Math.min(44, drawH * 0.08);
      const topFade = heroCtx.createLinearGradient(0, y, 0, y + feather);
      topFade.addColorStop(0, 'rgba(38, 18, 8, 1)');
      topFade.addColorStop(1, 'rgba(38, 18, 8, 0)');
      heroCtx.fillStyle = topFade;
      heroCtx.fillRect(0, y - 1, vw, feather + 1);

      const botFade = heroCtx.createLinearGradient(0, y + drawH - feather, 0, y + drawH);
      botFade.addColorStop(0, 'rgba(38, 18, 8, 0)');
      botFade.addColorStop(1, 'rgba(38, 18, 8, 1)');
      heroCtx.fillStyle = botFade;
      heroCtx.fillRect(0, y + drawH - feather, vw, feather + 1);
    } else {
      drawPair();
    }
  }

  // ==========================================================================
  // 3. Ambient Cafe Bokeh + Resting Cup Steam (Before Scrolling)
  // ==========================================================================
  function drawHeroAtmosphere(progress, timeSec) {
    if (!atmoCtx || reduceMotion) return;
    atmoCtx.clearRect(0, 0, vw, vh);

    // 1. Soft rising steam from the cup rim before scrolling (zero per-frame blur stall)
    const steamFade = 1 - smoothstep(0.02, 0.16, progress);
    if (steamFade > 0.01) {
      const { x, y, drawW, drawH } = lastHeroBox;
      const rimX = x + drawW * 0.5;
      const rimY = y + drawH * 0.34;
      const cupRadius = drawW * (useMobileSet ? 0.105 : 0.056);
      const steamH = drawH * 0.25;
      drawSteamPlume(atmoCtx, rimX, rimY, cupRadius * 0.95, steamH, timeSec, steamFade, pointerXNorm);
    }

    // 2. Floating warm golden cafe bokeh motes (zero per-frame gradient allocations)
    atmoCtx.save();
    for (let i = 0; i < bokehMotes.length; i++) {
      const m = bokehMotes[i];
      const yTravel = (m.yFrac * vh - timeSec * m.speed) % (vh + 40);
      const my = yTravel < -20 ? yTravel + vh + 40 : yTravel;
      const mx = m.xFrac * vw + Math.sin(timeSec * m.drift + m.phase) * 20;
      const pulse = m.alpha * (0.7 + 0.3 * Math.sin(timeSec * 1.3 + m.phase));
      const rad = m.r * 2.4;
      atmoCtx.globalAlpha = pulse;
      atmoCtx.drawImage(bokehSprite, mx - rad, my - rad, rad * 2, rad * 2);
    }
    atmoCtx.restore();
  }

  // ==========================================================================
  // 4. Guided 4-Chapter Culinary Scroll Director
  //    - Locks user scrolling during each automatic chapter transition & animation
  //    - Chapter 1 (#our-story): Auto page glide + frames 0..10 drop & bounce
  //    - Chapter 2 (#story2): Auto page glide + diagonal slant (frame 10) + frames 11..36 drizzle
  //    - Chapter 3 (#philosophy-section): Auto page glide (frame 36) + frames 37..63 zoom & cutlery
  //    - Chapter 4 (#visit-us): Auto page glide (frame 63) + right-edge Books & Bricks cup slide-in
  // ==========================================================================
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  // Director state: 0 = above (#hero/#welcome), 1..4 = active culinary chapters, 5 = below (#media/#contact)
  let directorChapter = 0;
  let activeSequence = null;
  let lockedScrollY = 0;
  let isProgrammaticScroll = false;
  let prevRawScrollY = window.scrollY || 0;

  // macOS trackpad inertia & gesture gate state
  let unlockedAt = 0;
  let gestureArmed = true;
  let wheelAccum = 0;
  let lastWheelAt = 0;
  let prevWheelAbs = 0;
  let touchStartY = null;
  let touchConsumed = false;

  function bounceOut(t) {
    if (t < 1 / 2.75) return 7.5625 * t * t;
    if (t < 2 / 2.75) {
      const u = t - 1.5 / 2.75;
      return 7.5625 * u * u + 0.75;
    }
    if (t < 2.5 / 2.75) {
      const u = t - 2.25 / 2.75;
      return 7.5625 * u * u + 0.9375;
    }
    const u = t - 2.625 / 2.75;
    return 7.5625 * u * u + 0.984375;
  }

  function getChapterTop(ch) {
    if (ch === 1) return s1Top;
    if (ch === 2) return s2Top;
    if (ch === 3) return s3Top;
    if (ch === 4) return s4Top;
    return 0;
  }

  function setInstantScroll(y) {
    const clamped = clamp(Math.round(y), 0, maxScroll);
    targetY = clamped;
    smoothY = clamped;
    if (Math.abs((window.scrollY || 0) - clamped) < 0.5) return;
    isProgrammaticScroll = true;
    lockedScrollY = clamped;
    if (typeof window.scrollTo === 'function') {
      try {
        window.scrollTo({ top: clamped, behavior: 'instant' });
      } catch (_) {
        window.scrollTo(0, clamped);
      }
    }
    isProgrammaticScroll = false;
  }

  function startSequence(type, fromY, toY, glideDur, totalDur, targetChapter) {
    startPancakePreload();
    activeSequence = {
      type,
      fromY,
      toY,
      glideDur,
      totalDur,
      targetChapter,
      elapsed: 0
    };
    lockedScrollY = fromY;
    gestureArmed = false;
    wheelAccum = 0;
    needsDraw = true;
  }

  function stepChapter(dir) {
    if (activeSequence) return;
    const curY = window.scrollY || smoothY || 0;

    if (dir > 0) {
      if (directorChapter === 0) {
        startSequence('FWD_1', curY, s1Top, 0.56, 1.16, 1);
      } else if (directorChapter === 1) {
        startSequence('FWD_2', s1Top, s2Top, 0.78, 2.72, 2);
      } else if (directorChapter === 2) {
        startSequence('FWD_3', s2Top, s3Top, 0.64, 2.55, 3);
      } else if (directorChapter === 3) {
        startSequence('FWD_4', s3Top, s4Top, 0.76, 1.82, 4);
      } else if (directorChapter === 4) {
        startSequence('EXIT_DOWN', s4Top, Math.min(maxScroll, s4Top + vh), 0.64, 0.64, 5);
      }
    } else if (dir < 0) {
      if (directorChapter === 4) {
        startSequence('REV_3', s4Top, s3Top, 0.68, 0.68, 3);
      } else if (directorChapter === 3) {
        startSequence('REV_2', s3Top, s2Top, 0.68, 0.68, 2);
      } else if (directorChapter === 2) {
        startSequence('REV_1', s2Top, s1Top, 0.68, 0.68, 1);
      } else if (directorChapter === 1) {
        startSequence('EXIT_UP', s1Top, Math.max(0, s1Top - vh), 0.62, 0.62, 0);
      } else if (directorChapter === 5) {
        startSequence('REENTER_4', curY, s4Top, 0.58, 0.58, 4);
      }
    }
  }

  function updateDirector(dt, nowMs) {
    if (activeSequence) {
      activeSequence.elapsed = Math.min(activeSequence.totalDur, activeSequence.elapsed + dt);
      const glideT = clamp(activeSequence.elapsed / Math.max(0.01, activeSequence.glideDur), 0, 1);
      const nextY = lerp(activeSequence.fromY, activeSequence.toY, easeInOutCubic(glideT));
      setInstantScroll(nextY);

      if (activeSequence.elapsed >= activeSequence.totalDur - 0.0001) {
        directorChapter = activeSequence.targetChapter;
        setInstantScroll(activeSequence.toY);
        activeSequence = null;
        unlockedAt = nowMs;
        gestureArmed = false;
        wheelAccum = 0;
      }
    } else if (directorChapter >= 1 && directorChapter <= 4) {
      // Keep resting chapter cleanly aligned against sub-pixel drift
      const snapY = getChapterTop(directorChapter);
      if (Math.abs((window.scrollY || 0) - snapY) > 1.5) {
        setInstantScroll(snapY);
      } else {
        targetY = snapY;
        smoothY = snapY;
      }
    }

    // Update subtle chapter progress / ready pill
    if (chapterCue) {
      const inJourney = activeSequence
        ? activeSequence.targetChapter >= 1 && activeSequence.targetChapter <= 4
        : directorChapter >= 1 && directorChapter <= 4;
      const shownCh = activeSequence ? activeSequence.targetChapter : directorChapter;
      chapterCue.classList.toggle('is-active', inJourney);
      chapterCue.classList.toggle('on-light', shownCh === 1 || shownCh === 2);
      chapterCue.classList.toggle('is-locked', Boolean(activeSequence));
      chapterCue.classList.toggle('is-ready', !activeSequence && inJourney);

      if (activeSequence && chapterLockFill) {
        const pct = clamp((activeSequence.elapsed / Math.max(0.01, activeSequence.totalDur)) * 100, 0, 100);
        chapterLockFill.style.width = `${pct.toFixed(1)}%`;
      } else if (chapterLockFill) {
        chapterLockFill.style.width = '100%';
      }
      if (chapterCueText && !activeSequence && inJourney) {
        chapterCueText.textContent = directorChapter === 4 ? 'Scroll to Explore Menu' : 'Scroll to Continue';
      }
    }

    if (chapterRail) {
      const inJourney = activeSequence
        ? activeSequence.targetChapter >= 1 && activeSequence.targetChapter <= 4
        : directorChapter >= 1 && directorChapter <= 4;
      const shownCh = activeSequence ? activeSequence.targetChapter : directorChapter;
      chapterRail.classList.toggle('is-active', inJourney);
      chapterRail.classList.toggle('on-light', shownCh === 1 || shownCh === 2);
      for (const dot of chapterDots) {
        dot.classList.toggle('is-current', Number(dot.getAttribute('data-ch')) === shownCh);
      }
    }
  }

  function computePancakeState() {
    const isDesktop = vw >= 900;
    const leftX = isDesktop ? 0.285 : 0.506;
    const rightX = isDesktop ? 0.695 : 0.506;
    const leftY = isDesktop ? 0.435 : 0.225;
    const rightY = isDesktop ? 0.545 : 0.225;
    const philStartX = isDesktop ? 0.667 : 0.506;
    const philEndX = isDesktop ? 0.667 : 0.506;
    const philY = isDesktop ? 0.505 : 0.205;
    const philMidScale = isDesktop ? 1.08 : 1.02;
    const philScale = isDesktop ? 1.15 : 1.06;
    const visitPlateArriveX = isDesktop ? 0.655 : 0.506;
    const visitPairedX = isDesktop ? 0.610 : 0.440;
    const visitY = isDesktop ? 0.535 : 0.225;
    const visitScale = isDesktop ? 0.80 : 0.84;

    // 1. Active Locked Transition Sequence
    if (activeSequence) {
      const { type, elapsed, glideDur, totalDur } = activeSequence;
      const gT = clamp(elapsed / Math.max(0.01, glideDur), 0, 1);
      const gEase = easeInOutCubic(gT);

      if (type === 'FWD_1') {
        if (elapsed < 0.16) return { visible: false };
        const dropT = clamp((elapsed - 0.16) / (totalDur - 0.16), 0, 1);
        const frameFloat = lerp(0, 20, dropT);
        return {
          visible: true,
          frameIdx: Math.round(frameFloat),
          frameFloat,
          dropT,
          xFrac: leftX,
          yFrac: leftY,
          scaleMul: 1.0,
          streamTailOff: 0,
          shadowWide: 0,
          cupSlide: 0,
          cupSteam: 0
        };
      }

      if (type === 'FWD_2') {
        // Part A (0..glideDur): diagonal slant on frame 20; overlaps smoothly into Part B (22..72 + stream tail-off)
        const slantT = lerp(gT, gEase, 0.35);
        const xFrac = lerp(leftX, rightX, slantT);
        const yFrac = lerp(leftY, rightY, slantT);
        let frameFloat = 20;
        let streamTailOff = 0;

        if (elapsed > glideDur) {
          const animElapsed = elapsed - glideDur;
          const animSpan = totalDur - glideDur;
          const pourSpan = animSpan - 0.24;
          if (animElapsed <= pourSpan) {
            const rawP = clamp(animElapsed / pourSpan, 0, 1);
            const pT = smoothstep(0, 1, rawP);
            frameFloat = lerp(22, 72, lerp(rawP, pT, 0.45));
          } else {
            frameFloat = 72;
            streamTailOff = smoothstep(pourSpan, animSpan, animElapsed);
          }
        }
        return {
          visible: true,
          frameIdx: Math.round(frameFloat),
          frameFloat,
          dropT: 1,
          xFrac,
          yFrac,
          scaleMul: 1.0,
          streamTailOff,
          shadowWide: 0,
          cupSlide: 0,
          cupSteam: 0
        };
      }

      if (type === 'FWD_3') {
        // Smooth continuous zoom & centering into the 2/3 chocolate brown pane (no mid-animation kink)
        const totalEase = smoothstep(0, 1, clamp(elapsed / Math.max(0.01, totalDur), 0, 1));
        if (elapsed <= glideDur) {
          return {
            visible: true,
            frameIdx: 72,
            frameFloat: 72,
            dropT: 1,
            xFrac: lerp(rightX, philStartX, gEase),
            yFrac: lerp(rightY, philY, gEase),
            scaleMul: lerp(1.0, philMidScale, totalEase),
            streamTailOff: 1,
            shadowWide: 0,
            cupSlide: 0,
            cupSteam: 0
          };
        }
        const plateT = clamp((elapsed - glideDur) / Math.max(0.01, totalDur - glideDur), 0, 1);
        const plateEase = smoothstep(0, 1, plateT);
        const frameFloat = lerp(74, 114, plateT);
        const frameIdx = Math.round(frameFloat);
        return {
          visible: true,
          frameIdx,
          frameFloat,
          dropT: 1,
          xFrac: lerp(philStartX, philEndX, plateEase),
          yFrac: philY,
          scaleMul: lerp(1.0, philScale, totalEase),
          streamTailOff: frameIdx <= 104 ? 1 : 0,
          shadowWide: smoothstep(0.05, 0.75, plateT),
          cupSlide: 0,
          cupSteam: 0
        };
      }

      if (type === 'FWD_4') {
        // Part A (0..glideDur): hold frame 114 coming down to center-right; Part B: frames 114..126 + cup slides in from right edge!
        const cupSlide = elapsed <= glideDur ? 0 : clamp((elapsed - glideDur) / Math.max(0.01, totalDur - glideDur), 0, 1);
        const cupRoomEase = 1 - Math.pow(1 - cupSlide, 3);
        const frameFloat = lerp(114, 126, cupRoomEase);
        const frameIdx = Math.round(frameFloat);
        const targetVisitX = lerp(visitPlateArriveX, visitPairedX, cupRoomEase);
        return {
          visible: true,
          frameIdx,
          frameFloat,
          dropT: 1,
          xFrac: lerp(philEndX, targetVisitX, gEase),
          yFrac: lerp(philY, visitY, gEase),
          scaleMul: lerp(philScale, visitScale, gEase),
          streamTailOff: 0,
          shadowWide: 1,
          cupSlide,
          cupSteam: smoothstep(0.20, 0.92, cupSlide)
        };
      }

      if (type === 'EXIT_DOWN' || type === 'REENTER_4') {
        return {
          visible: true,
          frameIdx: 126,
          dropT: 1,
          xFrac: visitPairedX,
          yFrac: visitY,
          scaleMul: visitScale,
          streamTailOff: 0,
          shadowWide: 1,
          cupSlide: 1,
          cupSteam: 1
        };
      }

      if (type === 'REV_3') {
        const revCup = 1 - clamp(gT / 0.55, 0, 1);
        const frameFloat = lerp(126, 114, gEase);
        return {
          visible: true,
          frameIdx: Math.round(frameFloat),
          frameFloat,
          dropT: 1,
          xFrac: lerp(visitPairedX, philEndX, gEase),
          yFrac: lerp(visitY, philY, gEase),
          scaleMul: lerp(visitScale, philScale, gEase),
          streamTailOff: 0,
          shadowWide: 1,
          cupSlide: revCup,
          cupSteam: revCup
        };
      }

      if (type === 'REV_2') {
        const frameFloat = lerp(114, 72, gEase);
        const frameIdx = Math.round(frameFloat);
        return {
          visible: true,
          frameIdx,
          frameFloat,
          dropT: 1,
          xFrac: lerp(philEndX, rightX, gEase),
          yFrac: lerp(philY, rightY, gEase),
          scaleMul: lerp(philScale, 1.0, gEase),
          streamTailOff: 1,
          shadowWide: 1 - gEase,
          cupSlide: 0,
          cupSteam: 0
        };
      }

      if (type === 'REV_1') {
        const slantBack = lerp(gT, gEase, 0.35);
        return {
          visible: true,
          frameIdx: 20,
          dropT: 1,
          xFrac: lerp(rightX, leftX, slantBack),
          yFrac: lerp(rightY, leftY, slantBack),
          scaleMul: 1.0,
          streamTailOff: 0,
          shadowWide: 0,
          cupSlide: 0,
          cupSteam: 0
        };
      }

      if (type === 'EXIT_UP') {
        return {
          visible: gT < 0.85,
          frameIdx: 0,
          dropT: 1 - gEase,
          xFrac: leftX,
          yFrac: leftY,
          scaleMul: 1.0,
          streamTailOff: 0,
          shadowWide: 0,
          cupSlide: 0,
          cupSteam: 0
        };
      }
    }

    // 2. Settled Resting Chapter States (Waiting for User's Next Scroll)
    if (directorChapter === 1) {
      return {
        visible: true,
        frameIdx: 20,
        dropT: 1,
        xFrac: leftX,
        yFrac: leftY,
        scaleMul: 1.0,
        streamTailOff: 0,
        shadowWide: 0,
        cupSlide: 0,
        cupSteam: 0
      };
    }

    if (directorChapter === 2) {
      return {
        visible: true,
        frameIdx: 72,
        dropT: 1,
        xFrac: rightX,
        yFrac: rightY,
        scaleMul: 1.0,
        streamTailOff: 1,
        shadowWide: 0,
        cupSlide: 0,
        cupSteam: 0
      };
    }

    if (directorChapter === 3) {
      return {
        visible: true,
        frameIdx: 114,
        dropT: 1,
        xFrac: philEndX,
        yFrac: philY,
        scaleMul: philScale,
        streamTailOff: 0,
        shadowWide: 1,
        cupSlide: 0,
        cupSteam: 0
      };
    }

    if (directorChapter === 4 || directorChapter === 5) {
      return {
        visible: directorChapter === 4 || smoothY < s4Top + vh,
        frameIdx: 126,
        dropT: 1,
        xFrac: visitPairedX,
        yFrac: visitY,
        scaleMul: visitScale,
        streamTailOff: 0,
        shadowWide: 1,
        cupSlide: 1,
        cupSteam: 1
      };
    }

    return { visible: false };
  }

  // Cancels the slight leftward plate shift in source frames 110..126 so the dish stays rock-solid centered
  function getFrameStabilizeX(frameVal) {
    if (frameVal <= 110) return 0;
    const t = clamp((frameVal - 110) / 16, 0, 1);
    return t * t * 0.0132;
  }

  function drawPancakeStage(scrollY, timeSec) {
    if (!pancakeCtx) return;
    pancakeCtx.clearRect(0, 0, vw, vh);

    const state = computePancakeState(scrollY);
    if (!state.visible) return;

    const img = getNearestFrame(pancakeFrames, state.frameIdx);
    if (!img) return;

    const isDesktop = vw >= 900;
    const cx = vw * state.xFrac;
    const cy = vh * state.yFrac;
    const drawW = (isDesktop ? Math.min(vw * 1.06, vh * 1.72) : Math.min(vw * 1.12, vh * 0.62)) * state.scaleMul;
    const drawH = drawW / PANCAKE_ASPECT;
    const baseY = cy - drawH * 0.5;

    // Apply optical stabilization during Chapter 3 (and carry smoothly into Chapter 4 before cup room nudge)
    const fRef = typeof state.frameFloat === 'number' ? state.frameFloat : state.frameIdx;
    const stabilizeFactor = state.cupSlide > 0 ? 1 - smoothstep(0, 0.35, state.cupSlide) : 1;
    const stabOffsetX = getFrameStabilizeX(fRef) * drawW * stabilizeFactor;

    // Full off-screen drop distance so at dropT=0 not a single pixel peeks at the top edge
    const fullDropDist = Math.max(vh * 0.72, baseY + drawH * 0.76 + 28);
    const landed = bounceOut(clamp(state.dropT, 0, 1));
    const dropOffsetY = (1 - landed) * (-fullDropDist);

    // Tactile fluffy squash-and-stretch on the bounce impacts, settling cleanly to 0
    let squash = 0;
    if (state.dropT < 0.99 && !reduceMotion) {
      const g1 = Math.exp(-Math.pow((state.dropT - 0.368) / 0.048, 2));
      const g2 = Math.exp(-Math.pow((state.dropT - 0.730) / 0.042, 2));
      const airStretch = state.dropT < 0.34 ? -0.03 * smoothstep(0.04, 0.30, state.dropT) : 0;
      squash = (0.062 * g1 + 0.025 * g2 + airStretch) * (1 - smoothstep(0.85, 0.98, state.dropT));
    }

    const sx = 1 + squash * 0.85;
    const syScale = 1 - squash;
    const scaledW = drawW * sx;
    const scaledH = drawH * syScale;
    const drawX = cx - scaledW * 0.5 + stabOffsetX;
    const contactY = baseY + dropOffsetY + drawH * 0.724;
    const drawY = contactY - scaledH * 0.724;

    // 0. Subtle warm golden tabletop glow anchoring the dish into the scene
    const glowAlpha = smoothstep(0.25, 0.95, state.dropT);
    if (glowAlpha > 0.01) {
      const gx = cx + stabOffsetX * 0.5;
      const gy = baseY + dropOffsetY + drawH * 0.56;
      const gr = drawW * 0.44;
      pancakeCtx.save();
      const gg = pancakeCtx.createRadialGradient(gx, gy, gr * 0.08, gx, gy, gr);
      const darkScene = state.shadowWide > 0.35 || state.cupSlide > 0;
      const tint = darkScene ? '235, 168, 96' : '255, 240, 214';
      const peak = (darkScene ? 0.12 : 0.18) * glowAlpha;
      gg.addColorStop(0.0, `rgba(${tint}, ${peak.toFixed(3)})`);
      gg.addColorStop(0.5, `rgba(${tint}, ${(peak * 0.42).toFixed(3)})`);
      gg.addColorStop(1.0, `rgba(${tint}, 0)`);
      pancakeCtx.fillStyle = gg;
      pancakeCtx.beginPath();
      pancakeCtx.arc(gx, gy, gr, 0, Math.PI * 2);
      pancakeCtx.fill();
      pancakeCtx.restore();
    }

    // 1. Ultra-soft layered ambient + contact shadow under the pancake / plate
    const shadowFade = smoothstep(0.14, 0.92, state.dropT);
    const shadowScale = lerp(0.42, 0.62, state.shadowWide) * (0.50 + 0.50 * landed) * sx;
    const shRx = drawW * 0.46 * shadowScale;
    const shRy = drawH * 0.082;
    const shX = lerp(cx, drawX + scaledW * 0.44, state.shadowWide);
    const shY = baseY + drawH * lerp(0.735, 0.825, smoothstep(0.05, 0.55, state.shadowWide));
    drawSoftEllipticalShadow(pancakeCtx, shX, shY, shRx, shRy, shadowFade);

    // 2. Draw dish frame(s) + seamless top-of-screen chocolate stream connection & completion tail-off
    const hasTopStream = state.frameIdx >= 34 && state.frameIdx <= 104;
    const drawDishImg = (frameImg, alpha) => {
      if (!frameImg || alpha <= 0.005) return;
      const iw = frameImg.naturalWidth || (useMobileSet ? 640 : 1000);
      const ih = frameImg.naturalHeight || (useMobileSet ? 363 : 567);
      pancakeCtx.save();
      if (alpha < 0.999) pancakeCtx.globalAlpha = alpha;
      if (hasTopStream) {
        const strawberryTipY = drawY + scaledH * 0.224;
        const cutScreenY = lerp(0, strawberryTipY, state.streamTailOff);

        if (cutScreenY < drawY) {
          pancakeCtx.drawImage(frameImg, 0, 0, iw, 3, drawX, cutScreenY, scaledW, drawY - cutScreenY + 2);
          pancakeCtx.drawImage(frameImg, drawX, drawY, scaledW, scaledH);
        } else {
          const cropFrac = clamp((cutScreenY - drawY) / Math.max(1, scaledH), 0, 0.224);
          const srcY = cropFrac * ih;
          const dstOffset = cropFrac * scaledH;
          pancakeCtx.drawImage(
            frameImg,
            0,
            srcY,
            iw,
            ih - srcY,
            drawX,
            drawY + dstOffset,
            scaledW,
            scaledH - dstOffset
          );
        }
      } else {
        pancakeCtx.drawImage(frameImg, drawX, drawY, scaledW, scaledH);
      }
      pancakeCtx.restore();
    };

    if (typeof state.frameFloat === 'number' && !reduceMotion) {
      const f0 = clamp(Math.floor(state.frameFloat), 0, PANCAKE_LAST);
      const f1 = clamp(Math.ceil(state.frameFloat), 0, PANCAKE_LAST);
      const blend = state.frameFloat - f0;
      const img0 = getNearestFrame(pancakeFrames, f0);
      const img1 = getNearestFrame(pancakeFrames, f1);
      drawDishImg(img0, 1);
      if (f1 !== f0 && blend > 0.02 && img1 && img1 !== img0) {
        drawDishImg(img1, blend);
      }
    } else {
      drawDishImg(img, 1);
    }

    // 3. Chapter IV: Books & Bricks coffee cup + saucer sliding smoothly in from the right edge of the screen!
    let cupOffsetX = 0;
    const cupSlideVal = state.cupSlide || 0;
    if (cupSlideVal > 0.001) {
      const cupEase = 1 - Math.pow(1 - clamp(cupSlideVal, 0, 1), 3);
      // At cupEase = 0, left rim of saucer (0.669 * scaledW) starts completely outside the right viewport edge (vw + 24)
      const offScreenDist = Math.max(60, vw + 24 - (drawX + scaledW * 0.669));
      cupOffsetX = (1 - cupEase) * offScreenDist;

      // Soft layered table shadow gliding underneath the saucer
      const cupShX = drawX + cupOffsetX + scaledW * 0.822;
      const cupShY = drawY + scaledH * 0.715;
      const cupShRx = scaledW * 0.165;
      const cupShRy = scaledH * 0.058;
      drawSoftEllipticalShadow(pancakeCtx, cupShX, cupShY, cupShRx, cupShRy, smoothstep(0.0, 0.25, cupSlideVal));

      if (cupSprite) {
        pancakeCtx.drawImage(cupSprite, drawX + cupOffsetX, drawY, scaledW, scaledH);
      }
    }

    // 4. Ultra-soft natural vapor puffs rising from the Books & Bricks cup
    if (state.cupSteam > 0.01 && !reduceMotion) {
      const cupX = drawX + cupOffsetX + scaledW * 0.818;
      const cupY = drawY + scaledH * 0.355;
      const cupR = scaledW * 0.065;
      const steamH = scaledH * 0.22;
      drawSteamPlume(pancakeCtx, cupX, cupY, cupR, steamH, timeSec, state.cupSteam * 0.78, pointerXNorm * 0.35);
    }
  }

  // ==========================================================================
  // 5. Smooth Damped Scroll Loop & Guided Chapter Input Lock
  // ==========================================================================
  let targetY = window.scrollY || 0;
  let smoothY = targetY;
  let needsDraw = true;
  let lastT = performance.now();
  let heroSmoothP = reduceMotion ? 0 : clamp((window.scrollY || 0) / heroScrollSpan, 0, 1);
  let lastDrawnP = -1;
  let lastHeroFloatY = '';
  let lastScrollCueOp = '';
  let lastBrewPct = '';
  let lastHeaderScrolled = null;
  let pancakeWasCleared = false;

  function syncDirectorOnInit() {
    const curY = window.scrollY || 0;
    prevRawScrollY = curY;
    if (curY < s1Top - vh * 0.55) {
      directorChapter = 0;
    } else if (curY >= s4Top + vh * 0.55) {
      directorChapter = 5;
    } else {
      // Page loaded or refreshed mid-journey: snap cleanly to nearest chapter and run its entrance
      const centers = [
        { ch: 1, top: s1Top },
        { ch: 2, top: s2Top },
        { ch: 3, top: s3Top },
        { ch: 4, top: s4Top }
      ];
      let best = centers[0];
      for (const c of centers) {
        if (Math.abs(curY - c.top) < Math.abs(curY - best.top)) best = c;
      }
      if (best.ch === 1) startSequence('FWD_1', curY, s1Top, 0.35, 1.05, 1);
      else if (best.ch === 2) startSequence('FWD_2', curY, s2Top, 0.35, 2.25, 2);
      else if (best.ch === 3) startSequence('FWD_3', curY, s3Top, 0.35, 2.25, 3);
      else startSequence('FWD_4', curY, s4Top, 0.35, 1.45, 4);
    }
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    const timeSec = now * 0.001;

    updateDirector(dt, now);

    if (!activeSequence && !(directorChapter >= 1 && directorChapter <= 4)) {
      const k = 1 - Math.pow(1 - 0.18, dt * 60);
      smoothY = reduceMotion ? targetY : lerp(smoothY, targetY, k);
      if (Math.abs(targetY - smoothY) < 0.25) smoothY = targetY;
    }

    const targetHeroP = reduceMotion ? 0 : clamp(smoothY / heroScrollSpan, 0, 1);
    const kHero = 1 - Math.pow(1 - 0.085, dt * 60);
    heroSmoothP = reduceMotion ? 0 : lerp(heroSmoothP, targetHeroP, kHero);
    if (Math.abs(targetHeroP - heroSmoothP) < 0.00015) heroSmoothP = targetHeroP;
    const heroP = heroSmoothP;
    const heroOnScreen = smoothY < heroTrackH + 40;

    const scrolledHeader = smoothY > 40;
    if (mainHeader && scrolledHeader !== lastHeaderScrolled) {
      lastHeaderScrolled = scrolledHeader;
      mainHeader.classList.toggle('is-scrolled', scrolledHeader);
    }

    if (heroOnScreen) {
      if (needsDraw || Math.abs(heroP - lastDrawnP) > 0.0002) {
        drawHeroFrame(heroP);
        lastDrawnP = heroP;
      }

      drawHeroAtmosphere(heroP, timeSec);

      if (heroOverlay) {
        const floatYStr = (reduceMotion ? 0 : -20 * heroP).toFixed(1);
        if (floatYStr !== lastHeroFloatY) {
          lastHeroFloatY = floatYStr;
          heroOverlay.style.opacity = '1';
          heroOverlay.style.visibility = 'visible';
          heroOverlay.style.transform = `translate3d(-50%, ${floatYStr}px, 0)`;
        }
      }
    }

    // Start preloading pancake frames once past initial Hero paint
    if (!pancakePreloadStarted && smoothY > vh * 0.20) {
      startPancakePreload();
    }

    // 4-Chapter Guided Culinary Journey Canvas (skip idle redraws when resting on static chapters 1-3)
    const inDirectorZone = Boolean(activeSequence) || (directorChapter >= 1 && directorChapter <= 4);
    const hasActiveSteam = directorChapter === 4 || (directorChapter === 5 && smoothY < s4Top + vh);
    const nearJourney = inDirectorZone || (smoothY + vh > journeyTop - 200 && smoothY < journeyTop + journeyHeight + 200);
    if (pancakeCanvas && nearJourney) {
      if (needsDraw || activeSequence || hasActiveSteam) {
        pancakeWasCleared = false;
        drawPancakeStage(smoothY, timeSec);
      }
    } else if (pancakeCtx && !pancakeWasCleared) {
      pancakeCtx.clearRect(0, 0, vw, vh);
      pancakeWasCleared = true;
    }

    if (scrollCue) {
      const cueOp = (1 - smoothstep(0.01, 0.08, heroP)).toFixed(3);
      if (cueOp !== lastScrollCueOp) {
        lastScrollCueOp = cueOp;
        scrollCue.style.opacity = cueOp;
      }
    }

    if (brewFill) {
      const brewPct = `${clamp((smoothY / maxScroll) * 100, 0, 100).toFixed(1)}%`;
      if (brewPct !== lastBrewPct) {
        lastBrewPct = brewPct;
        brewFill.style.width = brewPct;
      }
    }

    needsDraw = false;
    requestAnimationFrame(tick);
  }

  window.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey) return;
      const dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * vh : e.deltaY;
      const absDy = Math.abs(dy);
      if (absDy < Math.abs(e.deltaX || 0) * 0.85) return;
      const now = performance.now();

      // 1. Strictly block all scrolling while an automatic chapter animation is playing
      if (activeSequence) {
        e.preventDefault();
        prevWheelAbs = absDy;
        lastWheelAt = now;
        return;
      }

      // 2. Settled at Chapters 1..4: reject residual macOS trackpad inertia, advance on fresh deliberate scroll
      if (directorChapter >= 1 && directorChapter <= 4) {
        e.preventDefault();
        if (!gestureArmed) {
          const paused = now - lastWheelAt > 140;
          const accelerated = absDy > prevWheelAbs * 1.42 && absDy >= 10;
          const postCooldown = now - unlockedAt > 420 && absDy >= 14;
          if (paused || accelerated || postCooldown) {
            gestureArmed = true;
            wheelAccum = 0;
          }
        }
        prevWheelAbs = absDy;
        lastWheelAt = now;
        if (!gestureArmed) return;

        if (wheelAccum * dy < 0) wheelAccum = 0;
        wheelAccum += dy;
        if (Math.abs(wheelAccum) >= 18) {
          const dir = wheelAccum > 0 ? 1 : -1;
          wheelAccum = 0;
          stepChapter(dir);
        }
        return;
      }

      // 3. Free scroll ABOVE Chapter 1: capture cleanly the moment user scrolls down out of #welcome into #our-story
      prevWheelAbs = absDy;
      lastWheelAt = now;
      const curY = window.scrollY || 0;
      if (directorChapter === 0 && dy > 3 && curY + dy >= s1Top - vh * 0.88 && curY >= s1Top - vh * 1.05) {
        e.preventDefault();
        stepChapter(1);
        return;
      }

      // 4. Free scroll BELOW Chapter 4: capture cleanly when scrolling back up from #media into #visit-us
      if (directorChapter === 5 && dy < -3 && curY + dy <= s4Top + vh * 0.86 && curY <= s4Top + vh * 1.15) {
        e.preventDefault();
        stepChapter(-1);
      }
    },
    { passive: false }
  );

  window.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches && e.touches.length === 1) {
        touchStartY = e.touches[0].clientY;
        touchConsumed = false;
      }
    },
    { passive: true }
  );

  window.addEventListener(
    'touchmove',
    (e) => {
      if (!e.touches || e.touches.length !== 1 || touchStartY === null) return;
      const dy = touchStartY - e.touches[0].clientY; // dy > 0 = scrolling down

      if (activeSequence) {
        e.preventDefault();
        return;
      }

      if (directorChapter >= 1 && directorChapter <= 4) {
        e.preventDefault();
        if (!touchConsumed && Math.abs(dy) >= 26) {
          touchConsumed = true;
          stepChapter(dy > 0 ? 1 : -1);
        }
        return;
      }

      const curY = window.scrollY || 0;
      if (directorChapter === 0 && !touchConsumed && dy > 16 && curY >= s1Top - vh * 0.92) {
        e.preventDefault();
        touchConsumed = true;
        stepChapter(1);
        return;
      }
      if (directorChapter === 5 && !touchConsumed && dy < -16 && curY <= s4Top + vh * 0.86) {
        e.preventDefault();
        touchConsumed = true;
        stepChapter(-1);
      }
    },
    { passive: false }
  );

  window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const isDown = e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey);
    const isUp = e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey);
    if (!isDown && !isUp && e.key !== 'Home' && e.key !== 'End') return;

    if (activeSequence) {
      e.preventDefault();
      return;
    }

    if (directorChapter >= 1 && directorChapter <= 4 && (isDown || isUp)) {
      e.preventDefault();
      stepChapter(isDown ? 1 : -1);
      return;
    }

    const curY = window.scrollY || 0;
    if (directorChapter === 0 && isDown && curY >= s1Top - vh * 0.92) {
      e.preventDefault();
      stepChapter(1);
    } else if (directorChapter === 5 && isUp && curY <= s4Top + vh * 0.86) {
      e.preventDefault();
      stepChapter(-1);
    }
  });

  window.addEventListener(
    'scroll',
    () => {
      const curY = window.scrollY || 0;
      if (isProgrammaticScroll) {
        prevRawScrollY = curY;
        return;
      }

      // Clamp direct scrollbar dragging while an automatic chapter animation is locked
      if (activeSequence) {
        setInstantScroll(lockedScrollY);
        return;
      }

      // If resting at a finished chapter and user drags OS scrollbar thumb, step to next/prev chapter
      if (directorChapter >= 1 && directorChapter <= 4) {
        const anchorY = getChapterTop(directorChapter);
        const diff = curY - anchorY;
        if (Math.abs(diff) >= 42) {
          stepChapter(diff > 0 ? 1 : -1);
        } else if (Math.abs(diff) > 1) {
          setInstantScroll(anchorY);
        }
        prevRawScrollY = window.scrollY || anchorY;
        return;
      }

      const goingDown = curY > prevRawScrollY;
      const goingUp = curY < prevRawScrollY;
      prevRawScrollY = curY;

      if (directorChapter === 0 && goingDown && curY >= s1Top - vh * 0.84) {
        stepChapter(1);
        return;
      }
      if (directorChapter === 5 && goingUp && curY <= s4Top + vh * 0.82) {
        stepChapter(-1);
        return;
      }

      targetY = curY;
    },
    { passive: true }
  );

  // Harmonize Header & Mobile Nav Anchor Links with Guided Chapter Director
  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener('click', (e) => {
      const hash = link.getAttribute('href');
      if (!hash || hash === '#') return;
      const target = document.getElementById(hash.slice(1));
      if (!target) return;

      if (hash === '#more' || hash === '#our-story') {
        e.preventDefault();
        activeSequence = null;
        directorChapter = 0;
        startSequence('FWD_1', window.scrollY || 0, s1Top, 0.62, 1.22, 1);
      } else if (hash === '#story2') {
        e.preventDefault();
        activeSequence = null;
        startSequence('FWD_2', s1Top, s2Top, 0.65, 2.55, 2);
      } else if (hash === '#philosophy-section') {
        e.preventDefault();
        activeSequence = null;
        startSequence('FWD_3', s2Top, s3Top, 0.65, 2.55, 3);
      } else if (hash === '#visit-us') {
        e.preventDefault();
        activeSequence = null;
        startSequence('FWD_4', s3Top, s4Top, 0.65, 1.72, 4);
      } else if (hash === '#hero') {
        activeSequence = null;
        directorChapter = 0;
      } else if (hash === '#media' || hash === '#contact' || hash === '#instagram') {
        activeSequence = null;
        directorChapter = 5;
      }
    });
  });

  // Clicking any dot on the 4-chapter editorial rail jumps smoothly to that chapter
  chapterDots.forEach((dot) => {
    dot.addEventListener('click', () => {
      const ch = Number(dot.getAttribute('data-ch'));
      if (!ch || activeSequence) return;
      const curY = window.scrollY || smoothY || 0;
      if (ch === 1) startSequence('FWD_1', curY, s1Top, 0.56, 1.16, 1);
      else if (ch === 2) startSequence('FWD_2', curY, s2Top, 0.65, 2.55, 2);
      else if (ch === 3) startSequence('FWD_3', curY, s3Top, 0.64, 2.55, 3);
      else if (ch === 4) startSequence('FWD_4', curY, s4Top, 0.68, 1.78, 4);
    });
  });

  window.addEventListener(
    'pointermove',
    (e) => {
      pointerXNorm = clamp((e.clientX / Math.max(1, vw)) * 2 - 1, -1, 1);
    },
    { passive: true }
  );

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      resize();
      if (!activeSequence && directorChapter >= 1 && directorChapter <= 4) {
        setInstantScroll(getChapterTop(directorChapter));
      }
    }, 100);
  });
  window.addEventListener('load', () => {
    resize();
    if (!activeSequence) syncDirectorOnInit();
    setTimeout(startPancakePreload, 300);
  });

  // ==========================================================================
  // 5. Page Interactions: Mobile Nav, Staggered Reveals, Typewriter, Drag Carousels
  // ==========================================================================
  const menuToggle = document.getElementById('menu-toggle');
  const mobileMenu = document.getElementById('mobile-menu');
  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', () => {
      const open = mobileMenu.classList.toggle('show');
      menuToggle.setAttribute('aria-expanded', String(open));
    });
    mobileMenu.querySelectorAll('a').forEach((a) =>
      a.addEventListener('click', () => {
        mobileMenu.classList.remove('show');
        menuToggle.setAttribute('aria-expanded', 'false');
      })
    );
  }

  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) entry.target.classList.add('is-visible');
      });
    },
    { threshold: 0.16, rootMargin: '0px 0px -40px 0px' }
  );
  document.querySelectorAll('.reveal-up, .reveal-left, .reveal-right').forEach((el, idx) => {
    el.style.transitionDelay = `${(idx % 2) * 90}ms`;
    revealObserver.observe(el);
  });

  // Typewriter "Stay for the Soul..."
  const visitSection = document.getElementById('visit-us');
  const typeTarget = document.getElementById('type-soul');
  if (visitSection && typeTarget) {
    let typed = false;
    new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting || typed) return;
          typed = true;
          const phrase = 'Stay for the Soul...';
          let i = 0;
          typeTarget.textContent = '';
          const iv = setInterval(() => {
            typeTarget.textContent += phrase.charAt(i++);
            if (i >= phrase.length) clearInterval(iv);
          }, 85);
        });
      },
      { threshold: 0.3 }
    ).observe(visitSection);
  }

  // Horizontal Food & Drinks Carousels (Buttons + Click-and-Drag!)
  document.querySelectorAll('.carousel-wrapper').forEach((wrapper) => {
    const left = wrapper.querySelector('.scroll-hint.left');
    const right = wrapper.querySelector('.scroll-hint.right');
    const box = wrapper.querySelector('.carousel-container');
    if (!left || !right || !box) return;

    const step = () => Math.min(380, box.clientWidth * 0.78);
    const update = () => {
      const max = box.scrollWidth - box.clientWidth;
      const atStart = box.scrollLeft <= 12;
      const atEnd = box.scrollLeft >= max - 12;
      left.style.opacity = atStart ? '0.25' : '1';
      left.style.pointerEvents = atStart ? 'none' : 'auto';
      right.style.opacity = atEnd ? '0.25' : '1';
      right.style.pointerEvents = atEnd ? 'none' : 'auto';
    };

    left.addEventListener('click', () => box.scrollBy({ left: -step(), behavior: 'smooth' }));
    right.addEventListener('click', () => box.scrollBy({ left: step(), behavior: 'smooth' }));
    box.addEventListener('scroll', update, { passive: true });
    window.addEventListener('load', update);
    update();

    let isDown = false;
    let startX = 0;
    let startScrollLeft = 0;

    box.addEventListener('mousedown', (e) => {
      isDown = true;
      box.classList.add('is-dragging');
      startX = e.pageX - box.offsetLeft;
      startScrollLeft = box.scrollLeft;
    });
    const stopDrag = () => {
      if (!isDown) return;
      isDown = false;
      box.classList.remove('is-dragging');
    };
    box.addEventListener('mouseleave', stopDrag);
    box.addEventListener('mouseup', stopDrag);
    box.addEventListener('mousemove', (e) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - box.offsetLeft;
      box.scrollLeft = startScrollLeft - (x - startX) * 1.35;
    });
  });

  // Lazy-mounted Google Map
  const mapMount = document.getElementById('map-mount');
  if (mapMount) {
    const obs = new IntersectionObserver(
      (entries, o) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        o.disconnect();
        const src = mapMount.getAttribute('data-map-src');
        if (!src) return;
        const iframe = document.createElement('iframe');
        iframe.src = src;
        iframe.title = 'Books and Bricks Café on Google Maps';
        iframe.loading = 'lazy';
        iframe.allowFullscreen = true;
        iframe.referrerPolicy = 'no-referrer-when-downgrade';
        mapMount.innerHTML = '';
        mapMount.appendChild(iframe);
      },
      { rootMargin: '500px 0px' }
    );
    obs.observe(mapMount);
  }

  // Lazy-mounted Elfsight Instagram Feed
  const instaMount = document.getElementById('instagram-feed-mount');
  if (instaMount) {
    const obs = new IntersectionObserver(
      (entries, o) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        o.disconnect();
        const s = document.createElement('script');
        s.src = 'https://static.elfsight.com/platform/platform.js';
        s.async = true;
        s.onload = () => setTimeout(resize, 900);
        document.body.appendChild(s);
      },
      { rootMargin: '500px 0px' }
    );
    obs.observe(instaMount);
  }

  // ----- Initialize -----
  resize();
  syncDirectorOnInit();
  startFramePreload();
  requestAnimationFrame(tick);
})();
