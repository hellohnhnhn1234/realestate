/**
 * ==========================================================================
 * THE EMIRAT DUBAI — ULTRA-RESPONSIVE SCROLLYTELLING ENGINE
 * Dynamic Frame Streaming, Touch & Desktop Scrubbing, Mobile Navigation & HUD
 * ==========================================================================
 */

(function () {
  'use strict';

  // --- CONFIGURATION & ASSET CONSTANTS ---
  const TOTAL_FRAMES = 192;
  const FRAME_PATH = index => `frames/frame_${(index + 1).toString().padStart(4, '0')}.jpg`;
  
  // Adaptive lerp factor: snappier on mobile touch, buttery smooth on desktop
  const isTouchDevice = () => ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  const GET_LERP_FACTOR = () => isTouchDevice() ? 0.14 : 0.085;
  const PRELOAD_WINDOW = 20; // Frames around target to fetch with high priority

  // --- FRAME CACHE & STATE ---
  const images = new Array(TOTAL_FRAMES).fill(null);
  const loading = new Set();
  const loaded = new Set();
  let totalLoadedCount = 0;

  // --- DOM ELEMENTS ---
  const canvas = document.getElementById('scrolly-canvas');
  const ctx = canvas.getContext('2d', { alpha: false }); // Optimize for opaque background
  const scrollySection = document.getElementById('hero-experience');
  const preloader = document.getElementById('preloader');
  const preloaderBar = document.getElementById('preloader-bar');
  const preloaderPercent = document.getElementById('preloader-percent');
  const preloaderFrames = document.getElementById('preloader-frames');

  // Vertical HUD & Floor Counter Elements
  const hudFloorNumber = document.getElementById('hud-floor-number');
  const verticalScrollTrack = document.getElementById('vertical-scroll-track');
  const verticalScrollFill = document.getElementById('vertical-scroll-fill');
  const verticalScrollThumb = document.getElementById('vertical-scroll-thumb');
  const verticalPercent = document.getElementById('vertical-percent');
  const sideMilestones = document.querySelectorAll('.side-milestone');
  const scrollHint = document.getElementById('scroll-hint');

  // Overlays
  const overlays = {
    ascent: document.getElementById('overlay-ascent'),
    foyer: document.getElementById('overlay-foyer'),
    living: document.getElementById('overlay-living'),
    terrace: document.getElementById('overlay-terrace'),
    pool: document.getElementById('overlay-pool')
  };

  // Navigation
  const mainNav = document.getElementById('main-nav');
  const navMenu = document.getElementById('nav-menu');
  const navToggle = document.getElementById('nav-toggle');
  const navLinks = document.querySelectorAll('.nav-link');

  // Sound Engine Elements
  const soundToggle = document.getElementById('sound-toggle');
  const soundLabel = document.getElementById('sound-label');

  // --- ENGINE STATE ---
  let isSiteReady = false;
  let currentFrame = 0;
  let targetFrame = 0;
  let renderedFrame = -1;
  let activeStageKey = '';
  let lastWindowWidth = window.innerWidth;
  let lastWindowHeight = window.innerHeight;

  // Key milestone frames
  const MILESTONE_FRAMES = [0, 55, 95, 135, 180];

  // --- ROOM STAGE DEFINITIONS ---
  const ROOM_STAGES = [
    {
      key: 'ascent',
      start: 0,
      end: 45,
      nodeIndex: 0,
      name: 'TOWER ASCENT'
    },
    {
      key: 'foyer',
      start: 46,
      end: 80,
      nodeIndex: 1,
      name: 'PRIVATE SKY FOYER'
    },
    {
      key: 'living',
      start: 81,
      end: 125,
      nodeIndex: 2,
      name: 'LIVING & MASTER SUITE'
    },
    {
      key: 'terrace',
      start: 126,
      end: 165,
      nodeIndex: 3,
      name: 'PANORAMIC TERRACE'
    },
    {
      key: 'pool',
      start: 166,
      end: 191,
      nodeIndex: 4,
      name: 'ROOFTOP INFINITY POOL'
    }
  ];

  // ==========================================================================
  // 1. SMART FRAME STREAMING & PRELOADING ENGINE
  // ==========================================================================
  function loadFrame(index, onSingleLoad) {
    if (index < 0 || index >= TOTAL_FRAMES) return;
    if (loaded.has(index) || loading.has(index) || images[index]) return;

    loading.add(index);
    const img = new Image();
    img.decoding = 'async';
    img.src = FRAME_PATH(index);

    img.onload = () => {
      loading.delete(index);
      loaded.add(index);
      images[index] = img;
      totalLoadedCount++;

      // Update preloader UI during initialization
      if (!isSiteReady) {
        updatePreloaderUI();
      }

      // If user is currently looking for this exact frame, render immediately
      const cur = Math.round(currentFrame);
      if (cur === index || Math.abs(cur - index) <= 1) {
        renderFrame(index);
      }

      if (onSingleLoad) onSingleLoad(index);
    };

    img.onerror = () => {
      loading.delete(index);
      loaded.add(index); // Mark handled to prevent repeated failed requests
      totalLoadedCount++;
    };
  }

  // Preload a sliding priority window around target frame
  function ensureWindowAround(target) {
    const center = Math.round(target);
    const start = Math.max(0, center - PRELOAD_WINDOW);
    const end = Math.min(TOTAL_FRAMES - 1, center + PRELOAD_WINDOW);

    // Prioritize center outward
    loadFrame(center);
    for (let offset = 1; offset <= PRELOAD_WINDOW; offset++) {
      if (center + offset <= end) loadFrame(center + offset);
      if (center - offset >= start) loadFrame(center - offset);
    }
  }

  // Return the closest loaded frame to avoid any black frame or static stutter
  function nearestLoadedFrame(target) {
    const t = Math.round(target);
    if (images[t] && images[t].complete && images[t].naturalWidth > 0) return t;

    for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
      const hi = t + offset;
      if (hi < TOTAL_FRAMES && images[hi] && images[hi].complete && images[hi].naturalWidth > 0) {
        return hi;
      }
      const lo = t - offset;
      if (lo >= 0 && images[lo] && images[lo].complete && images[lo].naturalWidth > 0) {
        return lo;
      }
    }
    return 0;
  }

  // Background progressive loader that fills all 192 frames during idle time
  let bgLoadIndex = 0;
  function startBackgroundStreaming() {
    const loadNextBatch = () => {
      let loadedInBatch = 0;
      while (bgLoadIndex < TOTAL_FRAMES && loadedInBatch < 4) {
        if (!loaded.has(bgLoadIndex) && !loading.has(bgLoadIndex)) {
          loadFrame(bgLoadIndex);
          loadedInBatch++;
        }
        bgLoadIndex++;
      }

      if (bgLoadIndex < TOTAL_FRAMES) {
        if ('requestIdleCallback' in window) {
          window.requestIdleCallback(loadNextBatch, { timeout: 200 });
        } else {
          setTimeout(loadNextBatch, 50);
        }
      }
    };

    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(loadNextBatch, { timeout: 500 });
    } else {
      setTimeout(loadNextBatch, 100);
    }
  }

  // Update Preloader Visual Indicators
  function updatePreloaderUI() {
    // Initial threshold: First 15 frames + milestones are enough to start smoothly
    const threshold = 16;
    const progress = Math.min(Math.round((totalLoadedCount / threshold) * 100), 100);

    if (preloaderBar) preloaderBar.style.width = `${progress}%`;
    if (preloaderPercent) preloaderPercent.textContent = `${progress}%`;
    if (preloaderFrames) preloaderFrames.textContent = `${totalLoadedCount} / ${TOTAL_FRAMES} ASSETS`;
  }

  function initPreloader() {
    // 1. Immediately load frame 0 and milestone anchors
    loadFrame(0);
    MILESTONE_FRAMES.forEach(loadFrame);

    // 2. Preload the first 16 frames for immediate entrance scrubbing
    for (let i = 1; i <= 16; i++) {
      loadFrame(i);
    }

    const unlockSite = () => {
      if (isSiteReady) return;
      isSiteReady = true;

      resizeCanvas();
      renderFrame(0);
      updateStageOnScroll();

      if (preloader) {
        preloader.classList.add('fade-out');
        setTimeout(() => {
          preloader.style.display = 'none';
        }, 850);
      }
      document.body.classList.remove('is-loading');

      // Begin loading remaining frames in the background
      startBackgroundStreaming();
    };

    // Check if initial batch is ready
    let checkInterval = setInterval(() => {
      if (images[0] && images[0].complete && totalLoadedCount >= 6) {
        clearInterval(checkInterval);
        unlockSite();
      }
    }, 50);

    // Safety timeout: unlock in at most 1.8s so user never waits
    setTimeout(() => {
      clearInterval(checkInterval);
      unlockSite();
    }, 1800);
  }

  // ==========================================================================
  // 2. CANVAS SIZING & RETINA COVER FIT
  // ==========================================================================
  function resizeCanvas() {
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const displayWidth = window.innerWidth;
    const displayHeight = window.innerHeight;

    const newWidth = Math.round(displayWidth * dpr);
    const newHeight = Math.round(displayHeight * dpr);

    if (canvas.width !== newWidth || canvas.height !== newHeight) {
      canvas.width = newWidth;
      canvas.height = newHeight;
      renderedFrame = -1; // Force re-render
      renderFrame(Math.round(currentFrame));
    }
  }

  function renderFrame(index) {
    if (!ctx || !canvas) return;

    let targetIdx = index;
    let img = images[targetIdx];

    // If target frame is not loaded yet, fallback to nearest loaded frame
    if (!img || !img.complete || img.naturalWidth === 0) {
      targetIdx = nearestLoadedFrame(targetIdx);
      img = images[targetIdx];
    }

    if (!img || !img.complete || img.naturalWidth === 0) return;

    renderedFrame = targetIdx;

    // Cover fit mathematics: maintain 16:9 aspect ratio across any screen
    const imgAspect = 1280 / 720;
    const canvasAspect = canvas.width / canvas.height;

    let drawWidth, drawHeight, offsetX, offsetY;

    if (canvasAspect > imgAspect) {
      drawWidth = canvas.width;
      drawHeight = canvas.width / imgAspect;
      offsetX = 0;
      offsetY = (canvas.height - drawHeight) / 2;
    } else {
      drawHeight = canvas.height;
      drawWidth = canvas.height * imgAspect;
      offsetX = (canvas.width - drawWidth) / 2;
      offsetY = 0;
    }

    ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
  }

  // ==========================================================================
  // 3. BUTTERY-SMOOTH LERP ANIMATION LOOP
  // ==========================================================================
  function animationTick() {
    const delta = targetFrame - currentFrame;
    const lerpFactor = GET_LERP_FACTOR();

    if (Math.abs(delta) > 0.001) {
      currentFrame += delta * lerpFactor;
      const frameToDraw = Math.min(TOTAL_FRAMES - 1, Math.max(0, Math.round(currentFrame)));

      if (frameToDraw !== renderedFrame) {
        renderFrame(frameToDraw);
      }
    }

    requestAnimationFrame(animationTick);
  }

  // ==========================================================================
  // 4. SCROLL PROGRESSION & HUD SYNCHRONIZATION
  // ==========================================================================
  function updateStageOnScroll() {
    if (!scrollySection) return;

    const rect = scrollySection.getBoundingClientRect();
    const scrollDistance = rect.height - window.innerHeight;

    let scrollFraction = 0;
    if (scrollDistance > 0) {
      scrollFraction = Math.min(Math.max(-rect.top / scrollDistance, 0), 1);
    }

    // Target frame for lerp engine
    targetFrame = scrollFraction * (TOTAL_FRAMES - 1);

    // Dynamically prioritize preloading window around the new target frame
    ensureWindowAround(targetFrame);

    // Update Vertical Scroll HUD
    const progressPercent = Math.round(scrollFraction * 100);
    if (verticalScrollFill) verticalScrollFill.style.height = `${progressPercent}%`;
    if (verticalScrollThumb) verticalScrollThumb.style.top = `${progressPercent}%`;
    if (verticalPercent) verticalPercent.textContent = `${progressPercent.toString().padStart(2, '0')}%`;

    // Hide scroll hint once user begins scrolling
    if (scrollHint) {
      if (scrollFraction > 0.02) {
        scrollHint.classList.add('hidden');
      } else {
        scrollHint.classList.remove('hidden');
      }
    }

    // Determine active room stage
    const activeFrame = Math.round(targetFrame);
    let currentStage = ROOM_STAGES[0];

    for (let i = 0; i < ROOM_STAGES.length; i++) {
      if (activeFrame >= ROOM_STAGES[i].start && activeFrame <= ROOM_STAGES[i].end) {
        currentStage = ROOM_STAGES[i];
        break;
      }
    }

    // Synchronize Room Text Overlays
    if (currentStage.key !== activeStageKey) {
      activeStageKey = currentStage.key;

      Object.keys(overlays).forEach(key => {
        if (overlays[key]) {
          if (key === currentStage.key) {
            overlays[key].classList.add('active');
          } else {
            overlays[key].classList.remove('active');
          }
        }
      });

      // Update Vertical Milestone Nodes
      sideMilestones.forEach((node, idx) => {
        if (idx === currentStage.nodeIndex) {
          node.classList.add('active');
        } else {
          node.classList.remove('active');
        }
      });
    }

    // Dynamic Floor Counter
    if (activeFrame <= 45) {
      const ascentRatio = activeFrame / 45;
      const currentLevel = Math.max(1, Math.round(1 + ascentRatio * 91));
      if (hudFloorNumber) hudFloorNumber.textContent = currentLevel.toString().padStart(2, '0');
    } else {
      if (hudFloorNumber) hudFloorNumber.textContent = '92';
    }
  }

  // ==========================================================================
  // 5. VERTICAL SCROLL TRACK & TOUCH/MOUSE SCRUBBING
  // ==========================================================================
  function scrollToFrame(targetFrameVal) {
    if (!scrollySection) return;
    const targetFraction = targetFrameVal / (TOTAL_FRAMES - 1);
    const scrollDistance = scrollySection.offsetHeight - window.innerHeight;
    const targetScrollY = scrollySection.offsetTop + (targetFraction * scrollDistance);

    // Preload target area immediately
    ensureWindowAround(targetFrameVal);

    window.scrollTo({
      top: targetScrollY,
      behavior: 'smooth'
    });
  }

  // Milestone Buttons
  sideMilestones.forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const targetFrameVal = parseInt(btn.getAttribute('data-frame'), 10);
      scrollToFrame(targetFrameVal);
    });
  });

  // Vertical Track Scrubber (Mouse & Touch Drag)
  let isDraggingVertical = false;

  function handleScrubberMove(clientY) {
    if (!verticalScrollTrack || !scrollySection) return;
    const rect = verticalScrollTrack.getBoundingClientRect();
    const clickY = Math.min(Math.max(clientY - rect.top, 0), rect.height);
    const fraction = rect.height > 0 ? clickY / rect.height : 0;
    const scrollDistance = scrollySection.offsetHeight - window.innerHeight;
    const targetScrollY = scrollySection.offsetTop + (fraction * scrollDistance);

    ensureWindowAround(fraction * (TOTAL_FRAMES - 1));

    window.scrollTo({
      top: targetScrollY,
      behavior: 'auto'
    });
  }

  if (verticalScrollTrack) {
    // Mouse events
    verticalScrollTrack.addEventListener('mousedown', e => {
      isDraggingVertical = true;
      handleScrubberMove(e.clientY);
      e.preventDefault();
    });

    // Touch events for mobile & tablet
    verticalScrollTrack.addEventListener('touchstart', e => {
      isDraggingVertical = true;
      if (e.touches && e.touches[0]) {
        handleScrubberMove(e.touches[0].clientY);
      }
      e.preventDefault();
    }, { passive: false });
  }

  window.addEventListener('mousemove', e => {
    if (isDraggingVertical) {
      handleScrubberMove(e.clientY);
    }
  });

  window.addEventListener('touchmove', e => {
    if (isDraggingVertical && e.touches && e.touches[0]) {
      handleScrubberMove(e.touches[0].clientY);
      e.preventDefault();
    }
  }, { passive: false });

  window.addEventListener('mouseup', () => {
    isDraggingVertical = false;
  });

  window.addEventListener('touchend', () => {
    isDraggingVertical = false;
  });

  // ==========================================================================
  // 6. MOBILE HAMBURGER MENU & RESPONSIVE NAVIGATION
  // ==========================================================================
  function toggleMobileMenu(forceClose) {
    if (!navMenu || !navToggle) return;
    const shouldOpen = forceClose === undefined ? !navMenu.classList.contains('is-open') : !forceClose;

    if (shouldOpen) {
      navMenu.classList.add('is-open');
      navToggle.classList.add('is-active');
      navToggle.setAttribute('aria-expanded', 'true');
      document.body.classList.add('nav-open');
    } else {
      navMenu.classList.remove('is-open');
      navToggle.classList.remove('is-active');
      navToggle.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('nav-open');
    }
  }

  if (navToggle) {
    navToggle.addEventListener('click', e => {
      e.stopPropagation();
      toggleMobileMenu();
    });
  }

  // Close mobile nav when clicking any nav link
  navLinks.forEach(link => {
    link.addEventListener('click', () => {
      toggleMobileMenu(true);
    });
  });

  // Close when clicking outside menu on mobile
  document.addEventListener('click', e => {
    if (navMenu && navMenu.classList.contains('is-open')) {
      if (!navMenu.contains(e.target) && !navToggle.contains(e.target)) {
        toggleMobileMenu(true);
      }
    }
  });

  // Close mobile menu on Escape key
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      toggleMobileMenu(true);
      closeModal();
    }
  });

  // ==========================================================================
  // 7. AMBIENT SOUND ENGINE (WEB AUDIO API)
  // ==========================================================================
  let audioCtx = null;
  let isSoundActive = false;
  let masterGain = null;

  function initAudioEngine() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContext();

      masterGain = audioCtx.createGain();
      masterGain.gain.setValueAtTime(0.001, audioCtx.currentTime);
      masterGain.connect(audioCtx.destination);

      const frequencies = [77.78, 116.54, 155.56, 233.08, 311.13, 466.16];

      frequencies.forEach(freq => {
        const osc = audioCtx.createOscillator();
        const filter = audioCtx.createBiquadFilter();
        const gain = audioCtx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(450, audioCtx.currentTime);

        gain.gain.setValueAtTime(0.04 / frequencies.length, audioCtx.currentTime);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain);

        osc.start();
      });
    } catch (e) {
      console.warn('Web Audio not supported or restricted', e);
    }
  }

  function toggleSound() {
    if (!audioCtx) {
      initAudioEngine();
    }

    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    isSoundActive = !isSoundActive;

    if (isSoundActive) {
      if (soundToggle) soundToggle.classList.add('is-active');
      if (soundLabel) soundLabel.textContent = 'SOUND ON';
      if (masterGain && audioCtx) {
        masterGain.gain.linearRampToValueAtTime(0.25, audioCtx.currentTime + 1.5);
      }
    } else {
      if (soundToggle) soundToggle.classList.remove('is-active');
      if (soundLabel) soundLabel.textContent = 'SOUND OFF';
      if (masterGain && audioCtx) {
        masterGain.gain.linearRampToValueAtTime(0.0001, audioCtx.currentTime + 1.0);
      }
    }
  }

  if (soundToggle) soundToggle.addEventListener('click', toggleSound);

  // ==========================================================================
  // 8. INTERACTIVE FLOOR PLAN EXPLORER TABS
  // ==========================================================================
  const planTabs = document.querySelectorAll('.plan-tab');
  const planSheets = document.querySelectorAll('.plan-sheet');

  planTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const targetPlan = tab.getAttribute('data-plan');

      planTabs.forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      planSheets.forEach(s => s.classList.remove('active'));

      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      const targetSheet = document.getElementById(targetPlan);
      if (targetSheet) targetSheet.classList.add('active');
    });
  });

  // Hotspot Click Feedback
  document.querySelectorAll('.plan-hotspot').forEach(hotspot => {
    hotspot.addEventListener('click', () => {
      const room = hotspot.getAttribute('data-room');
      const roomInfo = {
        foyer: 'Private Sky Foyer · 24’ × 18’ with Italian Statuario Marble & Direct Biometric Lift',
        living: 'Grand Living Salon & Kitchen · 42’ × 28’ with 14ft Double Height Ceilings',
        terrace: 'Wrap-Around Sky Terrace · 4,650 SQ FT Open-Air Horizon with Glass Balustrades'
      };
      if (roomInfo[room]) {
        alert(roomInfo[room]);
      }
    });
  });

  // ==========================================================================
  // 9. VIP REGISTER OF INTEREST FORM & CONFIRMATION MODAL
  // ==========================================================================
  const vipForm = document.getElementById('vip-register-form');
  const successModal = document.getElementById('success-modal');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const modalDismissBtn = document.getElementById('modal-dismiss-btn');
  const modalDownloadBtn = document.getElementById('modal-download-btn');
  const modalUserName = document.getElementById('modal-user-name');

  if (vipForm) {
    vipForm.addEventListener('submit', e => {
      e.preventDefault();

      const firstName = document.getElementById('first-name').value.trim();
      const lastName = document.getElementById('last-name').value.trim();
      const email = document.getElementById('email').value.trim();
      const phone = document.getElementById('phone').value.trim();

      if (!firstName || !lastName || !email || !phone) {
        alert('Please complete all required fields with your contact details.');
        return;
      }

      if (modalUserName) {
        modalUserName.textContent = `${firstName.toUpperCase()} ${lastName.toUpperCase()}`;
      }
      if (successModal) {
        successModal.classList.add('is-open');
        successModal.setAttribute('aria-hidden', 'false');
      }

      vipForm.reset();
    });
  }

  function closeModal() {
    if (successModal) {
      successModal.classList.remove('is-open');
      successModal.setAttribute('aria-hidden', 'true');
    }
  }

  if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeModal);
  if (modalDismissBtn) modalDismissBtn.addEventListener('click', closeModal);
  if (successModal) {
    const backdrop = successModal.querySelector('.modal-backdrop');
    if (backdrop) backdrop.addEventListener('click', closeModal);
  }

  if (modalDownloadBtn) {
    modalDownloadBtn.addEventListener('click', () => {
      alert('The confidential digital brochure for The Emirat Dubai has been queued. Our concierge team will transmit the protected dossier to your email.');
      closeModal();
    });
  }

  // ==========================================================================
  // 10. NAVBAR SCROLL STYLING & ACTIVE NAV LINKS
  // ==========================================================================
  function handleNavbarScroll() {
    if (window.scrollY > 40) {
      if (mainNav) mainNav.classList.add('scrolled');
    } else {
      if (mainNav) mainNav.classList.remove('scrolled');
    }

    const sections = [
      { id: 'hero-experience', nav: 'experience' },
      { id: 'overview-narrative', nav: 'overview' },
      { id: 'specs-section', nav: 'specs' },
      { id: 'amenities-section', nav: 'amenities' },
      { id: 'floorplans-section', nav: 'floorplans' },
      { id: 'register-section', nav: 'register' }
    ];

    const scrollPos = window.scrollY + 180;

    sections.forEach(sec => {
      const el = document.getElementById(sec.id);
      if (el) {
        const top = el.offsetTop;
        const height = el.offsetHeight;
        if (scrollPos >= top && scrollPos < top + height) {
          navLinks.forEach(link => {
            if (link.getAttribute('data-nav') === sec.nav) {
              link.classList.add('active');
            } else {
              link.classList.remove('active');
            }
          });
        }
      }
    });
  }

  // ==========================================================================
  // 11. EVENT LISTENERS & RESIZE HANDLING
  // ==========================================================================
  window.addEventListener('scroll', () => {
    updateStageOnScroll();
    handleNavbarScroll();
  }, { passive: true });

  // Debounced/intelligent resize: filter out mobile address bar hide/show jitter
  window.addEventListener('resize', () => {
    const newWidth = window.innerWidth;
    const newHeight = window.innerHeight;

    // Only resize canvas if width changed or height changed significantly (e.g. rotation)
    const widthChanged = newWidth !== lastWindowWidth;
    const heightChangedSubstantially = Math.abs(newHeight - lastWindowHeight) > 85;

    if (widthChanged || heightChangedSubstantially) {
      lastWindowWidth = newWidth;
      lastWindowHeight = newHeight;
      resizeCanvas();
      updateStageOnScroll();
    }
  });

  // Orientation change on tablets and phones
  window.addEventListener('orientationchange', () => {
    setTimeout(() => {
      lastWindowWidth = window.innerWidth;
      lastWindowHeight = window.innerHeight;
      resizeCanvas();
      updateStageOnScroll();
    }, 150);
  });

  // Start preloader & animation tick
  initPreloader();
  requestAnimationFrame(animationTick);

})();
