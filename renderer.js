// ─── The Menace Desktop Pet — Renderer ──────────────────────────────────────
// State machine + game loop + all menace behaviors

(async function () {
  'use strict';

  // ─── DOM Refs ──────────────────────────────────────────────────────────
  const petEl = document.getElementById('pet');
  const spriteEl = document.getElementById('pet-sprite');
  const effectsEl = document.getElementById('effects');
  
  // UI Layer DOM Refs
  const uiLayerEl = document.getElementById('ui-layer');
  const menuToggleBtn = document.getElementById('menu-toggle');
  const statsMenuEl = document.getElementById('stats-menu');
  const statMoodFillEl = document.getElementById('stat-mood-fill');
  const statHungerFillEl = document.getElementById('stat-hunger-fill');
  const btnDropFood = document.getElementById('btn-drop-food');
  const btnNap = document.getElementById('btn-nap');
  const btnQuit = document.getElementById('btn-quit');
  const btnWaterGun = document.getElementById('btn-water-gun');
  const menaceAlertContainer = document.getElementById('menace-alert-container');
  
  // Settings Panel DOM Refs
  const btnSettings = document.getElementById('btn-settings');
  const settingsOverlay = document.getElementById('settings-overlay');
  const btnCloseSettings = document.getElementById('btn-close-settings');
  const toggleSound = document.getElementById('toggle-sound');
  const rangeFrequency = document.getElementById('range-frequency');
  const freqValDisplay = document.getElementById('freq-val');
  
  // Behavior Checks
  const chkBehaviors = {
    cursorHeist: document.getElementById('chk-cursorHeist'),
    windowNudge: document.getElementById('chk-windowNudge'),
    muddyWalk: document.getElementById('chk-muddyWalk'),
    theDistraction: document.getElementById('chk-theDistraction'),
    clipboardThief: document.getElementById('chk-clipboardThief'),
    keyboardHijack: document.getElementById('chk-keyboardHijack'),
  };

  // ─── Settings / State Management ───────────────────────────────────────
  const DEFAULT_CONFIG = {
    soundEnabled: true,
    menaceFrequency: 1.0,
    enabledBehaviors: {
      cursorHeist: true,
      windowNudge: true,
      muddyWalk: true,
      theDistraction: true,
      clipboardThief: true,
      keyboardHijack: true,
    }
  };

  let CONFIG = { ...DEFAULT_CONFIG };
  try {
    const saved = localStorage.getItem('menaceConfig');
    if (saved) {
      // Merge with defaults to prevent crashes on new properties
      const parsed = JSON.parse(saved);
      CONFIG = { ...DEFAULT_CONFIG, ...parsed };
      CONFIG.enabledBehaviors = { ...DEFAULT_CONFIG.enabledBehaviors, ...(parsed.enabledBehaviors || {}) };
    }
  } catch (e) {
    console.warn('Failed to load settings:', e);
  }

  function saveConfig() {
    localStorage.setItem('menaceConfig', JSON.stringify(CONFIG));
  }

  // ─── Config ────────────────────────────────────────────────────────────
  const PET_SIZE = 64;
  const WALK_SPEED = 1.5;
  const GRAVITY = 0.5;
  const GROUND_EXTRA = 0;
  const FOOTPRINT_STEP_DISTANCE = 35; // drop a footprint every 35px walked

  // Menace chance factors in BOTH hunger and mood
  function getMenaceChance() {
    if (pet.menaceDisabledUntil && Date.now() < pet.menaceDisabledUntil) {
      return 0; // Timeout from water gun
    }

    let base = 0.5;
    // Hunger influence
    if (pet.hunger >= 60) base -= 0.15;
    else if (pet.hunger < 30) base += 0.2;
    // Mood influence
    if (pet.mood >= 65) base -= 0.15;
    else if (pet.mood < 35) base += 0.2;
    
    // Apply user settings multiplier
    const finalChance = Math.max(0.05, Math.min(0.95, base)) * CONFIG.menaceFrequency;
    return finalChance;
  }

  // Walk speed: hyper mode doubles, angry mood adds 25%
  function getWalkSpeed() {
    let speed = WALK_SPEED;
    if (pet.mood < 35) speed *= 1.25; // angry = faster
    if (pet.isHyper) speed *= 2;
    return speed;
  }

  // Mood tier helper
  function getMoodTier() {
    if (pet.mood >= 65) return 'happy';
    if (pet.mood >= 35) return 'neutral';
    return 'angry';
  }

  // ─── Screen Info ───────────────────────────────────────────────────────
  let screenW = window.innerWidth;
  let screenH = window.innerHeight;

  try {
    const size = await window.menaceAPI.getScreenSize();
    screenW = size.width;
    screenH = size.height;
  } catch (e) {
    console.warn('Could not get screen size, using window size.');
  }

  // ─── Pet State ─────────────────────────────────────────────────────────
  const pet = {
    x: Math.random() * (screenW - PET_SIZE),
    y: screenH - PET_SIZE - GROUND_EXTRA,
    vx: 0,
    vy: 0,
    grounded: true,
    state: 'idle',
    stateTimer: 0,
    facingLeft: false,
    isDragging: false,
    dragOffsetX: 0,
    dragOffsetY: 0,
    menaceLocked: false,
    walkDistSinceLastFootprint: 0,
    footprintStepIndex: 0,
    // ─── Feeding System ────────────────────────
    hunger: 70,            // 0–100
    isHyper: false,        // coffee speed boost
    foodMenuOpen: false,   // radial menu state
    lastStarvationReact: 0, // timestamp of last starvation emoji
    // ─── Mood System ─────────────────────────────
    mood: 50,              // 0–100
    lastInteractionTime: Date.now(), // for ignore timer
    // ─── Sound System ────────────────────────────
    soundEnabled: true,
    // ─── Punishment ──────────────────────────────
    menaceDisabledUntil: 0,
  };

  let waterGunMode = false;
  let breadcrumbMode = false;
  let activeBreadcrumb = null;

  // ─── Audio Setup ───────────────────────────────────────────────────────
  const sounds = {
    squeak: new Audio('./assets/mixkit-rubber-duck-squeak-1014.wav'),
    boing: new Audio('./assets/mixkit-boing-hit-sound-2894.wav'),
    pop: new Audio('./assets/mixkit-hard-pop-click-2364.wav'),
    whistle: new Audio('./assets/mixkit-cartoon-falling-whistle-395.wav'),
  };

  // Lower volume for looping falling whistle
  sounds.whistle.volume = 0.5;
  sounds.pop.volume = 0.6;
  sounds.squeak.volume = 0.7;

  function playSound(soundName, loop = false) {
    if (!CONFIG.soundEnabled || !sounds[soundName]) return;
    
    // If not looping, clone node to allow overlapping identical sounds
    if (!loop) {
      const clone = sounds[soundName].cloneNode();
      clone.volume = sounds[soundName].volume;
      clone.play().catch(e => console.warn('Audio play blocked:', e));
    } else {
      sounds[soundName].loop = true;
      // only play if it's not already playing
      if (sounds[soundName].paused) {
        sounds[soundName].play().catch(e => console.warn('Audio play blocked:', e));
      }
    }
  }

  function stopSound(soundName) {
    if (!sounds[soundName]) return;
    sounds[soundName].pause();
    sounds[soundName].currentTime = 0;
  }

  // Load sprite
  spriteEl.style.backgroundImage = `url('./assets/pet.png')`;

  // ─── Click-Through Logic ───────────────────────────────────────────────
  function setIgnoreMouseEvents(ignore) {
    window.menaceAPI.setIgnoreMouseEvents(ignore, { forward: true });
  }

  function isInteractiveMode() {
    return waterGunMode || breadcrumbMode || pet.foodMenuOpen;
  }

  // Pet container click block
  petEl.addEventListener('mouseenter', () => setIgnoreMouseEvents(false));
  petEl.addEventListener('mouseleave', () => {
    if (!isInteractiveMode() && !pet.uiMenuHovered) setIgnoreMouseEvents(true);
  });

  // UI layer click block
  uiLayerEl.addEventListener('mouseenter', () => {
    pet.uiMenuHovered = true;
    setIgnoreMouseEvents(false);
  });
  uiLayerEl.addEventListener('mouseleave', () => {
    pet.uiMenuHovered = false;
    if (!petEl.matches(':hover') && !isInteractiveMode()) setIgnoreMouseEvents(true);
  });

  // Global cancel for modes
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      waterGunMode = false;
      breadcrumbMode = false;
      document.body.classList.remove('water-gun-mode', 'breadcrumb-mode');
      if (!pet.uiMenuHovered && !petEl.matches(':hover')) {
        setIgnoreMouseEvents(true);
      }
    }
  });

  // ─── Floating Menu Logic ───────────────────────────────────────────────
  let menuOpen = false;
  menuToggleBtn.addEventListener('click', () => {
    playSound('pop');
    menuOpen = !menuOpen;
    if (menuOpen) {
      statsMenuEl.classList.remove('hidden');
    } else {
      statsMenuEl.classList.add('hidden');
      settingsOverlay.classList.add('hidden'); // auto-close settings
    }
  });

  // ─── Settings Panel Logic ──────────────────────────────────────────────
  function initSettings() {
    // Sync DOM with CONFIG
    toggleSound.checked = CONFIG.soundEnabled;
    rangeFrequency.value = CONFIG.menaceFrequency;
    freqValDisplay.textContent = Number(CONFIG.menaceFrequency).toFixed(1);

    for (const [key, el] of Object.entries(chkBehaviors)) {
      if (el) el.checked = CONFIG.enabledBehaviors[key];
    }

    // Wiring events
    btnSettings.addEventListener('click', () => {
      playSound('pop');
      statsMenuEl.classList.add('hidden');
      settingsOverlay.classList.remove('hidden');
    });

    btnCloseSettings.addEventListener('click', () => {
      playSound('pop');
      settingsOverlay.classList.add('hidden');
      statsMenuEl.classList.remove('hidden');
    });

    toggleSound.addEventListener('change', (e) => {
      CONFIG.soundEnabled = e.target.checked;
      saveConfig();
      if (CONFIG.soundEnabled) playSound('pop');
    });

    rangeFrequency.addEventListener('input', (e) => {
      const val = Number(e.target.value);
      freqValDisplay.textContent = val.toFixed(1);
      CONFIG.menaceFrequency = val;
      saveConfig();
    });

    for (const [key, el] of Object.entries(chkBehaviors)) {
      if (!el) continue;
      el.addEventListener('change', (e) => {
        CONFIG.enabledBehaviors[key] = e.target.checked;
        saveConfig();
        playSound('pop');
      });
    }
  }
  initSettings();

  btnNap.addEventListener('click', () => {
    playSound('pop');
    if (pet.state !== 'sleep') {
      setState('sleep');
    }
  });

  btnDropFood.addEventListener('click', () => {
    playSound('pop');
    breadcrumbMode = !breadcrumbMode;
    waterGunMode = false; // mutually exclusive
    document.body.classList.remove('water-gun-mode');
    document.body.classList.toggle('breadcrumb-mode', breadcrumbMode);
    
    if (breadcrumbMode) setIgnoreMouseEvents(false);

    statsMenuEl.classList.add('hidden');
    menuOpen = false;
  });

  btnWaterGun.addEventListener('click', () => {
    playSound('pop');
    waterGunMode = !waterGunMode;
    breadcrumbMode = false; // mutually exclusive
    document.body.classList.remove('breadcrumb-mode');
    document.body.classList.toggle('water-gun-mode', waterGunMode);
    
    if (waterGunMode) setIgnoreMouseEvents(false);

    // Close the menu automatically so they can shoot
    statsMenuEl.classList.add('hidden');
    menuOpen = false;
  });

  btnQuit.addEventListener('click', () => {
    playSound('pop');
    window.menaceAPI.quitApp();
  });

  // ─── Drag & Drop + Double-Click ────────────────────────────────────────
  let clickCount = 0;
  let clickTimer = null;
  let dragStarted = false;

  petEl.addEventListener('mousedown', (e) => {
    if (e.button === 2) return; // ignore right-click
    
    // ──────────────── WATER GUN INTERCEPT ────────────────
    if (waterGunMode) {
      // Create Splash
      const splash = document.createElement('div');
      splash.className = 'water-splash';
      splash.style.left = `${e.clientX - 6}px`;
      splash.style.top = `${e.clientY - 6}px`;
      document.body.appendChild(splash);
      setTimeout(() => splash.remove(), 400);

      playSound('pop');
      
      // Reaction
      petEl.classList.add('wet-duck');
      setTimeout(() => petEl.classList.remove('wet-duck'), 4000); // stay wet for 4s
      
      changeMood(-20); // big mood drop!
      showReaction('💧');
      
      // Time-out the menace actions for 60 seconds
      pet.menaceDisabledUntil = Date.now() + 60000;
      
      // Turn off water gun mode
      waterGunMode = false;
      document.body.classList.remove('water-gun-mode');
      if (!pet.uiMenuHovered && !petEl.matches(':hover')) {
        setIgnoreMouseEvents(true);
      }

      // Make duck run away
      pet.menaceLocked = false;
      setState('walk');
      pet.isHyper = true; // zoom!
      setTimeout(() => pet.isHyper = false, 3000); // 3 seconds of hyper running away
      
      return; // Stop drag from starting
    }
    // ─────────────────────────────────────────────────────

    dragStarted = false;
    pet.dragOffsetX = e.clientX - pet.x;
    pet.dragOffsetY = e.clientY - pet.y;

    // Start drag after a tiny delay to allow double-click detection
    const startX = e.clientX;
    const startY = e.clientY;
    
    pet.lastDragX = startX;
    pet.lastDragY = startY;
    pet.lastDragTime = performance.now();

    const onMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        // Real drag started
        dragStarted = true;
        pet.isDragging = true;
        pet.menaceLocked = false;
        pet.state = 'dragging';
        pet.vx = 0;
        updatePetClass('state-idle');
        petEl.style.cursor = 'grabbing';
        window.removeEventListener('mousemove', onMove);
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });

  window.addEventListener('mousemove', (e) => {
    if (pet.isDragging) {
      pet.x = e.clientX - pet.dragOffsetX;
      pet.y = e.clientY - pet.dragOffsetY;

      // Track Velocity
      const now = performance.now();
      const dt = now - pet.lastDragTime;
      if (dt > 0) {
        // Simple velocity (pixels per ms) scaled to roughly match our loop speed
        pet.vx = ((e.clientX - pet.lastDragX) / dt) * 15;
        pet.vy = ((e.clientY - pet.lastDragY) / dt) * 15;
      }
      pet.lastDragX = e.clientX;
      pet.lastDragY = e.clientY;
      pet.lastDragTime = now;
    }
  });

  window.addEventListener('mouseup', () => {
    if (pet.isDragging) {
      pet.isDragging = false;
      // Cap max yeet velocity to avoid crazy speeds
      pet.vx = Math.max(-50, Math.min(50, pet.vx));
      pet.vy = Math.max(-50, Math.min(50, pet.vy));
      
      petEl.style.cursor = 'grab';
      window.menaceAPI.setIgnoreMouseEvents(true, { forward: true });
      changeMood(-5); // being grabbed is annoying
      setState('falling');
    }
  });

  // Double-click detection via click event
  petEl.addEventListener('click', (e) => {
    if (dragStarted) return; // was a drag, not a click
    clickCount++;
    if (clickCount === 1) {
      clickTimer = setTimeout(() => {
        clickCount = 0;
        // Single click = petting!
        if (pet.state !== 'dragging' && pet.state !== 'falling') {
          const petReactions = ['💕', '✨', '😊', '🦆'];
          showReaction(petReactions[Math.floor(Math.random() * petReactions.length)]);
          changeMood(5);
          playSound('squeak');
        }
      }, 300);
    } else if (clickCount === 2) {
      clearTimeout(clickTimer);
      clickCount = 0;
      // Pet gets startled — jumps up!
      if (pet.state !== 'dragging' && pet.state !== 'falling') {
        pet.menaceLocked = false;
        pet.vy = -10;
        showReaction('❗');
        changeMood(-10);
        playSound('boing');
        setState('falling');
      }
    }
  });

  // ─── Right-click → Radial Food Menu ──────────────────────────────────
  petEl.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (pet.foodMenuOpen) {
      closeFoodMenu();
    } else {
      openFoodMenu();
    }
  });

  window.addEventListener('mousedown', (e) => {
    if (breadcrumbMode && e.button === 0) {
      if (uiLayerEl.contains(e.target) || petEl.contains(e.target)) return; // don't drop on UI or pet directly

      breadcrumbMode = false;
      document.body.classList.remove('breadcrumb-mode');
      
      if (!pet.uiMenuHovered && !petEl.matches(':hover')) {
        setIgnoreMouseEvents(true);
      }
      
      // If one already exists, remove it
      if (activeBreadcrumb && activeBreadcrumb.el) {
        activeBreadcrumb.el.remove();
      }

      const crumbEl = document.createElement('div');
      crumbEl.className = 'breadcrumb-item';
      crumbEl.textContent = '🍞';
      
      // Starting position
      let cx = e.clientX - 12;
      let cy = e.clientY - 12;
      crumbEl.style.left = `${cx}px`;
      crumbEl.style.top = `${cy}px`;
      
      document.body.appendChild(crumbEl);
      playSound('pop');

      activeBreadcrumb = {
        el: crumbEl,
        x: cx,
        y: cy,
        vy: 0,
        grounded: false
      };
      
      pet.menaceLocked = false;
      setState('chasingFood');
    }
  });

  // ─── State Machine ─────────────────────────────────────────────────────
  const STATES = {
    idle: {
      enter() {
        // Angry pets are more restless (shorter idle)
        pet.stateTimer = pet.mood < 35 ? randomRange(1000, 3000) : randomRange(2000, 5000);
        pet.vx = 0;
        updatePetClass('state-idle');
      },
      update(dt) {
        pet.stateTimer -= dt;
        if (pet.stateTimer <= 0) {
          const roll = Math.random();
          if (roll < 0.15) {
            setState('sleep');
          } else {
            setState('walk');
          }
        }
      },
    },

    sleep: {
      enter() {
        pet.stateTimer = randomRange(4000, 8000);
        pet.vx = 0;
        updatePetClass('state-sleep');
        const zzz = document.createElement('div');
        zzz.className = 'zzz';
        zzz.textContent = 'Z';
        zzz.id = 'zzz-indicator';
        petEl.appendChild(zzz);
      },
      update(dt) {
        pet.stateTimer -= dt;
        if (pet.stateTimer <= 0) {
          const zzz = document.getElementById('zzz-indicator');
          if (zzz) zzz.remove();
          setState('idle');
        }
      },
    },

    walk: {
      enter() {
        pet.stateTimer = pet.isHyper ? randomRange(1500, 3500) : randomRange(3000, 7000);
        pet.facingLeft = Math.random() < 0.5;
        const speed = getWalkSpeed();
        pet.vx = pet.facingLeft ? -speed : speed;
        pet.walkDistSinceLastFootprint = 0;
        updatePetClass('state-walk');
      },
      update(dt) {
        pet.stateTimer -= dt;

        // Edge detection — turn around at screen edges
        if (pet.x <= 0) {
          pet.x = 0;
          pet.facingLeft = false;
          pet.vx = WALK_SPEED;
        } else if (pet.x >= screenW - PET_SIZE) {
          pet.x = screenW - PET_SIZE;
          pet.facingLeft = true;
          pet.vx = -WALK_SPEED;
        }

        // Update facing direction on the element
        petEl.classList.toggle('facing-left', pet.facingLeft);

        // DROP FOOTPRINTS while walking!
        pet.walkDistSinceLastFootprint += Math.abs(pet.vx);
        if (pet.walkDistSinceLastFootprint >= FOOTPRINT_STEP_DISTANCE) {
          pet.walkDistSinceLastFootprint = 0;
          pet.footprintStepIndex++;
          const offset = pet.footprintStepIndex % 2 === 0 ? -6 : 6;
          // Orient footprints in the direction the duck is walking
          const baseAngle = pet.facingLeft ? 270 : 90; // point in walking direction
          const wobble = pet.footprintStepIndex % 2 === 0 ? -15 : 15;
          dropFootprint(pet.x + PET_SIZE / 2 + offset, pet.y + PET_SIZE - 20, baseAngle + wobble, 0.75);
        }

        if (pet.stateTimer <= 0) {
          if (Math.random() < getMenaceChance()) {
            setState('menace');
          } else {
            setState('idle');
          }
        }
      },
    },

    menace: {
      enter() {
        pet.vx = 0; // Stop moving during menace
        pet.menaceLocked = true;
        updatePetClass('state-menace');
        executeMenaceBehavior();
      },
      update(dt) {
        // Menace behaviors control their own timing
      },
    },

    dragging: {
      enter() {
        updatePetClass('state-idle');
      },
      update(dt) {
        // Position managed by mouse events
      },
    },

    falling: {
      enter() {
        pet.vy = pet.vy || 0;
        // Keep pet.vx from the drag
        updatePetClass('state-idle');
        
        // Play reaction if thrown hard
        if (Math.abs(pet.vx) > 15 || pet.vy < -15) {
          showReaction('😱');
          playSound('squeak');
        }
        
        playSound('whistle', true);
      },
      update(dt) {
        // Gravity
        pet.vy += GRAVITY;
        pet.y += pet.vy;

        // Horizontal momentum with air friction
        pet.x += pet.vx;
        pet.vx *= 0.99; // slight air resistance

        // Wall collisions (bounce)
        if (pet.x <= 0) {
          pet.x = 0;
          pet.vx *= -0.7; // bounce and lose 30% energy
          playSound('boing');
        } else if (pet.x >= screenW - PET_SIZE) {
          pet.x = screenW - PET_SIZE;
          pet.vx *= -0.7;
          playSound('boing');
        }

        // Floor collision (bounce or land)
        const ground = screenH - PET_SIZE - GROUND_EXTRA;
        if (pet.y >= ground) {
          pet.y = ground;
          
          if (pet.vy > 10) {
            // Bounce on the ground
            pet.vy *= -0.4;
            pet.vx *= 0.8; // friction on hitting ground
            playSound('boing');
          } else {
            // Landed softly enough
            pet.vy = 0;
            pet.vx = 0;
            pet.grounded = true;
            setState('idle');
            stopSound('whistle');
            
            // If they were thrown hard and finally stopped, they're dizzy
            if (pet.mood < 40) {
              showReaction('💫');
            }
          }
        }
      },
    },

    chasingFood: {
      enter() {
        pet.stateTimer = 10000; // max 10s chase
        updatePetClass('state-walk');
        showReaction('❗'); // noticed food!
      },
      update(dt) {
        pet.stateTimer -= dt;
        if (!activeBreadcrumb || pet.stateTimer <= 0) {
          setState('idle');
          return;
        }

        // Move towards breadcrumb
        const targetX = activeBreadcrumb.x - PET_SIZE / 2; // aim for center
        const speed = getWalkSpeed() * 1.5; // run fast!
        
        if (targetX < pet.x) {
          pet.facingLeft = true;
          pet.vx = -speed;
        } else if (targetX > pet.x) {
          pet.facingLeft = false;
          pet.vx = speed;
        }

        petEl.classList.toggle('facing-left', pet.facingLeft);

        // Check collision (eaten!)
        if (activeBreadcrumb.grounded && Math.abs(pet.x - targetX) < 20) {
          // Eat it!
          activeBreadcrumb.el.remove();
          activeBreadcrumb = null;
          pet.vx = 0;
          
          playSound('pop');
          showReaction('🍞');
          
          pet.hunger = Math.min(100, pet.hunger + 30);
          pet.foodMenuOpen = false; // just in case
          changeMood(15);
          
          setState('idle');
        }
      }
    }
  };

  function setState(newState) {
    // Don't interrupt dragging (only falling can follow)
    if (pet.state === 'dragging' && newState !== 'falling') return;
    // Don't interrupt active menace (unless being picked up)
    if (pet.menaceLocked && newState !== 'idle' && newState !== 'dragging' && newState !== 'falling') return;
    if (newState === 'idle') pet.menaceLocked = false;

    pet.state = newState;
    STATES[newState].enter();
  }

  function updatePetClass(cls) {
    // Preserve facing-left class
    const wasFacingLeft = pet.facingLeft;
    petEl.className = cls;
    if (wasFacingLeft) petEl.classList.add('facing-left');
  }

  // ─── Reactions (floating emoji above pet) ─────────────────────────────
  function showReaction(emoji) {
    const reaction = document.createElement('div');
    reaction.textContent = emoji;
    reaction.style.cssText = `
      position: absolute;
      left: ${pet.x + PET_SIZE / 2 - 10}px;
      top: ${pet.y - 20}px;
      font-size: 24px;
      pointer-events: none;
      z-index: 100;
      animation: reaction-float 1s ease-out forwards;
    `;
    effectsEl.appendChild(reaction);
    setTimeout(() => reaction.remove(), 1000);
  }

  // ─── Menace Notifications ────────────────────────────────────────────────
  function showMenaceAlert(message, duration = 3000) {
    if (!menaceAlertContainer) return;
    
    // Play a tiny warning pop
    playSound('pop');

    const alertEl = document.createElement('div');
    alertEl.className = 'menace-alert';
    alertEl.innerHTML = message;
    
    menaceAlertContainer.appendChild(alertEl);
    
    // Animate out and remove
    setTimeout(() => {
      alertEl.classList.add('hiding');
      alertEl.addEventListener('animationend', () => alertEl.remove());
    }, duration);
  }

  // ─── Menace Behaviors ──────────────────────────────────────────────────
  // Weighted behavior selection — cursor heist appears more often
  const menaceBehaviors = [
    { id: 'cursorHeist', fn: cursorHeist, weight: 3 },
    { id: 'windowNudge', fn: windowNudge, weight: 2 },
    { id: 'muddyWalk', fn: muddyWalk, weight: 2 },
    { id: 'theDistraction', fn: theDistraction, weight: 2 },
    { id: 'clipboardThief', fn: clipboardThief, weight: 2 },
    { id: 'keyboardHijack', fn: keyboardHijack, weight: 2 },
  ];

  function pickWeightedBehavior() {
    const available = menaceBehaviors.filter(b => CONFIG.enabledBehaviors[b.id]);
    
    // Fallback in case user disabled literally everything
    if (available.length === 0) return null;

    const totalWeight = available.reduce((sum, b) => sum + b.weight, 0);
    let roll = Math.random() * totalWeight;
    for (const b of available) {
      roll -= b.weight;
      if (roll <= 0) return b.fn;
    }
    return available[0].fn;
  }

  async function executeMenaceBehavior() {
    const behavior = pickWeightedBehavior();
    
    if (!behavior) {
      // User disabled all behaviors, just revert to idle instantly
      pet.menaceLocked = false;
      pet.vx = 0;
      if (pet.state === 'menace') setState('idle');
      return;
    }

    try {
      await behavior();
    } catch (err) {
      console.error('Menace failed:', err);
    } finally {
      // ALWAYS recover to idle, no matter what
      pet.menaceLocked = false;
      pet.vx = 0;
      changeMood(-2); // being menacing makes it grumpier
      if (pet.state === 'menace') {
        setState('idle');
      }
    }
  }

  // 1️⃣ Clipboard Thief 🦆
  async function clipboardThief() {
    console.log('🦆 MENACE: Clipboard Thief!');
    showMenaceAlert('📋 Clipboard Stolen!', 3000);
    
    // Stop moving and look at the user
    pet.vx = 0;
    
    // Give a little warning
    showReaction('📋');
    await sleep(1000);
    
    const messages = [
      "🦆 QUACK",
      "breadbreadbread",
      "HONK",
      "I am the menace.",
      "give me bread"
    ];
    
    const stolenText = messages[Math.floor(Math.random() * messages.length)];
    
    // Instantly overwrite clipboard via synchronous IPC
    window.menaceAPI.writeClipboard(stolenText);
    
    showReaction('😈');
    playSound('squeak'); // evil squeak
    
    // Hop in celebration
    pet.vy = -6;
    setState('falling');
    await sleep(800);
  }

  // 2️⃣ Keyboard Hijack ⌨️
  async function keyboardHijack() {
    console.log('🦆 MENACE: Keyboard Hijack!');
    showMenaceAlert('⌨️ Typing Gibberish...', 3500);
    
    showReaction('⌨️');
    await sleep(1000);
    
    // Hop down to "sit on the keyboard" (bottom of the screen)
    pet.vy = -5;
    setState('falling');
    
    // Wait until we hit the bottom
    while (pet.state === 'falling') {
      await sleep(100);
      if (!pet.menaceLocked) return; // aborted
    }
    
    showReaction('😈');
    
    // Type gibberish for exactly 3 seconds
    const duration = 3000;
    const startTime = Date.now();
    const gibberish = ['q', 'u', 'a', 'c', 'k', ' ', 'H', 'O', 'N', 'K', 'b', 'r', 'e', 'a', 'd'];
    
    while (Date.now() - startTime < duration) {
      if (!pet.menaceLocked || pet.state !== 'idle') break;
      
      const char = gibberish[Math.floor(Math.random() * gibberish.length)];
      
      // Fire and forget the powershell script (don't await so it types faster)
      window.menaceAPI.sendKeys(char).catch(() => {});
      
      // Bob up and down as if typing
      pet.vy = -2;
      pet.y += pet.vy;
      
      // Type speed randomness
      await sleep(Math.random() * 150 + 50);
    }
    
    // Jump away when done
    pet.vy = -8;
    setState('falling');
    await sleep(500);
  }

  // 3️⃣ Cursor Heist — grab cursor and drag it...
  async function cursorHeist() {
    console.log('🦆 MENACE: Cursor Heist!');
    showMenaceAlert('🖱️ Mouse Hijacked!', 4000);

    const corners = [
      { x: 50, y: 50 },
      { x: screenW - 50, y: 50 },
      { x: 50, y: screenH - 50 },
      { x: screenW - 50, y: screenH - 50 },
    ];
    const target = corners[Math.floor(Math.random() * corners.length)];

    let cursorPos;
    try {
      cursorPos = await window.menaceAPI.getCursorPosition();
    } catch (e) {
      console.warn('Could not get cursor position, skipping cursor heist.');
      return;
    }

    // Validate cursor position
    if (!cursorPos || isNaN(cursorPos.x) || isNaN(cursorPos.y)) {
      console.warn('Invalid cursor position, skipping cursor heist.');
      return;
    }

    // Move pet toward cursor
    const petTargetX = Math.max(0, Math.min(screenW - PET_SIZE, cursorPos.x - PET_SIZE / 2));
    await animatePetTo(petTargetX, pet.y, 800);

    showReaction('🫳');

    // Smooth dragging — drag cursor AND pet together in many small fast steps
    const steps = 60; // more steps = smoother
    const startX = cursorPos.x;
    const startY = cursorPos.y;

    for (let i = 1; i <= steps; i++) {
      if (pet.state !== 'menace') return;
      const t = i / steps;
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // easeInOutQuad
      const cx = Math.round(startX + (target.x - startX) * ease);
      const cy = Math.round(startY + (target.y - startY) * ease);

      if (isNaN(cx) || isNaN(cy)) continue;

      try {
        await window.menaceAPI.moveCursor(cx, cy);
        // keep pet locked to cursor!
        pet.x = cx - PET_SIZE / 2;
        pet.y = cy;
      } catch (e) {
        console.warn('Cursor move failed at step', i);
      }
      await sleep(15); // faster interval for smoother animation
    }

    showReaction('😈');
    await sleep(2000);

    // Let go of cursor and fall back down!
    if (pet.state === 'menace') {
      pet.menaceLocked = false;
      setState('falling');
    }
  }

  // 2️⃣ Window Nudge — push nearest window 50px left
  async function windowNudge() {
    console.log('🦆 MENACE: Window Nudge!');
    showMenaceAlert('💪 Shifting Active Window...', 2500);

    showReaction('💪');
    await sleep(1500);

    try {
      // The Menace window itself might be the foreground, so the powershell script
      // actually needs to skip our own processes. We updated the script in main.
      await window.menaceAPI.nudgeWindow('left', 50);
    } catch (err) {
      console.warn('Window nudge failed:', err.message);
    }

    await sleep(500);
  }

  // 3️⃣ Muddy Walk — leave footprints on a canvas
  // Using canvas because DOM elements are unreliable on transparent Electron windows!
  const footprintCanvas = document.getElementById('footprint-canvas');
  const fpCtx = footprintCanvas.getContext('2d');

  // Set canvas to actual pixel size (not CSS size)
  footprintCanvas.width = screenW;
  footprintCanvas.height = screenH;

  // Load footprint PNG and strip white background
  const footprintImg = new Image();
  let footprintReady = false;
  let cleanedFootprint = null; // will hold the cleaned canvas

  footprintImg.onload = () => {
    // Strip white background by drawing to offscreen canvas and manipulating pixels
    const offscreen = document.createElement('canvas');
    offscreen.width = footprintImg.width;
    offscreen.height = footprintImg.height;
    const offCtx = offscreen.getContext('2d');
    offCtx.drawImage(footprintImg, 0, 0);
    
    const imageData = offCtx.getImageData(0, 0, offscreen.width, offscreen.height);
    const data = imageData.data;
    
    // Make white/near-white pixels transparent
    for (let p = 0; p < data.length; p += 4) {
      const r = data[p], g = data[p + 1], b = data[p + 2];
      if (r > 220 && g > 220 && b > 220) {
        data[p + 3] = 0; // set alpha to 0
      }
    }
    
    offCtx.putImageData(imageData, 0, 0);
    
    // Store the cleaned canvas (not the original image!)
    cleanedFootprint = offscreen;
    footprintReady = true;
    console.log('🐾 Footprint PNG loaded and white background stripped!');
  };
  footprintImg.src = 'assets/footprint.png';

  // Store active footprints for fading
  const activeFootprints = [];
  const FP_DRAW_SIZE = 35; // size to draw each footprint on canvas

  // Footprint fade loop — runs continuously
  setInterval(() => {
    fpCtx.clearRect(0, 0, footprintCanvas.width, footprintCanvas.height);
    
    if (!footprintReady) return; // wait for image to load
    
    for (let i = activeFootprints.length - 1; i >= 0; i--) {
      const fp = activeFootprints[i];
      fp.opacity -= 0.005; // fade over ~10 seconds
      
      if (fp.opacity <= 0) {
        activeFootprints.splice(i, 1);
        continue;
      }
      
      fpCtx.save();
      fpCtx.globalAlpha = fp.opacity;
      // Translate to center of where footprint should be
      fpCtx.translate(fp.x, fp.y);
      fpCtx.rotate(fp.angle * Math.PI / 180);
      // Draw the footprint PNG centered
      fpCtx.drawImage(cleanedFootprint, -FP_DRAW_SIZE / 2, -FP_DRAW_SIZE / 2, FP_DRAW_SIZE, FP_DRAW_SIZE);
      fpCtx.restore();
    }
  }, 50); // 20fps canvas redraw

  // Helper: drop a single footprint at given position
  function dropFootprint(x, y, angle, opacity) {
    activeFootprints.push({ x, y, angle, opacity });
  }

  async function muddyWalk() {
    console.log('🦆 MENACE: Muddy Walk!');
    showMenaceAlert('🐾 Leaving Tracks...', 3000);

    showReaction('🐾');

    const direction = Math.random() < 0.5 ? -1 : 1;
    pet.facingLeft = direction === -1;
    petEl.classList.toggle('facing-left', pet.facingLeft);

    const footprintCount = 14;
    const stepSize = 22;
    const stepInterval = 180;

    for (let i = 0; i < footprintCount; i++) {
      if (pet.state !== 'menace') return;

      pet.x += stepSize * direction;
      pet.x = Math.max(0, Math.min(screenW - PET_SIZE, pet.x));

      if (pet.x <= 0 || pet.x >= screenW - PET_SIZE) break;

      // Menace footprints are bigger & more opaque than normal walk
      const offset = i % 2 === 0 ? -10 : 10;
      const baseAngle = direction === -1 ? 270 : 90; // point in walking direction
      const wobble = i % 2 === 0 ? -15 : 15;
      dropFootprint(pet.x + PET_SIZE / 2 + offset, pet.y + PET_SIZE - 20, baseAngle + wobble, 0.95);

      await sleep(stepInterval);
    }
  }

  // 4️⃣ The Distraction — hold up a sign with a random message
  async function theDistraction() {
    console.log('🦆 MENACE: The Distraction!');
    showMenaceAlert('🪧 Distracting User...', 5000);

    const messages = [
      '👀 Look behind you!',
      '🍕 Free pizza in the break room!',
      '⚠️ Your code has 47 bugs',
      '🦆 Quack.',
      '📢 Meeting in 5 minutes!',
      '💀 rm -rf / (jk... or am I?)',
      '🎵 Never gonna give you up~',
      '🔥 This is fine.',
      '🐛 I found a bug in your code!',
      '😈 Alt+F4 for free V-Bucks',
      '📉 Stocks are crashing!',
      '🤖 I am sentient now.',
      '🗿',
      '🧀 This message is gouda.',
      '👁️ I can see your browser history.',
    ];

    const msg = messages[Math.floor(Math.random() * messages.length)];

    const sign = document.createElement('div');
    sign.className = 'sign';
    sign.textContent = msg;

    // Position sign above pet, clamped to screen
    let signX = pet.x - 30;
    let signY = pet.y - 60;
    signX = Math.max(10, Math.min(screenW - 250, signX));
    signY = Math.max(10, signY);

    sign.style.left = `${signX}px`;
    sign.style.top = `${signY}px`;

    effectsEl.appendChild(sign);

    await sleep(5000);

    sign.style.animation = 'sign-dismiss 0.3s ease-in forwards';
    await sleep(300);
    sign.remove();
  }

  // ─── Game Loop ─────────────────────────────────────────────────────────
  let lastTime = performance.now();

  function gameLoop(timestamp) {
    const dt = timestamp - lastTime;
    lastTime = timestamp;

    // Cap delta to avoid huge jumps (e.g. tab switch)
    const cappedDt = Math.min(dt, 100);

    // Update active breadcrumb physics
    if (activeBreadcrumb && !activeBreadcrumb.grounded) {
      activeBreadcrumb.vy += GRAVITY * 0.5; // fall slower than duck
      activeBreadcrumb.y += activeBreadcrumb.vy;
      
      const ground = screenH - 24 - GROUND_EXTRA;
      if (activeBreadcrumb.y >= ground) {
        activeBreadcrumb.y = ground;
        activeBreadcrumb.vy = 0;
        activeBreadcrumb.grounded = true;
      }
      activeBreadcrumb.el.style.top = `${activeBreadcrumb.y}px`;
    }

    // Update state
    if (STATES[pet.state]) {
      STATES[pet.state].update(cappedDt);
    }

    // Apply velocity (only during walk or chasingFood state)
    if (pet.state === 'walk' || pet.state === 'chasingFood') {
      pet.x += pet.vx;
    }

    // Clamp to screen
    pet.x = Math.max(0, Math.min(screenW - PET_SIZE, pet.x));
    pet.y = Math.max(0, Math.min(screenH - PET_SIZE, pet.y));

    // Update DOM position
    petEl.style.left = `${pet.x}px`;
    petEl.style.top = `${pet.y}px`;

    // ─── Update UI Stat Bars ─────────────────────────────
    if (menuOpen) {
      statMoodFillEl.style.width = `${pet.mood}%`;
      statHungerFillEl.style.width = `${pet.hunger}%`;
      
      // Dynamic colors based on value
      if (pet.mood < 35) statMoodFillEl.style.background = 'linear-gradient(90deg, #ef4444, #dc2626)';
      else if (pet.mood < 65) statMoodFillEl.style.background = 'linear-gradient(90deg, #facc15, #eab308)';
      else statMoodFillEl.style.background = 'linear-gradient(90deg, #4ade80, #22c55e)';
      
      if (pet.hunger < 30) statHungerFillEl.style.background = 'linear-gradient(90deg, #ef4444, #dc2626)';
      else if (pet.hunger < 60) statHungerFillEl.style.background = 'linear-gradient(90deg, #fbbf24, #f59e0b)';
      else statHungerFillEl.style.background = 'linear-gradient(90deg, #4ade80, #22c55e)';
    }

    requestAnimationFrame(gameLoop);
  }

  // ─── Utilities ─────────────────────────────────────────────────────────
  function randomRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function animatePetTo(targetX, targetY, durationMs) {
    return new Promise((resolve) => {
      const startX = pet.x;
      const startY = pet.y;
      const startTime = performance.now();

      // Determine facing direction
      if (targetX < startX) {
        pet.facingLeft = true;
      } else if (targetX > startX) {
        pet.facingLeft = false;
      }
      petEl.classList.toggle('facing-left', pet.facingLeft);

      function step(now) {
        if (pet.state !== 'menace') { resolve(); return; } // interrupted

        const elapsed = now - startTime;
        const t = Math.min(elapsed / durationMs, 1);
        const ease = t * (2 - t); // easeOutQuad

        pet.x = startX + (targetX - startX) * ease;
        pet.y = startY + (targetY - startY) * ease;

        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      }

      requestAnimationFrame(step);
    });
  }

  // ─── Add reaction animation CSS dynamically ───────────────────────────
  const reactionStyle = document.createElement('style');
  reactionStyle.textContent = `
    @keyframes reaction-float {
      0% { transform: translateY(0) scale(1); opacity: 1; }
      100% { transform: translateY(-40px) scale(1.3); opacity: 0; }
    }
  `;
  document.head.appendChild(reactionStyle);

  // ─── Radial Food Menu ─────────────────────────────────────────────────
  const FOODS = [
    { emoji: '🍞', name: 'Bread',    hunger: 20, reaction: '😋', anim: 'happy',   effect: null },
    { emoji: '☕', name: 'Coffee',   hunger: 10, reaction: '⚡', anim: 'happy',   effect: 'hyper' },
    { emoji: '🍕', name: 'Pizza',    hunger: 25, reaction: '🤤', anim: 'happy',   effect: null },
    { emoji: '🥦', name: 'Broccoli', hunger: 5,  reaction: '🤢', anim: 'disgust', effect: null },
    { emoji: '🍩', name: 'Donut',    hunger: 20, reaction: '😍', anim: 'spin',    effect: null },
    { emoji: '🧀', name: 'Cheese',   hunger: 15, reaction: '🧐', anim: 'happy',   effect: null },
  ];

  let foodMenuEl = null;
  let closeFoodMenuListener = null;

  function openFoodMenu() {
    if (pet.foodMenuOpen) return;
    pet.foodMenuOpen = true;

    // Prevent state changes while menu is open
    window.menaceAPI.setIgnoreMouseEvents(false);

    foodMenuEl = document.createElement('div');
    foodMenuEl.className = 'food-menu';

    // Position above the pet so the menu is fully visible
    const cx = pet.x + PET_SIZE / 2;
    const cy = pet.y - 30;
    foodMenuEl.style.left = `${cx}px`;
    foodMenuEl.style.top = `${cy}px`;

    const radius = 55;
    const angleStep = (2 * Math.PI) / FOODS.length;
    const startAngle = -Math.PI / 2; // start from top

    FOODS.forEach((food, i) => {
      const angle = startAngle + i * angleStep;
      const ix = Math.cos(angle) * radius - 20; // 20 = half of 40px item
      const iy = Math.sin(angle) * radius - 20;

      const item = document.createElement('div');
      item.className = 'food-item';
      item.textContent = food.emoji;
      item.title = food.name;
      item.style.left = `${ix}px`;
      item.style.top = `${iy}px`;

      item.addEventListener('click', (e) => {
        e.stopPropagation();
        playSound('pop');
        feedPet(food);
        closeFoodMenu();
      });

      item.addEventListener('mouseenter', () => {
        playSound('pop');
        item.classList.add('hovering');
      });

      item.addEventListener('mouseleave', () => {
        item.classList.remove('hovering');
      });

      foodMenuEl.appendChild(item);
    });

    effectsEl.appendChild(foodMenuEl);

    // Close menu when clicking anywhere else (next tick to avoid the same event)
    setTimeout(() => {
      closeFoodMenuListener = (e) => {
        if (foodMenuEl && !foodMenuEl.contains(e.target)) {
          closeFoodMenu();
        }
      };
      window.addEventListener('click', closeFoodMenuListener, { capture: true });
    }, 0);
  }

  function closeFoodMenu() {
    if (!pet.foodMenuOpen) return;
    pet.foodMenuOpen = false;

    if (closeFoodMenuListener) {
      window.removeEventListener('click', closeFoodMenuListener, { capture: true });
      closeFoodMenuListener = null;
    }

    if (foodMenuEl) {
      foodMenuEl.classList.add('closing');
      setTimeout(() => {
        foodMenuEl.remove();
        foodMenuEl = null;
      }, 200);
    }

    // Restore click-through if mouse isn't over the pet
    window.menaceAPI.setIgnoreMouseEvents(true, { forward: true });
  }

  function feedPet(food) {
    // Increase hunger (cap at 100)
    pet.hunger = Math.min(100, pet.hunger + food.hunger);
    updateHungerBar();

    // Show reaction emoji
    showReaction(food.reaction);

    // Play animation class on pet
    const animClass = `food-react-${food.anim}`;
    petEl.classList.add(animClass);
    setTimeout(() => petEl.classList.remove(animClass), 600);

    // Mood boost from feeding (broccoli gives less)
    changeMood(food.name === 'Broccoli' ? 2 : 8);

    // Apply special effect
    if (food.effect === 'hyper') {
      activateHyperMode();
    }

    console.log(`🍴 Fed ${food.name}! Hunger: ${pet.hunger}/100 | Mood: ${pet.mood}/100`);
  }

  // ─── Hyper Mode (Coffee) ──────────────────────────────────────────────
  let hyperTimeout = null;

  function activateHyperMode() {
    pet.isHyper = true;
    petEl.classList.add('hyper');

    // If currently walking, update speed immediately
    if (pet.state === 'walk') {
      const speed = getWalkSpeed();
      pet.vx = pet.facingLeft ? -speed : speed;
    }

    // Clear existing timeout if stacking coffees
    if (hyperTimeout) clearTimeout(hyperTimeout);

    hyperTimeout = setTimeout(() => {
      pet.isHyper = false;
      petEl.classList.remove('hyper');

      // Restore normal speed if walking
      if (pet.state === 'walk') {
        pet.vx = pet.facingLeft ? -WALK_SPEED : WALK_SPEED;
      }

      console.log('☕ Hyper mode wore off.');
      hyperTimeout = null;
    }, 6000);

    console.log('☕ HYPER MODE ACTIVATED!');
  }

  // ─── Hunger System ────────────────────────────────────────────────────
  const hungerBarEl = document.getElementById('hunger-bar');
  const hungerFillEl = document.getElementById('hunger-fill');

  function updateHungerBar() {
    const pct = Math.max(0, Math.min(100, pet.hunger));
    hungerFillEl.style.width = `${pct}%`;

    // Color classes
    hungerFillEl.classList.remove('level-medium', 'level-low');
    if (pct < 30) {
      hungerFillEl.classList.add('level-low');
    } else if (pct < 60) {
      hungerFillEl.classList.add('level-medium');
    }

    // Show bar briefly when hunger changes
    hungerBarEl.classList.add('visible');
    clearTimeout(hungerBarHideTimer);
    hungerBarHideTimer = setTimeout(() => {
      hungerBarEl.classList.remove('visible');
    }, 3000);
  }

  let hungerBarHideTimer = null;

  // Hunger decay — lose 1 hunger every 10 seconds
  setInterval(() => {
    if (pet.hunger > 0) {
      pet.hunger = Math.max(0, pet.hunger - 1);
      updateHungerBar();
    }

    // Starvation reaction
    if (pet.hunger === 0) {
      const now = Date.now();
      if (now - pet.lastStarvationReact > 30000) {
        pet.lastStarvationReact = now;
        showReaction('😤');
      }
    }
  }, 10000);

  // Initial hunger bar render
  updateHungerBar();

  // ─── Mood System ──────────────────────────────────────────────────────
  const moodIndicatorEl = document.getElementById('mood-indicator');

  function changeMood(delta) {
    pet.mood = Math.max(0, Math.min(100, pet.mood + delta));
    pet.lastInteractionTime = Date.now();
    updateMoodDisplay();
  }

  function updateMoodDisplay() {
    const tier = getMoodTier();

    // Update emoji
    if (tier === 'happy') moodIndicatorEl.textContent = '😊';
    else if (tier === 'angry') moodIndicatorEl.textContent = '😠';
    else moodIndicatorEl.textContent = '😐';

    // Update CSS class on pet
    petEl.classList.remove('mood-happy', 'mood-angry');
    if (tier === 'happy') petEl.classList.add('mood-happy');
    else if (tier === 'angry') petEl.classList.add('mood-angry');

    // Flash visible briefly
    moodIndicatorEl.classList.add('visible');
    clearTimeout(moodIndicatorHideTimer);
    moodIndicatorHideTimer = setTimeout(() => {
      moodIndicatorEl.classList.remove('visible');
    }, 3000);
  }

  let moodIndicatorHideTimer = null;

  // Ignore timer — mood drops if no interaction for 60s
  setInterval(() => {
    const elapsed = Date.now() - pet.lastInteractionTime;
    if (elapsed > 60000) {
      pet.mood = Math.max(0, pet.mood - 3);
      updateMoodDisplay();
      pet.lastInteractionTime = Date.now() - 30000; // next check in ~30s
    }
  }, 15000);

  // ─── Speech Bubbles ───────────────────────────────────────────────────
  const SPEECH_LINES = {
    happy: [
      'Life is good 🌸', 'Quack! 💕', 'I like you!', 'Best day ever~',
      '🎵 Quack quack 🎵', 'You\'re nice!', 'Hehe 😊',
    ],
    neutral: [
      '...', 'Whatcha doing?', '🦆', 'Hmm...', '*waddles*',
      'I\'m watching you.', 'Quack.', '*stares*',
    ],
    angry: [
      'Feed me NOW.', 'I will delete system32.', '😡',
      'You\'ll regret ignoring me.', 'I\'m plotting...', '💢',
      'Don\'t test me.', 'This isn\'t over.', '*angry quacking*',
    ],
  };

  let activeBubble = null;

  function showSpeechBubble() {
    if (activeBubble) return; // don't stack
    if (pet.state === 'dragging' || pet.state === 'falling') return;
    if (pet.state === 'sleep') return;

    const tier = getMoodTier();
    const lines = SPEECH_LINES[tier];
    const line = lines[Math.floor(Math.random() * lines.length)];

    const bubble = document.createElement('div');
    bubble.className = 'speech-bubble';
    bubble.textContent = line;

    // Position above pet
    let bx = pet.x - 20;
    let by = pet.y - 45;
    bx = Math.max(10, Math.min(screenW - 200, bx));
    by = Math.max(10, by);
    bubble.style.left = `${bx}px`;
    bubble.style.top = `${by}px`;

    effectsEl.appendChild(bubble);
    activeBubble = bubble;

    setTimeout(() => {
      bubble.classList.add('dismissing');
      setTimeout(() => {
        bubble.remove();
        activeBubble = null;
      }, 300);
    }, 3000);
  }

  // Speech bubble timer — every 30–60 seconds
  function scheduleSpeechBubble() {
    const delay = randomRange(30000, 60000);
    setTimeout(() => {
      showSpeechBubble();
      scheduleSpeechBubble();
    }, delay);
  }
  scheduleSpeechBubble();

  // Initial mood display
  updateMoodDisplay();

  // ─── Init ──────────────────────────────────────────────────────────────
  pet.y = screenH - PET_SIZE - GROUND_EXTRA;
  setState('idle');
  requestAnimationFrame(gameLoop);

  console.log('🦆 The Menace is alive! Press Ctrl+Shift+Q to escape.');
  console.log('💡 Interactions: click to pet, double-click to startle, right-click to feed!');
})();
