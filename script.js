"use strict";

    (() => {
      const GameRules = window.GroundbreakRules;
      const canvas = document.getElementById("game");
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
      const scoreElement = document.getElementById("score");
      const soundToggle = document.getElementById("sound-toggle");
      const fullscreenToggle = document.getElementById("fullscreen-toggle");
      const canvasFrame = document.querySelector(".canvas-frame");
      const stateElement = document.getElementById("state-label");
      const waveElement = document.getElementById("wave-label");
      const energyElement = document.getElementById("energy-fill");
      const healthElement = document.getElementById("health-label");
      const WIDTH = canvas.width;
      const HEIGHT = canvas.height;
      const STEP = 1 / 120;
      const GRAVITY = 1650;
      const JUMP_SPEED = 700;
      const GameState = Object.freeze({ MENU: "MENU", PLAYING: "PLAYING", PAUSED: "PAUSED", GAMEOVER: "GAMEOVER" });

      const platforms = [
        { id: "floor", x: 0, y: 506, width: WIDTH, height: 34, kind: "floor" },
        { id: "left", x: 86, y: 390, width: 258, height: 16, kind: "side" },
        { id: "right", x: 616, y: 390, width: 258, height: 16, kind: "side" },
        { id: "center", x: 370, y: 280, width: 220, height: 16, kind: "high" }
      ];

      const keyMap = {
        left: ["ArrowLeft", "KeyA"],
        right: ["ArrowRight", "KeyD"],
        jump: ["ArrowUp", "KeyW", "Space"],
        down: ["ArrowDown", "KeyS"]
      };
      const keys = new Set();
      const pressed = new Set();
      const touchKeys = new Set();
      const touchPressed = new Set();
      const gamepadDown = new Set();
      let previousGamepadDown = new Set();
      const gamepadPressed = new Set();
      let score = 0;
      let highScore = 0;
      let startedAt = performance.now();
      let accumulator = 0;
      let lastFrame = 0;
      let visualTime = 0;
      let shakeIntensity = 0;
      let hitStopTimer = 0;
      let gameState = GameState.MENU;
      let comboMultiplier = 1;
      let comboTimer = 0;
      let targets;
      let shockwaves = [];
      let particles = [];
      let particlePool = [];
      let floatingTexts = [];
      let respawnTimer = 0;
      let enemies = [];
      let waveManager;
      let nextEnemyId = 0;
      let audioContext = null;
      let audioEnabled = true;
      const maxHealth = 3;

      const player = {
        x: 466, y: 462, width: 28, height: 44,
        vx: 0, vy: 0, grounded: false, groundPlatform: null,
        state: "normal", recovery: 0, jumpTime: 0,
        slamStartY: 0, dropThroughUntil: 0,
        facing: 1, coyoteTime: 0, animationTime: 0,
        slamWindup: 0, slamCooldown: 0, iFrames: 0, health: maxHealth,
        scaleX: 1, scaleY: 1, scaleTargetX: 1, scaleTargetY: 1, scaleTimer: 0,
        jumpBuffer: 0
      };

      const stars = Array.from({ length: 68 }, (_, index) => ({
        x: (index * 173 + 31) % WIDTH,
        y: (index * 89 + 19) % 310,
        size: index % 8 === 0 ? 2 : 1,
        phase: index * 0.71
      }));

      class Particle {
        reset(x, y, color, vx, vy, life, size, gravity) {
          this.x = x;
          this.y = y;
          this.color = color;
          this.vx = vx;
          this.vy = vy;
          this.life = life;
          this.maxLife = life;
          this.size = size;
          this.gravity = gravity;
        }

        update(dt) {
          this.life -= dt;
          this.x += this.vx * dt;
          this.y += this.vy * dt;
          this.vx *= Math.max(0, 1 - 2.5 * dt);
          this.vy += this.gravity * dt;
        }
      }

      function createPixelSprite(kind, frame) {
        const sprite = document.createElement("canvas");
        sprite.width = 16;
        sprite.height = 20;
        const pixelContext = sprite.getContext("2d");
        pixelContext.imageSmoothingEnabled = false;
        const pixel = (x, y, width, height, color) => {
          pixelContext.fillStyle = color;
          pixelContext.fillRect(x, y, width, height);
        };

        if (kind === "player") {
          const outline = "#10243b";
          const body = frame === "slam" ? "#ef9f4b" : "#4c8ead";
          const highlight = frame === "slam" ? "#fff0a8" : "#a8f4ff";
          pixel(4, 1, 8, 1, outline);
          pixel(2, 2, 12, 6, outline);
          pixel(3, 2, 10, 6, highlight);
          pixel(5, 3, 2, 2, "#f5ffff");
          pixel(9, 3, 2, 2, "#f5ffff");
          pixel(6, 4, 1, 1, "#17344b");
          pixel(10, 4, 1, 1, "#17344b");
          pixel(3, 8, 10, 1, outline);
          pixel(2, 9, 12, 6, outline);
          pixel(3, 9, 10, 5, body);
          pixel(4, 10, 2, 3, highlight);
          if (frame === "slam") {
            pixel(0, 8, 3, 2, highlight);
            pixel(13, 8, 3, 2, highlight);
            pixel(4, 15, 3, 3, outline);
            pixel(9, 15, 3, 3, outline);
            pixel(3, 18, 5, 2, "#d5efff");
            pixel(8, 18, 5, 2, "#d5efff");
          } else if (frame === "jump") {
            pixel(0, 10, 3, 2, body);
            pixel(13, 10, 3, 2, body);
            pixel(4, 15, 3, 2, outline);
            pixel(9, 15, 3, 2, outline);
            pixel(3, 17, 5, 2, "#d5efff");
            pixel(8, 17, 5, 2, "#d5efff");
          } else if (frame === "run-a" || frame === "run-b") {
            const first = frame === "run-a";
            pixel(first ? 1 : 3, 10, 3, 2, body);
            pixel(first ? 12 : 13, 9, 3, 2, body);
            pixel(first ? 3 : 5, 15, 3, 3, outline);
            pixel(first ? 10 : 8, 15, 3, 3, outline);
            pixel(first ? 2 : 4, 18, 5, 2, "#d5efff");
            pixel(first ? 8 : 7, 18, 5, 2, "#d5efff");
          } else {
            pixel(1, frame === "idle-a" ? 10 : 9, 3, 4, body);
            pixel(12, frame === "idle-a" ? 9 : 10, 3, 4, body);
            pixel(4, 15, 3, 3, outline);
            pixel(9, 15, 3, 3, outline);
            pixel(3, 18, 5, 2, "#d5efff");
            pixel(8, 18, 5, 2, "#d5efff");
          }
          pixel(5, 7, 2, 1, "#eaffff");
        } else {
          const palettes = {
            chaser: ["#421f38", "#ff7189", "#ffc0be"],
            shielded: ["#493027", "#e78c63", "#ffe0a6"],
            flyer: ["#30244f", "#bd8bff", "#e8d4ff"],
            stunned: ["#342f55", "#e7d8ff", "#fff9ff"]
          };
          const [outline, body, light] = palettes[kind];
          pixel(4, 2, 3, 2, outline);
          pixel(9, 2, 3, 2, outline);
          pixel(2, 4, 12, 2, outline);
          pixel(1, 6, 14, 7, outline);
          pixel(2, 6, 12, 6, body);
          pixel(3, 8, 2, 2, light);
          pixel(11, 8, 2, 2, light);
          pixel(4, 9, 1, 1, "#261d35");
          pixel(11, 9, 1, 1, "#261d35");
          if (kind === "flyer") {
            pixel(0, frame ? 5 : 6, 2, 4, body);
            pixel(14, frame ? 6 : 5, 2, 4, body);
          } else {
            pixel(frame ? 0 : 1, 12, 3, 3, body);
            pixel(frame ? 12 : 13, 12, 3, 3, body);
            pixel(frame ? 2 : 3, 14, 3, 3, outline);
            pixel(frame ? 10 : 9, 14, 3, 3, outline);
          }
          pixel(5, 12, 6, 2, light);
        }
        return sprite;
      }

      function createSpriteAssets() {
        const sources = {
          playerIdleA: createPixelSprite("player", "idle-a"),
          playerIdleB: createPixelSprite("player", "idle-b"),
          playerRunA: createPixelSprite("player", "run-a"),
          playerRunB: createPixelSprite("player", "run-b"),
          playerJump: createPixelSprite("player", "jump"),
          playerSlam: createPixelSprite("player", "slam"),
          chaserA: createPixelSprite("chaser", 0),
          chaserB: createPixelSprite("chaser", 1),
          shieldedA: createPixelSprite("shielded", 0),
          shieldedB: createPixelSprite("shielded", 1),
          flyerA: createPixelSprite("flyer", 0),
          flyerB: createPixelSprite("flyer", 1),
          enemyStunned: createPixelSprite("stunned", 0)
        };
        const sheet = document.createElement("canvas");
        sheet.width = Object.keys(sources).length * 16;
        sheet.height = 20;
        const sheetContext = sheet.getContext("2d");
        sheetContext.imageSmoothingEnabled = false;
        const frames = {};
        Object.entries(sources).forEach(([name, source], index) => {
          const x = index * 16;
          sheetContext.drawImage(source, x, 0);
          frames[name] = { x, y: 0 };
        });
        return {
          sheet,
          player: {
            idle: [frames.playerIdleA, frames.playerIdleB],
            run: [frames.playerRunA, frames.playerRunB],
            jump: frames.playerJump,
            slam: frames.playerSlam
          },
          enemy: {
            chaser: [frames.chaserA, frames.chaserB],
            shielded: [frames.shieldedA, frames.shieldedB],
            flyer: [frames.flyerA, frames.flyerB],
            stunned: frames.enemyStunned
          }
        };
      }

      const spriteAssets = createSpriteAssets();

      function drawPixelSprite(frame, x, y, width, height) {
        ctx.drawImage(spriteAssets.sheet, frame.x, frame.y, 16, 20, x, y, width, height);
      }

      class Enemy {
        constructor(archetype, x, side, speedScale) {
          this.id = nextEnemyId++;
          this.archetype = archetype;
          this.width = archetype === "shielded" ? 34 : archetype === "flyer" ? 36 : 30;
          this.height = archetype === "flyer" ? 25 : 34;
          this.x = x;
          this.baseY = archetype === "flyer" ? 342 : platforms[0].y - this.height;
          this.y = this.baseY;
          this.vx = (side === "left" ? 1 : -1) *
            (archetype === "chaser" ? 105 : archetype === "shielded" ? 56 : 72) * speedScale;
          this.speed = Math.abs(this.vx);
          this.health = 1;
          this.state = "active";
          this.stunTimer = 0;
          this.facing = side === "left" ? 1 : -1;
          this.platformId = "floor";
          this.grounded = archetype !== "flyer";
          this.phase = Math.random() * Math.PI * 2;
          this.dead = false;
        }

        update(dt, time) {
          if (this.dead) return;
          if (this.state === "stunned") {
            this.stunTimer -= dt;
            if (this.stunTimer <= 0) {
              this.state = "active";
              this.stunTimer = 0;
              this.vx = this.facing * this.speed;
            }
            return;
          }

          if (this.archetype === "flyer") {
            this.x += this.vx * dt;
            this.y = this.baseY + Math.sin(time * 2.2 + this.phase) * 19;
            if (this.x <= 82 || this.x + this.width >= WIDTH - 82) this.vx *= -1;
            this.facing = this.vx >= 0 ? 1 : -1;
            return;
          }

          this.x += this.vx * dt;
          const leftEdge = 22;
          const rightEdge = WIDTH - this.width - 22;
          if (this.x <= leftEdge) {
            this.x = leftEdge;
            this.vx = Math.abs(this.vx);
          } else if (this.x >= rightEdge) {
            this.x = rightEdge;
            this.vx = -Math.abs(this.vx);
          }
          this.facing = this.vx >= 0 ? 1 : -1;
        }

        stun(duration) {
          this.state = "stunned";
          this.stunTimer = Math.max(this.stunTimer, duration);
          this.vx = 0;
        }
      }

      class WaveManager {
        constructor() {
          this.wave = 0;
          this.queue = [];
          this.spawnDelay = 0;
          this.warning = 0;
          this.portalSide = "left";
          this.intermission = 0;
        }

        startNextWave() {
          this.wave += 1;
          const count = Math.min(3 + this.wave, 10);
          const patterns = ["chaser", "shielded", "flyer"];
          this.queue = Array.from({ length: count }, (_, index) =>
            patterns[(index + this.wave - 1) % patterns.length]
          );
          this.spawnDelay = 0;
          this.intermission = 0;
        }

        update(dt) {
          if (this.wave === 0) {
            this.startNextWave();
            return;
          }

          if (this.warning > 0) {
            this.warning -= dt;
            if (this.warning <= 0) {
              const side = this.portalSide;
              const archetype = this.queue.shift();
              if (archetype) {
                const width = archetype === "shielded" ? 34 : archetype === "flyer" ? 36 : 30;
                enemies.push(new Enemy(
                  archetype,
                  side === "left" ? 48 : WIDTH - 48 - width,
                  side,
                  1 + this.wave * 0.08
                ));
              }
              this.portalSide = side === "left" ? "right" : "left";
              this.spawnDelay = Math.max(0.7, 1.65 - this.wave * 0.07);
            }
            return;
          }

          if (this.queue.length > 0) {
            this.spawnDelay -= dt;
            if (this.spawnDelay <= 0) this.warning = 1;
            return;
          }

          if (!enemies.some((enemy) => !enemy.dead)) {
            this.intermission += dt;
            if (this.intermission >= 1.6) this.startNextWave();
          } else {
            this.intermission = 0;
          }
        }
      }

      function resetGame() {
        keys.clear();
        pressed.clear();
        touchKeys.clear();
        touchPressed.clear();
        gamepadDown.clear();
        previousGamepadDown.clear();
        gamepadPressed.clear();
        score = 0;
        scoreElement.textContent = "00";
        player.x = 466;
        player.y = 462;
        player.vx = 0;
        player.vy = 0;
        player.grounded = true;
        player.groundPlatform = "floor";
        player.state = "normal";
        player.recovery = 0;
        player.jumpTime = 0;
        player.dropThroughUntil = 0;
        player.coyoteTime = 0;
        player.facing = 1;
        player.animationTime = 0;
        player.slamWindup = 0;
        player.slamCooldown = 0;
        player.iFrames = 0;
        player.health = maxHealth;
        player.scaleX = 1;
        player.scaleY = 1;
        player.scaleTargetX = 1;
        player.scaleTargetY = 1;
        player.scaleTimer = 0;
        player.jumpBuffer = 0;
        targets = makeTargets();
        shockwaves = [];
        particles = [];
        particlePool = [];
        floatingTexts = [];
        enemies = [];
        nextEnemyId = 0;
        waveManager = new WaveManager();
        respawnTimer = 0;
        shakeIntensity = 0;
        hitStopTimer = 0;
        visualTime = 0;
        comboMultiplier = 1;
        comboTimer = 0;
        startedAt = performance.now();
        updateVitals();
      }

      function startGame() {
        resetGame();
        gameState = GameState.PLAYING;
        accumulator = 0;
        lastFrame = 0;
        ensureAudio();
      }

      function togglePause() {
        if (gameState === GameState.PLAYING) {
          gameState = GameState.PAUSED;
          keys.clear();
          pressed.clear();
        } else if (gameState === GameState.PAUSED) {
          gameState = GameState.PLAYING;
          keys.clear();
          pressed.clear();
          lastFrame = 0;
        }
      }

      function ensureAudio() {
        if (!audioEnabled) return;
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) {
          audioEnabled = false;
          return;
        }
        if (!audioContext) audioContext = new AudioContextClass();
        if (audioContext.state === "suspended") audioContext.resume();
      }

      function updateSoundControl() {
        soundToggle.textContent = `Sound: ${audioEnabled ? "On" : "Off"}`;
        soundToggle.setAttribute("aria-pressed", String(audioEnabled));
        soundToggle.setAttribute("aria-label", audioEnabled ? "Mute game sound" : "Enable game sound");
      }

      function toggleAudio() {
        audioEnabled = !audioEnabled;
        if (audioEnabled) ensureAudio();
        try {
          window.localStorage.setItem("groundbreak.soundEnabled", String(audioEnabled));
        } catch (error) {
          console.warn("Could not save the Groundbreak sound preference.", error);
        }
        updateSoundControl();
      }

      function loadAudioPreference() {
        try {
          audioEnabled = window.localStorage.getItem("groundbreak.soundEnabled") !== "false";
        } catch (error) {
          console.warn("Could not load the Groundbreak sound preference.", error);
        }
        updateSoundControl();
      }

      function updateFullscreenControl() {
        const isFullscreen = document.fullscreenElement === canvasFrame;
        fullscreenToggle.textContent = isFullscreen ? "Exit Fullscreen" : "Fullscreen";
        fullscreenToggle.setAttribute("aria-pressed", String(isFullscreen));
      }

      async function toggleFullscreen() {
        try {
          if (document.fullscreenElement === canvasFrame) {
            await document.exitFullscreen();
          } else if (canvasFrame.requestFullscreen) {
            await canvasFrame.requestFullscreen();
          } else {
            throw new Error("Fullscreen is not supported by this browser.");
          }
        } catch (error) {
          console.error("Could not change fullscreen mode.", error);
        }
      }

      function playTone(startFrequency, endFrequency, duration, type, delay, volume) {
        if (!audioEnabled || !audioContext) return;
        const start = audioContext.currentTime + delay;
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(startFrequency, start);
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(start);
        oscillator.stop(start + duration + 0.015);
      }

      function playSfx(name) {
        if (!audioEnabled || !audioContext) return;
        if (name === "jump") playTone(260, 680, 0.14, "sine", 0, 0.09);
        else if (name === "slam") playTone(330, 58, 0.2, "sawtooth", 0, 0.07);
        else if (name === "impact") playTone(105, 38, 0.24, "sine", 0, 0.19);
        else if (name === "stun") {
          playTone(620, 880, 0.16, "sine", 0, 0.07);
          playTone(880, 1120, 0.2, "sine", 0.075, 0.055);
        } else if (name === "combo") {
          playTone(420, 560, 0.13, "square", 0, 0.05);
          playTone(560, 760, 0.14, "square", 0.1, 0.055);
          playTone(760, 1040, 0.2, "square", 0.2, 0.06);
        }
      }

      function triggerHitStop(duration) {
        hitStopTimer = Math.max(hitStopTimer, duration);
      }

      function showFloatingText(x, y, text, color, size) {
        floatingTexts.push({
          x, y, text, color, size,
          life: 0.9,
          maxLife: 0.9,
          vy: -42
        });
      }

      function makeTargets() {
        const placements = [
          [0, 156], [0, 480], [0, 804],
          [1, 150], [1, 282],
          [2, 678], [2, 810],
          [3, 480]
        ];
        return placements.map(([platformIndex, x], id) => ({
          id, x,
          y: platforms[platformIndex].y - 19,
          platformId: platforms[platformIndex].id,
          radius: 10,
          phase: id * 1.7,
          collected: false
        }));
      }

      function isDown(action) {
        return keyMap[action].some((code) => keys.has(code)) ||
          keyMap[action].some((code) => touchKeys.has(code)) || gamepadDown.has(action);
      }

      function justPressed(action) {
        return keyMap[action].some((code) => pressed.has(code)) ||
          touchPressed.has(action) || gamepadPressed.has(action);
      }

      function pollGamepad() {
        gamepadPressed.clear();
        const pad = navigator.getGamepads
          ? Array.from(navigator.getGamepads()).find((candidate) => candidate && candidate.connected)
          : null;
        const current = new Set();
        if (pad) {
          const horizontal = pad.axes[0] || 0;
          const vertical = pad.axes[1] || 0;
          if (horizontal < -0.35 || pad.buttons[14] && pad.buttons[14].pressed) current.add("left");
          if (horizontal > 0.35 || pad.buttons[15] && pad.buttons[15].pressed) current.add("right");
          if (pad.buttons[0] && pad.buttons[0].pressed || pad.buttons[12] && pad.buttons[12].pressed) current.add("jump");
          if (vertical > 0.55 || pad.buttons[1] && pad.buttons[1].pressed || pad.buttons[13] && pad.buttons[13].pressed) current.add("down");
          if (pad.buttons[9] && pad.buttons[9].pressed) current.add("pause");
        }
        for (const action of current) {
          if (!previousGamepadDown.has(action)) gamepadPressed.add(action);
          gamepadDown.add(action);
        }
        if (previousGamepadDown.has("jump") && !current.has("jump") && player.vy < 0) {
          player.vy *= 0.48;
          player.jumpTime = 0.16;
        }
        for (const action of [...gamepadDown]) {
          if (!current.has(action)) gamepadDown.delete(action);
        }
        previousGamepadDown = current;
      }

      function beginJump() {
        player.vy = -JUMP_SPEED;
        player.grounded = false;
        player.groundPlatform = null;
        player.coyoteTime = 0;
        player.jumpTime = 0;
        player.jumpBuffer = 0;
        player.state = "normal";
        player.scaleTargetX = 0.78;
        player.scaleTargetY = 1.24;
        player.scaleTimer = 0.14;
        playSfx("jump");
        burst(player.x + player.width / 2, player.y + player.height, 7, "#65dff4", 95);
      }

      function beginSlam() {
        if (player.slamCooldown > 0 || player.state === "slamming" || player.state === "slam-windup") return;
        player.state = "slam-windup";
        player.slamStartY = player.y + player.height;
        player.vx = 0;
        player.vy = 0;
        player.grounded = false;
        player.groundPlatform = null;
        player.jumpTime = 0;
        player.slamWindup = 0.06;
        player.slamCooldown = 0.8;
        player.scaleTargetX = 0.72;
        player.scaleTargetY = 1.32;
        player.scaleTimer = 0.16;
        playSfx("slam");
      }

      function startDropThrough(now) {
        player.dropThroughUntil = now + 0.15;
        player.grounded = false;
        player.groundPlatform = null;
        player.y += 2;
        player.vy = Math.max(player.vy, 90);
      }

      function burst(x, y, count, color, speed) {
        for (let i = 0; i < count && particles.length < 260; i++) {
          const angle = Math.random() * Math.PI * 2;
          const velocity = speed * (0.35 + Math.random() * 0.65);
          const particle = particlePool.pop() || new Particle();
          particle.reset(x, y, color, Math.cos(angle) * velocity, Math.sin(angle) * velocity,
            0.24 + Math.random() * 0.3, 1.5 + Math.random() * 2.5, 360);
          particles.push(particle);
        }
      }

      function dustBurst(x, y) {
        for (let i = 0; i < 16 && particles.length < 260; i++) {
          const particle = particlePool.pop() || new Particle();
          const direction = i % 2 === 0 ? -1 : 1;
          particle.reset(
            x + (Math.random() - 0.5) * 18,
            y - 2,
            i % 3 === 0 ? "#9db4c5" : "#59728c",
            direction * (36 + Math.random() * 95),
            -18 - Math.random() * 68,
            0.28 + Math.random() * 0.3,
            2 + Math.random() * 3,
            110
          );
          particles.push(particle);
        }
      }

      function createShockwave(impactY) {
        const fallDistance = Math.max(0, impactY - player.slamStartY);
        const maxRadius = Math.min(390, 135 + fallDistance * 0.72);
        const life = 0.48 + Math.min(fallDistance, 550) / 1900;
        const wave = {
          x: player.x + player.width / 2,
          y: impactY,
          platformId: player.groundPlatform,
          radius: 0,
          previousRadius: 0,
          maxRadius,
          fallDistance,
          age: 0,
          life,
          hitTargets: new Set(),
          hitEnemies: new Set(),
          stunnedCount: 0,
          comboAwarded: false
        };
        shockwaves.push(wave);
        player.scaleTargetX = 1.4;
        player.scaleTargetY = 0.6;
        player.scaleTimer = 0.12;
        shakeIntensity = Math.max(shakeIntensity, Math.min(11, 3 + fallDistance * 0.014));
        triggerHitStop(0.04);
        playSfx("impact");
        burst(wave.x, impactY, 20, "#79eaff", 210);
        dustBurst(wave.x, impactY);

        for (const target of targets) {
          if (target.collected || target.platformId !== player.groundPlatform) continue;
          if (Math.abs(target.x - wave.x) <= target.radius + 3) collectTarget(target);
        }
      }

      function updateVitals() {
        const charge = Math.max(0, 1 - player.slamCooldown / 0.8);
        energyElement.textContent = `${Math.round(charge * 100)}%`;
        healthElement.textContent = `${"♥ ".repeat(player.health).trim()}${"♡ ".repeat(maxHealth - player.health)}`.trim();
      }

      function addScore(points) {
        score = Math.max(0, score + points);
        scoreElement.textContent = String(score).padStart(2, "0");
        if (score > highScore) {
          highScore = score;
          try {
            window.localStorage.setItem("groundbreak.highScore", String(highScore));
          } catch (error) {
            console.warn("Could not save the Groundbreak high score.", error);
          }
        }
      }

      function loadHighScore() {
        try {
          const storedScore = Number(window.localStorage.getItem("groundbreak.highScore"));
          if (Number.isFinite(storedScore) && storedScore >= 0) highScore = Math.floor(storedScore);
        } catch (error) {
          console.warn("Could not load the Groundbreak high score.", error);
        }
      }

      function defeatEnemy(enemy, points, color) {
        if (enemy.dead) return;
        enemy.dead = true;
        const awardedPoints = GameRules.scoreFor(points, comboMultiplier);
        addScore(awardedPoints);
        showFloatingText(enemy.x + enemy.width / 2, enemy.y, `+${awardedPoints}`, "#ffe18a", 19);
        burst(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, 18, color, 185);
        shakeIntensity = Math.max(shakeIntensity, 4);
        triggerHitStop(0.04);
      }

      function stunEnemies(wave) {
        let landedHit = false;
        for (const enemy of enemies) {
          if (enemy.dead || enemy.state === "stunned" || wave.hitEnemies.has(enemy.id)) continue;
          const eligible = enemy.archetype === "flyer"
            ? wave.fallDistance >= 170
            : enemy.grounded && enemy.platformId === wave.platformId &&
              Math.abs(enemy.y + enemy.height - wave.y) <= 24;
          if (!eligible) continue;
          const distance = Math.abs(enemy.x + enemy.width / 2 - wave.x);
          if (distance > wave.radius + enemy.width / 2) continue;

          wave.hitEnemies.add(enemy.id);
          enemy.stun(0.75 + Math.min(wave.fallDistance, 550) / 360);
          wave.stunnedCount += 1;
          burst(enemy.x + enemy.width / 2, enemy.y, enemy.archetype === "shielded" ? 14 : 8,
            enemy.archetype === "shielded" ? "#ffd28a" : "#b8a5ff", 130);
          if (enemy.archetype === "shielded") {
            burst(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2, 8, "#fff0a8", 170);
          }
          landedHit = true;

        }
        if (landedHit) {
          player.slamCooldown = 0;
          playSfx("stun");
          updateVitals();
        }
      }

      function awardWaveCombo(wave) {
        if (wave.comboAwarded) return;
        const combo = GameRules.comboFor(wave.stunnedCount);
        if (!combo) return;
        wave.comboAwarded = true;
        comboMultiplier = combo.multiplier;
        comboTimer = 2.2;
        addScore(combo.bonus);
        showFloatingText(wave.x, wave.y - 42, combo.label, "#a9f6ff", 23);
        showFloatingText(wave.x, wave.y - 18, `+${combo.bonus}`, "#ffe18a", 17);
        playSfx("combo");
      }

      function damagePlayer(enemy) {
        player.health -= 1;
        player.iFrames = 1.15;
        player.vx = (player.x + player.width / 2 < enemy.x + enemy.width / 2 ? -1 : 1) * 280;
        player.vy = -320;
        player.state = "normal";
        player.grounded = false;
        player.groundPlatform = null;
        shakeIntensity = Math.max(shakeIntensity, 6);
        burst(player.x + player.width / 2, player.y + player.height / 2, 12, "#ff7189", 145);
        showFloatingText(player.x + player.width / 2, player.y, "-1 HP", "#ff8296", 20);
        if (player.health <= 0) {
          player.health = 0;
          gameState = GameState.GAMEOVER;
          keys.clear();
        }
        updateVitals();
      }

      function collectTarget(target) {
        target.collected = true;
        addScore(10);
        burst(target.x, target.y, 13, "#ffd977", 150);
        if (targets.every((item) => item.collected)) respawnTimer = 1.25;
      }

      function update(dt, now) {
        if (gameState !== GameState.PLAYING) return;
        player.animationTime += dt;
        player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);
        player.slamCooldown = Math.max(0, player.slamCooldown - dt);
        player.iFrames = Math.max(0, player.iFrames - dt);
        if (comboTimer > 0) {
          comboTimer -= dt;
          if (comboTimer <= 0) comboMultiplier = 1;
        }
        if (player.scaleTimer > 0) {
          player.scaleTimer -= dt;
          if (player.scaleTimer <= 0) {
            player.scaleTargetX = 1;
            player.scaleTargetY = 1;
          }
        }
        player.scaleX += (player.scaleTargetX - player.scaleX) * Math.min(1, dt * 14);
        player.scaleY += (player.scaleTargetY - player.scaleY) * Math.min(1, dt * 14);
        if (player.state === "recovery") {
          player.recovery -= dt;
          if (player.recovery <= 0) player.state = "normal";
        }
        if (player.state === "slam-windup") {
          player.slamWindup -= dt;
          if (player.slamWindup <= 0) {
            player.state = "slamming";
            player.vy = 1400;
          }
        }

        if (justPressed("down")) {
          if (!player.grounded && player.state === "normal") {
            beginSlam();
          } else if (
            player.grounded &&
            player.groundPlatform !== "floor" &&
            player.state === "normal"
          ) {
            startDropThrough(now);
          }
        }

        if (justPressed("jump")) player.jumpBuffer = 0.12;
        if (player.jumpBuffer > 0 && (player.grounded || player.coyoteTime > 0) &&
            player.state === "normal") {
          beginJump();
        }

        const canSteer = player.state === "normal";
        const direction = (isDown("right") ? 1 : 0) - (isDown("left") ? 1 : 0);
        if (canSteer && direction !== 0) {
          player.vx += direction * 2500 * dt;
          player.vx = Math.max(-390, Math.min(390, player.vx));
          player.facing = direction;
        } else if (canSteer) {
          const friction = player.grounded ? 2300 : 680;
          const amount = friction * dt;
          player.vx = Math.abs(player.vx) <= amount ? 0 : player.vx - Math.sign(player.vx) * amount;
        }

        if (player.state === "slamming") {
          player.vx = 0;
          player.vy = 1400;
        } else if (player.state === "slam-windup") {
          player.vx = 0;
          player.vy = 0;
        } else if (player.state !== "recovery") {
          const holdingJump = isDown("jump") && player.vy < 0 && player.jumpTime < 0.16;
          player.vy += (holdingJump ? GRAVITY * 0.58 : GRAVITY) * dt;
          if (holdingJump) player.jumpTime += dt;
        }

        const oldBottom = player.y + player.height;
        for (const enemy of enemies) enemy.update(dt, now);
        waveManager.update(dt);
        player.x += player.vx * dt;
        player.x = Math.max(0, Math.min(WIDTH - player.width, player.x));
        player.y += player.vy * dt;
        player.grounded = false;
        player.groundPlatform = null;

        for (const enemy of enemies) {
          if (enemy.dead) continue;
          if (!GameRules.overlapsAabb(player, enemy)) continue;

          const headStomp = player.state === "slamming" &&
            oldBottom <= enemy.y + 9 && player.y + player.height >= enemy.y;
          if (headStomp) {
            defeatEnemy(enemy, 150, "#ffd071");
            player.slamCooldown = 0;
            updateVitals();
          } else if (enemy.state === "stunned") {
            defeatEnemy(enemy, 100, "#b8a5ff");
          } else if (player.iFrames <= 0) {
            damagePlayer(enemy);
          }
        }

        if (player.vy >= 0) {
          for (const platform of platforms) {
            const crossedTop = oldBottom <= platform.y && player.y + player.height >= platform.y;
            const overlapsX = player.x + player.width > platform.x && player.x < platform.x + platform.width;
            const dropGraceOver = now >= player.dropThroughUntil || platform.kind === "floor";
            if (crossedTop && overlapsX && dropGraceOver) {
              player.y = platform.y - player.height;
              player.vy = 0;
              player.grounded = true;
              player.groundPlatform = platform.id;
              if (player.state === "slamming") {
                createShockwave(platform.y);
                player.state = "recovery";
                player.recovery = 0.15;
                player.vx = 0;
              }
              break;
            }
          }
        }

        if (player.grounded) player.coyoteTime = 0.095;
        else player.coyoteTime = Math.max(0, player.coyoteTime - dt);

        if (player.state === "recovery") {
          player.vx = 0;
          player.y = player.groundPlatform
            ? platforms.find((platform) => platform.id === player.groundPlatform).y - player.height
            : player.y;
        }

        for (const wave of shockwaves) {
          wave.age += dt;
          const progress = Math.min(1, wave.age / wave.life);
          wave.previousRadius = wave.radius;
          wave.radius = wave.maxRadius * (1 - (1 - progress) * (1 - progress));
          for (const target of targets) {
            if (target.collected || target.platformId !== wave.platformId) continue;
            if (wave.hitTargets.has(target.id)) continue;
            if (
              Math.abs(target.x - wave.x) <= wave.radius + target.radius &&
              Math.abs(target.y - wave.y) <= 34
            ) {
              wave.hitTargets.add(target.id);
              collectTarget(target);
            }
          }
          stunEnemies(wave);
          if (wave.age >= wave.life) awardWaveCombo(wave);
        }
        shockwaves = shockwaves.filter((wave) => wave.age < wave.life);
        enemies = enemies.filter((enemy) => !enemy.dead);

        for (const particle of particles) {
          particle.update(dt);
        }
        const activeParticles = [];
        for (const particle of particles) {
          if (particle.life > 0) activeParticles.push(particle);
          else if (particlePool.length < 320) particlePool.push(particle);
        }
        particles = activeParticles;
        for (const text of floatingTexts) {
          text.life -= dt;
          text.y += text.vy * dt;
        }
        floatingTexts = floatingTexts.filter((text) => text.life > 0);
        shakeIntensity = Math.max(0, shakeIntensity - 28 * dt);

        if (respawnTimer > 0) {
          respawnTimer -= dt;
          if (respawnTimer <= 0) targets = makeTargets();
        }

        if (player.y > HEIGHT + 100) {
          player.health = 0;
          gameState = GameState.GAMEOVER;
        }
        updateVitals();
        pressed.clear();
        touchPressed.clear();
        gamepadPressed.clear();
      }

      function roundedRect(x, y, width, height, radius) {
        ctx.beginPath();
        ctx.roundRect(x, y, width, height, radius);
      }

      function drawBackground(time) {
        const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
        gradient.addColorStop(0, "#0b1425");
        gradient.addColorStop(0.65, "#101c30");
        gradient.addColorStop(1, "#111c2c");
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);

        for (const star of stars) {
          const alpha = 0.22 + (Math.sin(time * 0.001 + star.phase) + 1) * 0.17;
          ctx.fillStyle = `rgba(158, 197, 235, ${alpha})`;
          ctx.fillRect(star.x, star.y, star.size, star.size);
        }

        ctx.fillStyle = "rgba(57, 91, 137, .11)";
        for (let i = 0; i < 13; i++) {
          const x = i * 86 - 10;
          const height = 50 + ((i * 43) % 92);
          ctx.fillRect(x, 477 - height, 48, height);
          ctx.fillStyle = "rgba(123, 164, 211, .08)";
          for (let row = 0; row < Math.floor(height / 18); row++) {
            ctx.fillRect(x + 9, 395 - row * 18, 3, 3);
            ctx.fillRect(x + 26, 395 - row * 18, 3, 3);
          }
          ctx.fillStyle = "rgba(57, 91, 137, .11)";
        }

        ctx.strokeStyle = "rgba(116, 161, 206, .055)";
        ctx.lineWidth = 1;
        for (let x = 0; x <= WIDTH; x += 48) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, 506);
          ctx.stroke();
        }
        for (let y = 42; y < 506; y += 48) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(WIDTH, y);
          ctx.stroke();
        }

        const glow = ctx.createRadialGradient(WIDTH / 2, 506, 10, WIDTH / 2, 506, 450);
        glow.addColorStop(0, "rgba(40, 151, 196, .13)");
        glow.addColorStop(1, "rgba(40, 151, 196, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 220, WIDTH, 320);
      }

      function drawPlatforms() {
        for (const platform of platforms) {
          if (platform.kind === "floor") {
            ctx.fillStyle = "#121f31";
            ctx.fillRect(platform.x, platform.y, platform.width, platform.height);
            ctx.fillStyle = "#273a50";
            ctx.fillRect(platform.x, platform.y, platform.width, 3);
            ctx.fillStyle = "rgba(101, 156, 197, .15)";
            for (let x = 15; x < WIDTH; x += 34) {
              ctx.fillRect(x, platform.y + 13, 14, 2);
            }
            continue;
          }

          const topColor = platform.kind === "high" ? "#51cce7" : "#62a9cc";
          ctx.save();
          ctx.shadowColor = topColor;
          ctx.shadowBlur = 17;
          roundedRect(platform.x, platform.y, platform.width, platform.height, 5);
          ctx.fillStyle = "#1a2c40";
          ctx.fill();
          ctx.restore();

          roundedRect(platform.x, platform.y, platform.width, platform.height, 5);
          ctx.fillStyle = "#1b2b3f";
          ctx.fill();
          roundedRect(platform.x, platform.y, platform.width, 4, 3);
          ctx.fillStyle = topColor;
          ctx.fill();
          ctx.fillStyle = "rgba(178, 235, 255, .35)";
          for (let x = platform.x + 14; x < platform.x + platform.width - 8; x += 28) {
            ctx.fillRect(x, platform.y + 9, 9, 2);
          }
        }
      }

      function drawPortals(time) {
        const warning = waveManager && waveManager.warning > 0;
        const side = waveManager ? waveManager.portalSide : "left";
        for (const portalSide of ["left", "right"]) {
          const x = portalSide === "left" ? 30 : WIDTH - 30;
          const active = warning && portalSide === side;
          const pulse = 0.6 + (Math.sin(time * 0.012) + 1) * 0.2;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = active ? `rgba(255, 115, 145, ${pulse})` : "rgba(90, 151, 196, .4)";
          ctx.shadowColor = active ? "#ff6389" : "#4d9ac8";
          ctx.shadowBlur = active ? 22 : 9;
          ctx.lineWidth = active ? 3 : 2;
          ctx.beginPath();
          ctx.ellipse(x, platforms[0].y - 2, active ? 16 : 11, active ? 25 : 17, 0, Math.PI, Math.PI * 2);
          ctx.stroke();
          if (active) {
            ctx.fillStyle = `rgba(255, 87, 128, ${pulse * 0.2})`;
            ctx.beginPath();
            ctx.ellipse(x, platforms[0].y - 2, 13, 19, 0, Math.PI, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      function drawEnemies(time) {
        for (const enemy of enemies) {
          const stunned = enemy.state === "stunned";
          const frameIndex = Math.floor(time / 150) % 2;
          const sprite = stunned
            ? spriteAssets.enemy.stunned
            : spriteAssets.enemy[enemy.archetype][frameIndex];
          ctx.save();
          if (stunned && Math.floor(time / 90) % 2 === 0) ctx.globalAlpha = 0.62;
          ctx.shadowColor = stunned ? "#b8a5ff" : "#8e83ff";
          ctx.shadowBlur = stunned ? 20 : 10;
          ctx.imageSmoothingEnabled = false;
          ctx.translate(enemy.x + enemy.width / 2, enemy.y + enemy.height / 2);
          ctx.scale(enemy.facing, 1);
          drawPixelSprite(sprite, -enemy.width / 2, -enemy.height / 2, enemy.width, enemy.height);
          ctx.shadowBlur = 0;
          ctx.restore();
          ctx.save();
          if (enemy.archetype === "shielded" && !stunned) {
            const shieldX = enemy.facing > 0 ? enemy.x + enemy.width - 5 : enemy.x - 3;
            ctx.fillStyle = "#d8efff";
            ctx.fillRect(shieldX, enemy.y + 8, 5, 18);
            ctx.fillStyle = "#7397b5";
            ctx.fillRect(shieldX + 1, enemy.y + 10, 3, 14);
            ctx.fillStyle = "#e8fbff";
            ctx.fillRect(shieldX + 2, enemy.y + 12, 1, 10);
          }

          if (stunned) {
            ctx.globalAlpha = 1;
            for (let i = 0; i < 3; i++) {
              const angle = time * 0.006 + i * Math.PI * 2 / 3;
              const sx = enemy.x + enemy.width / 2 + Math.cos(angle) * 17;
              const sy = enemy.y - 7 + Math.sin(angle) * 5;
              ctx.fillStyle = "#e2d5ff";
              ctx.fillRect(Math.round(sx - 2), Math.round(sy - 2), 5, 5);
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(Math.round(sx), Math.round(sy - 1), 1, 3);
              ctx.fillRect(Math.round(sx - 1), Math.round(sy), 3, 1);
            }
          }
          ctx.restore();
        }
      }

      function drawTargets(time) {
        for (const target of targets) {
          if (target.collected) continue;
          const bob = Math.sin(time * 0.003 + target.phase) * 3;
          const y = target.y + bob;
          const pulse = 1 + Math.sin(time * 0.005 + target.phase) * 0.12;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.shadowColor = "#ffc96a";
          ctx.shadowBlur = 17;
          ctx.fillStyle = "rgba(255, 207, 106, .22)";
          ctx.beginPath();
          ctx.arc(target.x, y, target.radius * 1.65 * pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#ffd978";
          ctx.beginPath();
          ctx.arc(target.x, y, target.radius * pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#fff6cf";
          ctx.beginPath();
          ctx.arc(target.x - 2, y - 2, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      function drawShockwaves() {
        for (const wave of shockwaves) {
          const progress = wave.age / wave.life;
          const alpha = Math.max(0, 1 - progress);
          const halfWidth = Math.sqrt(Math.max(0, wave.maxRadius ** 2 - wave.radius ** 2));
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.lineCap = "round";
          ctx.shadowColor = "#53dcff";
          ctx.shadowBlur = 22 * alpha;
          ctx.strokeStyle = `rgba(107, 230, 255, ${alpha * 0.78})`;
          ctx.lineWidth = 2 + alpha * 3;
          ctx.beginPath();
          ctx.moveTo(wave.x - wave.radius, wave.y);
          ctx.lineTo(wave.x + wave.radius, wave.y);
          ctx.stroke();

          ctx.strokeStyle = `rgba(79, 205, 255, ${alpha * 0.83})`;
          ctx.lineWidth = 2 + alpha * 2;
          ctx.beginPath();
          ctx.ellipse(wave.x, wave.y, wave.radius, Math.max(4, wave.radius * 0.12), 0, Math.PI, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = `rgba(173, 246, 255, ${alpha * 0.6})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(wave.x - halfWidth, wave.y - 5);
          ctx.quadraticCurveTo(wave.x, wave.y - 29 * alpha, wave.x + halfWidth, wave.y - 5);
          ctx.stroke();
          ctx.restore();
        }
      }

      function drawPlayer(time) {
        const bob = player.grounded && player.state === "normal"
          ? Math.sin(player.animationTime * 9) * 1
          : 0;
        const x = player.x;
        const y = player.y + bob;
        const slamming = player.state === "slamming";
        const telegraphing = player.state === "slam-windup";
        const spriteFrames = slamming || telegraphing
          ? spriteAssets.player.slam
          : !player.grounded
            ? spriteAssets.player.jump
            : Math.abs(player.vx) > 20
              ? spriteAssets.player.run[Math.floor(player.animationTime * 12) % 2]
              : spriteAssets.player.idle[Math.floor(player.animationTime * 3) % 2];

        ctx.save();
        if (player.iFrames > 0 && Math.floor(time / 80) % 2 === 0) ctx.globalAlpha = 0.35;
        if (telegraphing) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = "rgba(255, 208, 112, .85)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x + player.width / 2, y + player.height / 2, 29 + Math.sin(time * 0.05) * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.translate(x + player.width / 2, y + player.height / 2);
        ctx.rotate(slamming || telegraphing ? Math.sin(time * 0.04) * 0.04 : 0);
        ctx.scale(player.scaleX * player.facing, player.scaleY);
        ctx.imageSmoothingEnabled = false;
        ctx.shadowColor = slamming || telegraphing ? "#ffb94f" : "#46dcff";
        ctx.shadowBlur = slamming || telegraphing ? 22 : 14;
        drawPixelSprite(spriteFrames, -player.width / 2, -player.height / 2, player.width, player.height);
        ctx.restore();
      }

      function drawParticles() {
        for (const particle of particles) {
          ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
          ctx.fillStyle = particle.color;
          ctx.fillRect(Math.round(particle.x), Math.round(particle.y),
            Math.max(1, Math.round(particle.size)), Math.max(1, Math.round(particle.size)));
        }
        for (const text of floatingTexts) {
          ctx.globalAlpha = Math.max(0, text.life / text.maxLife);
          ctx.textAlign = "center";
          ctx.font = `800 ${text.size}px system-ui, sans-serif`;
          ctx.shadowColor = text.color;
          ctx.shadowBlur = 12;
          ctx.fillStyle = "#101827";
          ctx.fillText(text.text, text.x + 1, text.y + 2);
          ctx.fillStyle = text.color;
          ctx.fillText(text.text, text.x, text.y);
          ctx.shadowBlur = 0;
        }
        ctx.globalAlpha = 1;
      }

      function drawCallout() {
        if (score !== 0 || performance.now() - startedAt > 6500) return;
        ctx.save();
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(190, 211, 235, .77)";
        ctx.font = "600 12px system-ui, sans-serif";
        ctx.fillText("JUMP TO BUILD HEIGHT  ·  SLAM STUNS ENEMIES  ·  TOUCH STUNNED FOES TO SCORE", WIDTH / 2, 100);
        ctx.restore();
      }

      function drawWaveStatus() {
        if (gameState !== GameState.PLAYING) return;
        let message = "";
        if (waveManager.warning > 0) {
          const archetype = waveManager.queue[0];
          const seconds = Math.max(0, Math.ceil(waveManager.warning * 10) / 10);
          message = `${archetype.toUpperCase()} INCOMING  ·  ${seconds.toFixed(1)}s`;
        } else if (waveManager.queue.length > 0) {
          const seconds = Math.max(0, Math.ceil(waveManager.spawnDelay * 10) / 10);
          message = `${enemies.length} ACTIVE  ·  NEXT SPAWN ${seconds.toFixed(1)}s`;
        } else if (enemies.length > 0) {
          message = `${enemies.length} ${enemies.length === 1 ? "ENEMY" : "ENEMIES"} REMAINING`;
        } else if (waveManager.intermission > 0) {
          const seconds = Math.max(0, 1.6 - waveManager.intermission);
          message = `WAVE CLEAR  ·  NEXT WAVE ${seconds.toFixed(1)}s`;
        }
        if (!message) return;

        ctx.save();
        ctx.textAlign = "center";
        ctx.font = "700 11px system-ui, sans-serif";
        const width = Math.min(300, ctx.measureText(message).width + 28);
        roundedRect((WIDTH - width) / 2, 84, width, 25, 8);
        ctx.fillStyle = waveManager.warning > 0
          ? "rgba(91, 28, 51, .85)" : "rgba(8, 17, 31, .76)";
        ctx.fill();
        ctx.strokeStyle = waveManager.warning > 0
          ? "rgba(255, 115, 145, .55)" : "rgba(119, 164, 208, .25)";
        ctx.stroke();
        ctx.fillStyle = waveManager.warning > 0 ? "#ffb2c2" : "#b5c8df";
        ctx.fillText(message, WIDTH / 2, 101);
        ctx.restore();
      }

      function drawCanvasHUD() {
        ctx.save();
        roundedRect(12, 12, WIDTH - 24, 62, 11);
        ctx.fillStyle = "rgba(7, 13, 25, .88)";
        ctx.fill();
        ctx.strokeStyle = "rgba(119, 164, 208, .22)";
        ctx.lineWidth = 1;
        ctx.stroke();

        const columns = [
          { x: 30, label: "PLAYER HP" },
          { x: 190, label: "SCORE" },
          { x: 370, label: "COMBO" },
          { x: 555, label: "WAVE" },
          { x: 730, label: "SLAM ENERGY" }
        ];
        ctx.textAlign = "left";
        ctx.font = "700 9px system-ui, sans-serif";
        ctx.fillStyle = "#8498b5";
        for (const column of columns) ctx.fillText(column.label, column.x, 31);

        ctx.font = "700 17px system-ui, sans-serif";
        ctx.fillStyle = "#ff8296";
        ctx.fillText("♥".repeat(player.health) + "♡".repeat(maxHealth - player.health), 30, 55);
        roundedRect(30, 62, 100, 5, 3);
        ctx.fillStyle = "#2d263b";
        ctx.fill();
        if (player.health > 0) {
          roundedRect(30, 62, 100 * player.health / maxHealth, 5, 3);
          ctx.fillStyle = "#ff7189";
          ctx.fill();
        }
        ctx.fillStyle = "#78ebff";
        ctx.fillText(String(score).padStart(5, "0"), 190, 55);
        ctx.fillStyle = comboMultiplier > 1 ? "#ffe18a" : "#9db0ca";
        ctx.fillText(comboMultiplier > 1 ? `${comboMultiplier}x` : "—", 370, 55);
        ctx.fillStyle = "#e8f1ff";
        ctx.fillText(String(waveManager.wave).padStart(2, "0"), 555, 55);

        const gaugeX = 730;
        const gaugeY = 45;
        const gaugeWidth = 196;
        const charge = Math.max(0, 1 - player.slamCooldown / 0.8);
        roundedRect(gaugeX, gaugeY, gaugeWidth, 10, 5);
        ctx.fillStyle = "#243248";
        ctx.fill();
        if (charge > 0) {
          roundedRect(gaugeX, gaugeY, Math.max(10, gaugeWidth * charge), 10, 5);
          ctx.fillStyle = charge >= 1 ? "#67dff3" : "#efb967";
          ctx.fill();
        }
        ctx.font = "600 9px system-ui, sans-serif";
        ctx.textAlign = "right";
        ctx.fillStyle = "#9db0ca";
        ctx.fillText(`${Math.ceil(player.slamCooldown * 10) / 10}s`, 926, 38);
        ctx.restore();
      }

      function drawGameOverlay() {
        if (gameState === GameState.PLAYING) return;
        ctx.save();
        ctx.fillStyle = "rgba(5, 9, 18, .72)";
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
        roundedRect(250, 150, 460, 250, 18);
        ctx.fillStyle = "rgba(12, 21, 37, .96)";
        ctx.fill();
        ctx.strokeStyle = "rgba(100, 203, 235, .45)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.fillStyle = "#80eaff";
        ctx.font = "800 15px system-ui, sans-serif";
        ctx.fillText("GROUNDBREAK", WIDTH / 2, 205);
        ctx.fillStyle = "#f0f6ff";
        ctx.font = "800 35px system-ui, sans-serif";
        if (gameState === GameState.MENU) {
          ctx.fillText("BREAK THE GROUND", WIDTH / 2, 263);
          ctx.fillStyle = "#9eb2cc";
          ctx.font = "500 15px system-ui, sans-serif";
          ctx.fillText("Stun the pack. Chain your slams. Survive the waves.", WIDTH / 2, 301);
          ctx.fillStyle = "#7de8ff";
          ctx.font = "700 14px system-ui, sans-serif";
          ctx.fillText("PRESS ENTER TO START", WIDTH / 2, 350);
        } else if (gameState === GameState.PAUSED) {
          ctx.fillText("PAUSED", WIDTH / 2, 263);
          ctx.fillStyle = "#9eb2cc";
          ctx.font = "500 15px system-ui, sans-serif";
          ctx.fillText("Your arena is waiting.", WIDTH / 2, 301);
          ctx.fillStyle = "#7de8ff";
          ctx.font = "700 14px system-ui, sans-serif";
          ctx.fillText("PRESS P OR ENTER TO RESUME", WIDTH / 2, 350);
        } else {
          ctx.fillText("RUN OVER", WIDTH / 2, 258);
          ctx.fillStyle = "#c5d5e9";
          ctx.font = "600 18px system-ui, sans-serif";
          ctx.fillText(`FINAL SCORE  ${String(score).padStart(5, "0")}     WAVE  ${waveManager.wave}`, WIDTH / 2, 303);
          ctx.fillStyle = "#9eb2cc";
          ctx.font = "500 13px system-ui, sans-serif";
          ctx.fillText(`BEST SCORE  ${String(highScore).padStart(5, "0")}`, WIDTH / 2, 327);
          ctx.fillStyle = "#7de8ff";
          ctx.font = "700 14px system-ui, sans-serif";
          ctx.fillText("PRESS R OR ENTER TO PLAY AGAIN", WIDTH / 2, 365);
        }
        ctx.restore();
      }

      function render(time) {
        const cameraShake = reducedMotion.matches ? 0 : shakeIntensity;
        const shakeX = cameraShake > 0 ? Math.sin(time * 0.083) * cameraShake : 0;
        const shakeY = cameraShake > 0 ? Math.cos(time * 0.097) * cameraShake * 0.55 : 0;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, WIDTH, HEIGHT);
        ctx.save();
        ctx.translate(shakeX, shakeY);
        drawBackground(time);
        drawPlatforms();
        drawPortals(time);
        drawShockwaves();
        drawTargets(time);
        drawEnemies(time);
        drawParticles();
        drawPlayer(time);
        drawCallout();
        drawWaveStatus();
        ctx.restore();

        drawGameOverlay();
        drawCanvasHUD();
        if (gameState === GameState.PLAYING) {
          if (player.state === "slam-windup") stateElement.textContent = "TELEGRAPH";
          else if (player.state === "slamming") stateElement.textContent = "SLAMMING";
          else if (player.state === "recovery") stateElement.textContent = "RECOVERY";
          else if (player.grounded) stateElement.textContent = "GROUNDED";
          else if (player.vy < 0) stateElement.textContent = "AIRBORNE";
          else if (player.vy > 0) stateElement.textContent = "FALLING";
          else stateElement.textContent = "READY";
        } else {
          stateElement.textContent = gameState;
        }
        waveElement.textContent = String(waveManager.wave);
      }

      function frame(timestamp) {
        if (!lastFrame) lastFrame = timestamp;
        const frameTime = Math.min((timestamp - lastFrame) / 1000, 0.05);
        lastFrame = timestamp;
        pollGamepad();
        if (gamepadPressed.has("pause")) {
          if (gameState === GameState.MENU || gameState === GameState.GAMEOVER) startGame();
          else togglePause();
          gamepadPressed.clear();
        }
        if (gameState === GameState.PLAYING) {
          if (hitStopTimer > 0) {
            hitStopTimer = Math.max(0, hitStopTimer - frameTime);
            accumulator = 0;
          } else {
            visualTime += frameTime * 1000;
            accumulator += frameTime;
            while (accumulator >= STEP) {
              update(STEP, timestamp / 1000);
              accumulator -= STEP;
              if (hitStopTimer > 0 || gameState !== GameState.PLAYING) {
                accumulator = 0;
                break;
              }
            }
          }
        } else {
          accumulator = 0;
          if (gameState === GameState.MENU) visualTime += frameTime * 1000;
        }
        render(visualTime);
        requestAnimationFrame(frame);
      }

      const handledKeys = new Set([
        ...keyMap.left, ...keyMap.right, ...keyMap.jump, ...keyMap.down,
        "KeyR", "KeyP", "KeyM", "Enter", "Escape"
      ]);

      window.addEventListener("keydown", (event) => {
        if (!handledKeys.has(event.code)) return;
        event.preventDefault();
        if (event.repeat) return;

        if (event.code === "KeyR") {
          startGame();
        } else if (event.code === "Enter") {
          if (gameState === GameState.MENU || gameState === GameState.GAMEOVER) startGame();
          else if (gameState === GameState.PAUSED) togglePause();
        } else if (event.code === "KeyP" || event.code === "Escape") {
          togglePause();
        } else if (event.code === "KeyM") {
          toggleAudio();
        } else {
          if (!keys.has(event.code)) pressed.add(event.code);
          keys.add(event.code);
        }
      });

      window.addEventListener("keyup", (event) => {
        if (handledKeys.has(event.code)) {
          keys.delete(event.code);
          if (keyMap.jump.includes(event.code) && player.vy < 0) {
            player.vy *= 0.48;
            player.jumpTime = 0.16;
          }
        }
      });

      const touchCodes = { left: "KeyA", right: "KeyD", jump: "Space", down: "ArrowDown" };
      for (const button of document.querySelectorAll(".touch-button")) {
        const action = button.dataset.action;
        const code = touchCodes[action];
        if (!code) continue;

        button.addEventListener("pointerdown", (event) => {
          event.preventDefault();
          button.setPointerCapture(event.pointerId);
          touchKeys.add(code);
          touchPressed.add(action);
          button.classList.add("is-pressed");
          canvas.focus({ preventScroll: true });
        });

        const release = (event) => {
          event.preventDefault();
          touchKeys.delete(code);
          button.classList.remove("is-pressed");
          if (action === "jump" && player.vy < 0) {
            player.vy *= 0.48;
            player.jumpTime = 0.16;
          }
        };
        button.addEventListener("pointerup", release);
        button.addEventListener("pointercancel", release);
        button.addEventListener("lostpointercapture", release);
      }

      document.querySelector(".touch-pause").addEventListener("click", (event) => {
        event.stopPropagation();
        togglePause();
      });

      window.addEventListener("blur", () => {
        keys.clear();
        pressed.clear();
        touchKeys.clear();
        touchPressed.clear();
        if (gameState === GameState.PLAYING) gameState = GameState.PAUSED;
      });

      document.addEventListener("visibilitychange", () => {
        if (document.hidden && gameState === GameState.PLAYING) {
          gameState = GameState.PAUSED;
          keys.clear();
          pressed.clear();
          accumulator = 0;
          hitStopTimer = 0;
        }
      });

      document.getElementById("reset").addEventListener("click", () => {
        startGame();
        canvas.focus();
      });
      soundToggle.addEventListener("click", toggleAudio);
      fullscreenToggle.addEventListener("click", toggleFullscreen);
      document.addEventListener("fullscreenchange", updateFullscreenControl);

      loadHighScore();
      loadAudioPreference();
      resetGame();
      gameState = GameState.MENU;
      canvas.addEventListener("click", () => {
        if (gameState === GameState.MENU || gameState === GameState.GAMEOVER) startGame();
        else if (gameState === GameState.PAUSED) togglePause();
      });
      requestAnimationFrame(frame);
    })();
