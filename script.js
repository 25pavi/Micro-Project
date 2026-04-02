// ===== SETUP =====
const C = document.getElementById('gameCanvas');
const X = C.getContext('2d');
const W = 900, H = 500, GY = H - 72;

// ===== CHARACTERS =====
const CHARS = [
    { id:'blaze', name:'Action', pri:'#FF6B6B', sec:'#FFB627', acc:'#E8486A', trail:'rgba(255,107,107,0.3)' },
    { id:'frost', name:'Spiral', pri:'#4ECDC4', sec:'#56E0F0', acc:'#2EC4B6', trail:'rgba(78,205,196,0.3)' },
    { id:'violet', name:'Swimmer', pri:'#9B72CF', sec:'#C084FC', acc:'#7C3AED', trail:'rgba(155,114,207,0.3)' },
    { id:'jade', name:'Emo', pri:'#55B97D', sec:'#A3E635', acc:'#22C55E', trail:'rgba(85,185,125,0.3)' }
];
let selChar = 0;

// Build character select UI
const charGrid = document.getElementById('char-grid');
CHARS.forEach((c, i) => {
    const card = document.createElement('div');
    card.className = 'char-card' + (i === 0 ? ' selected' : '');
    card.innerHTML = `<canvas class="char-preview" width="40" height="50"></canvas><div class="char-name" style="color:${c.pri}">${c.name}</div>`;
    card.onclick = () => {
        document.querySelectorAll('.char-card').forEach(el => el.classList.remove('selected'));
        card.classList.add('selected');
        selChar = i;
    };
    charGrid.appendChild(card);
    // Draw preview
    const pc = card.querySelector('canvas').getContext('2d');
    drawCharPreview(pc, c);
});

function drawCharPreview(c, ch) {
    c.clearRect(0, 0, 40, 50);
    // Body
    c.fillStyle = ch.pri;
    c.beginPath(); c.roundRect(10, 14, 20, 24, 4); c.fill();
    // Head
    c.fillStyle = ch.sec;
    c.beginPath(); c.arc(20, 10, 8, 0, Math.PI * 2); c.fill();
    // Eyes
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(22, 9, 2.5, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1a1a2e';
    c.beginPath(); c.arc(22.5, 9, 1.2, 0, Math.PI * 2); c.fill();
    // Legs
    c.fillStyle = ch.acc;
    c.fillRect(12, 38, 6, 10);
    c.fillRect(22, 38, 6, 10);
}

// ===== DIFFICULTY =====
const DIFFS = {
    easy: { speed: 0.7, obstMul: 0.6, maxSpeed: 2, label: 'CHILL' },
    normal: { speed: 1, obstMul: 1, maxSpeed: 3, label: 'NORMAL' },
    hard: { speed: 1.4, obstMul: 1.5, maxSpeed: 4, label: 'FURY' }
};
let selDiff = 'normal';
function setDifficulty(d, el) {
    selDiff = d;
    document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('selected'));
    el.classList.add('selected');
}

// ===== GAME STATE =====
let running = false, over = false, score = 0, spdMul = 1, dt = 0, lastT = 0, frame = 0;
let highScore = parseInt(localStorage.getItem('mhHighScore') || '0');
let shakeT = 0, shakeI = 0;

// ===== AUDIO ENGINE =====
let actx = null, musicGain = null, musicOn = true, musicNodes = [];
function initAudio() {
    if (actx) return;
    actx = new (window.AudioContext || window.webkitAudioContext)();
    musicGain = actx.createGain();
    musicGain.gain.value = 0.12;
    musicGain.connect(actx.destination);
}
function playTone(f, dur, type='square', vol=0.12) {
    if (!actx) return;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(vol, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
    o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + dur);
}
function sfxJump() { playTone(520, 0.1, 'sine', 0.08); setTimeout(() => playTone(780, 0.08, 'sine', 0.06), 40); }
function sfxSlide() { playTone(180, 0.15, 'triangle', 0.05); }
function sfxScore() { playTone(880, 0.06, 'sine', 0.06); setTimeout(() => playTone(1100, 0.06, 'sine', 0.05), 30); }
function sfxDeath() { playTone(220, 0.3, 'sawtooth', 0.1); setTimeout(() => playTone(110, 0.4, 'sawtooth', 0.08), 120); }

// === BACKGROUND MUSIC (Procedural) ===
let musicInterval = null;
const SCALE = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3]; // C major pentatonic-ish
function startMusic() {
    if (!actx || !musicOn) return;
    stopMusic();
    // Bass drone
    const bass = actx.createOscillator();
    const bassG = actx.createGain();
    bass.type = 'sine'; bass.frequency.value = 65.4;
    bassG.gain.value = 0.06;
    bass.connect(bassG); bassG.connect(musicGain); bass.start();
    musicNodes.push(bass);
    // Pad
    const pad = actx.createOscillator();
    const padG = actx.createGain();
    pad.type = 'triangle'; pad.frequency.value = 196;
    padG.gain.value = 0.03;
    pad.connect(padG); padG.connect(musicGain); pad.start();
    musicNodes.push(pad);
    // Melody arpeggio
    let noteIdx = 0;
    musicInterval = setInterval(() => {
        if (!actx || !musicOn) return;
        const note = SCALE[noteIdx % SCALE.length];
        const o = actx.createOscillator();
        const g = actx.createGain();
        o.type = 'sine';
        o.frequency.value = note;
        g.gain.setValueAtTime(0.04, actx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.4);
        o.connect(g); g.connect(musicGain); o.start(); o.stop(actx.currentTime + 0.5);
        noteIdx++;
    }, 300);
}
function stopMusic() {
    musicNodes.forEach(n => { try { n.stop(); } catch(e){} });
    musicNodes = [];
    if (musicInterval) { clearInterval(musicInterval); musicInterval = null; }
}
function toggleMusic() {
    musicOn = !musicOn;
    document.getElementById('music-toggle').textContent = musicOn ? '♪ Music ON' : '♪ Music OFF';
    if (musicOn && running) startMusic();
    else stopMusic();
}

// ===== BACKGROUND =====
function drawSky() {
    const timeShift = Math.min(score / 1000, 1);
    const g = X.createLinearGradient(0, 0, 0, GY);
    // Sunset gradient that shifts with score
    const r1 = Math.floor(27 + timeShift * 30);
    const g1 = Math.floor(20 + timeShift * 10);
    const b1 = Math.floor(100 - timeShift * 30);
    g.addColorStop(0, `rgb(${r1},${g1},${b1})`);
    g.addColorStop(0.3, `rgba(${155 + timeShift*40},${60 + timeShift*20},${100 - timeShift*20}, 1)`);
    g.addColorStop(0.6, `rgba(${255},${150 - timeShift*40},${80 + timeShift*20}, 1)`);
    g.addColorStop(0.85, `rgba(255,${200 - timeShift*60},${100 + timeShift*30}, 1)`);
    g.addColorStop(1, `rgba(${240},${180 - timeShift*40},${120}, 1)`);
    X.fillStyle = g;
    X.fillRect(0, 0, W, GY);
}

let starPositions = [];
for (let i = 0; i < 40; i++) {
    starPositions.push({ x: Math.random()*W, y: Math.random()*(GY*0.5), s: Math.random()*1.5+0.5, p: Math.random()*Math.PI*2 });
}
function drawStars() {
    starPositions.forEach(st => {
        const a = 0.3 + 0.3 * Math.sin(st.p + frame * 0.03);
        X.globalAlpha = a;
        X.fillStyle = '#fff';
        X.beginPath(); X.arc(st.x, st.y, st.s, 0, Math.PI*2); X.fill();
    });
    X.globalAlpha = 1;
}

// Mountains
let mtOff1 = 0, mtOff2 = 0;
function drawMountains() {
    // Far mountains (dark silhouette)
    X.fillStyle = 'rgba(20,15,50,0.6)';
    X.beginPath(); X.moveTo(0, GY);
    const step1 = 60;
    for (let x = 0; x <= W + step1; x += step1) {
        const rx = x + (mtOff1 % step1);
        const h = 80 + Math.sin(rx * 0.008) * 50 + Math.cos(rx * 0.015) * 30;
        X.lineTo(rx - (mtOff1 % step1) + x - x, GY - h);
    }
    X.lineTo(W, GY); X.closePath(); X.fill();

    // Near mountains
    X.fillStyle = 'rgba(30,22,60,0.7)';
    X.beginPath(); X.moveTo(0, GY);
    for (let x = 0; x <= W; x += 40) {
        const rx = x + mtOff2;
        const h = 50 + Math.sin(rx * 0.012) * 35 + Math.cos(rx * 0.02) * 20;
        X.lineTo(x, GY - h);
    }
    X.lineTo(W, GY); X.closePath(); X.fill();
}

// Ground
let gOff = 0;
function drawGround() {
    const g = X.createLinearGradient(0, GY, 0, H);
    g.addColorStop(0, '#2d1f4e');
    g.addColorStop(0.3, '#1a1235');
    g.addColorStop(1, '#0f0e2a');
    X.fillStyle = g;
    X.fillRect(0, GY, W, H - GY);
    // Top edge glow
    X.strokeStyle = 'rgba(255,182,39,0.4)';
    X.shadowColor = 'rgba(255,182,39,0.3)'; X.shadowBlur = 8;
    X.lineWidth = 2;
    X.beginPath(); X.moveTo(0, GY); X.lineTo(W, GY); X.stroke();
    X.shadowBlur = 0;
    // Ground details
    const go = gOff % 30;
    X.strokeStyle = 'rgba(155,114,207,0.06)'; X.lineWidth = 1;
    for (let x = go; x < W; x += 30) {
        X.beginPath(); X.moveTo(x, GY); X.lineTo(x, H); X.stroke();
    }
}

// Floating particles (fireflies)
class Firefly {
    constructor() { this.reset(); }
    reset() {
        this.x = Math.random() * W; this.y = Math.random() * (GY - 40) + 20;
        this.s = Math.random() * 2.5 + 1; this.spd = Math.random() * 30 + 15;
        this.a = Math.random() * 0.4 + 0.1; this.p = Math.random() * Math.PI * 2;
        this.col = ['#FFB627','#FF6B6B','#4ECDC4','#9B72CF','#55B97D'][Math.floor(Math.random()*5)];
    }
    update(dt, sp) {
        this.x -= this.spd * sp * dt;
        this.y += Math.sin(this.p) * 0.3;
        this.p += dt * 2;
        if (this.x < -10) { this.reset(); this.x = W + Math.random() * 100; }
    }
    draw() {
        const a = this.a * (0.5 + 0.5 * Math.sin(this.p));
        X.globalAlpha = a;
        X.fillStyle = this.col;
        X.shadowColor = this.col; X.shadowBlur = 10;
        X.beginPath(); X.arc(this.x, this.y, this.s, 0, Math.PI*2); X.fill();
        X.shadowBlur = 0; X.globalAlpha = 1;
    }
}
const flies = []; for (let i=0;i<35;i++) flies.push(new Firefly());

// ===== PLAYER =====
const P = {
    x: 200, y: GY, w: 38, h: 64, vy: 0,
    jumping: false, sliding: false, slideT: 0, slideDur: 0.55,
    rf: 0, rt: 0, alive: true, trail: [],

    get hb() {
        if (this.sliding) return { x:this.x-18, y:this.y-22, w:40, h:22 };
        return { x:this.x-15, y:this.y-this.h, w:30, h:this.h-4 };
    },
    jump() { if (!this.jumping && !this.sliding) { this.vy = -640; this.jumping = true; sfxJump(); } },
    slide() { if (!this.jumping && !this.sliding) { this.sliding = true; this.slideT = this.slideDur; sfxSlide(); } },
    endSlide() { this.sliding = false; this.slideT = 0; },
    update(dt) {
        if (this.jumping) { this.vy += 1500*dt; this.y += this.vy*dt; if(this.y>=GY){this.y=GY;this.vy=0;this.jumping=false;} }
        if (this.sliding) { this.slideT -= dt; if(this.slideT<=0) this.sliding = false; }
        this.rt += dt; if(this.rt > 0.09){this.rt=0; this.rf=(this.rf+1)%4;}
        // Trail
        this.trail.push({ x:this.x, y:this.y - this.h/2, life:1 });
        if (this.trail.length > 12) this.trail.shift();
    },
    draw() {
        const ch = CHARS[selChar];
        // Trail
        this.trail.forEach((t, i) => {
            t.life -= 0.08;
            if (t.life > 0) {
                X.globalAlpha = t.life * 0.2;
                X.fillStyle = ch.trail;
                X.beginPath(); X.arc(t.x - 10, t.y, 4 + i*0.3, 0, Math.PI*2); X.fill();
            }
        });
        X.globalAlpha = 1;

        X.save(); X.translate(this.x, this.y);
        if (this.sliding) {
            // Sliding body
            X.fillStyle = ch.pri;
            X.beginPath(); X.roundRect(-20, -18, 44, 14, 4); X.fill();
            X.fillStyle = ch.sec;
            X.beginPath(); X.arc(22, -14, 6, 0, Math.PI*2); X.fill();
            // Eye
            X.fillStyle = '#fff';
            X.beginPath(); X.arc(24, -15, 2, 0, Math.PI*2); X.fill();
            X.fillStyle = '#1a1a2e';
            X.beginPath(); X.arc(24.5, -15, 1, 0, Math.PI*2); X.fill();
        } else {
            const leg = this.jumping ? 0 : Math.sin(this.rf * Math.PI/2) * 8;
            // Legs
            X.fillStyle = ch.acc;
            X.fillRect(-10, -20, 8, 18 + leg);
            X.fillRect(4, -20, 8, 18 - leg);
            // Body
            X.fillStyle = ch.pri;
            X.beginPath(); X.roundRect(-14, -this.h, 28, 44, 5); X.fill();
            // Belt/detail
            X.fillStyle = ch.acc;
            X.fillRect(-14, -this.h+36, 28, 3);
            // Head
            X.fillStyle = ch.sec;
            X.beginPath(); X.arc(0, -this.h - 6, 10, 0, Math.PI*2); X.fill();
            // Eye
            X.fillStyle = '#fff';
            X.beginPath(); X.arc(3, -this.h - 7, 3, 0, Math.PI*2); X.fill();
            X.fillStyle = '#1a1a2e';
            X.beginPath(); X.arc(4, -this.h - 7, 1.5, 0, Math.PI*2); X.fill();
            // Arm
            const armA = this.jumping ? -25 : Math.sin(this.rf*Math.PI/2)*18;
            X.save(); X.translate(14, -this.h+10); X.rotate(armA*Math.PI/180);
            X.fillStyle = ch.pri;
            X.fillRect(-3, 0, 6, 18);
            X.restore();
            // Jump boost
            if (this.jumping && this.vy < 0) {
                X.fillStyle = ch.trail;
                X.beginPath(); X.moveTo(-8,0); X.lineTo(8,0); X.lineTo(0,16); X.fill();
            }
        }
        X.restore();
    }
};

// ===== MONSTER =====
const M = {
    x: -50, tx: 55, y: GY, f: 0, ft: 0, br: 0,
    update(dt) {
        this.x += (this.tx - this.x) * 2 * dt;
        this.ft += dt; if(this.ft>0.14){this.ft=0; this.f=(this.f+1)%4;}
        this.br += dt * 3.5;
    },
    draw() {
        X.save(); X.translate(this.x, this.y);
        const b = Math.sin(this.br) * 3;
        const jaw = 3 + Math.sin(this.br*2) * 3;
        // Shadow
        X.fillStyle = 'rgba(100,20,40,0.15)';
        X.beginPath(); X.ellipse(0,0,35,8,0,0,Math.PI*2); X.fill();
        // Body
        X.fillStyle = '#1a0825';
        X.shadowColor = '#E8486A'; X.shadowBlur = 15;
        X.beginPath(); X.ellipse(0,-38+b,24,32,0,0,Math.PI*2); X.fill();
        X.shadowBlur = 0;
        // Eyes
        const eg = 0.6 + 0.4*Math.sin(this.br*3);
        X.fillStyle = `rgba(232,72,106,${eg})`;
        X.shadowColor = '#E8486A'; X.shadowBlur = 12;
        X.beginPath(); X.ellipse(-7,-46+b,4.5,2.8,0,0,Math.PI*2); X.fill();
        X.beginPath(); X.ellipse(7,-46+b,4.5,2.8,0,0,Math.PI*2); X.fill();
        X.shadowBlur = 0;
        // Pupils
        X.fillStyle = '#fff';
        X.beginPath(); X.arc(-6,-46+b,1.3,0,Math.PI*2); X.fill();
        X.beginPath(); X.arc(8,-46+b,1.3,0,Math.PI*2); X.fill();
        // Mouth
        X.fillStyle = '#0f0514';
        X.fillRect(-10,-34+b,20,4+jaw);
        X.fillStyle = '#E8486A';
        for(let t=-8;t<10;t+=5){ X.fillRect(t,-34+b,3,2.5); X.fillRect(t+1,-31+jaw+b,3,2.5); }
        // Horns
        X.strokeStyle = '#9B72CF'; X.lineWidth = 2.5;
        X.shadowColor = '#9B72CF'; X.shadowBlur = 6;
        const tw = Math.sin(this.br*2)*8;
        X.beginPath(); X.moveTo(-18,-52+b); X.quadraticCurveTo(-28,-68+tw,-12,-72+b); X.stroke();
        X.beginPath(); X.moveTo(18,-52+b); X.quadraticCurveTo(28,-68-tw,12,-72+b); X.stroke();
        // Claws
        X.beginPath(); X.moveTo(-20,-18+b); X.quadraticCurveTo(-32,-8+tw*0.4,-26,0); X.stroke();
        X.beginPath(); X.moveTo(20,-18+b); X.quadraticCurveTo(32,-8-tw*0.4,26,0); X.stroke();
        X.shadowBlur = 0;
        // Legs
        const la = Math.sin(this.f*Math.PI/2)*5;
        X.fillStyle = '#1a0825';
        X.fillRect(-14,-8,9,8+la); X.fillRect(5,-8,9,8-la);
        X.restore();
    }
};

// ===== OBSTACLES =====
let obsts = [], obstT = 0, obstInt = 1.8;
const OT = { JUMP:'j', SLIDE:'s', TALL:'t' };

function mkObst() {
    const r = Math.random(), dm = DIFFS[selDiff].obstMul;
    let t, w, h, y;
    if (r < 0.35) { t=OT.JUMP; w=28+Math.random()*16; h=34+Math.random()*16; y=GY-h; }
    else if (r < 0.65) { t=OT.SLIDE; w=65+Math.random()*30; h=20; y=GY-56; }
    else { t=OT.TALL; w=20+Math.random()*10; h=52+Math.random()*22; y=GY-h; }
    obsts.push({ x:W+40, y, w, h, t, passed:false });
}

function drawObst(o) {
    X.save(); X.translate(o.x, o.y);
    if (o.t === OT.SLIDE) {
        // Thorny vine overhead
        X.fillStyle = 'rgba(85,185,125,0.15)';
        X.fillRect(0, o.h, 3, GY-o.y-o.h);
        X.fillRect(o.w-3, o.h, 3, GY-o.y-o.h);
        X.fillStyle = '#2d4a3a';
        X.beginPath(); X.roundRect(0,0,o.w,o.h,4); X.fill();
        X.strokeStyle = '#55B97D'; X.shadowColor = '#55B97D'; X.shadowBlur = 8;
        X.lineWidth = 2; X.beginPath(); X.roundRect(0,0,o.w,o.h,4); X.stroke();
        X.shadowBlur = 0;
        // Thorns
        X.fillStyle = '#55B97D';
        for(let tx=4;tx<o.w-4;tx+=10){
            X.beginPath(); X.moveTo(tx,o.h); X.lineTo(tx+4,o.h+7); X.lineTo(tx+8,o.h); X.fill();
        }
    } else if (o.t === OT.TALL) {
        // Crystal spike
        X.fillStyle = '#2a1f4e';
        X.beginPath(); X.moveTo(o.w/2,-4); X.lineTo(o.w+3,o.h); X.lineTo(-3,o.h); X.closePath(); X.fill();
        X.strokeStyle = '#9B72CF'; X.shadowColor = '#9B72CF'; X.shadowBlur = 10; X.lineWidth = 2;
        X.beginPath(); X.moveTo(o.w/2,-4); X.lineTo(o.w+3,o.h); X.stroke();
        X.beginPath(); X.moveTo(o.w/2,-4); X.lineTo(-3,o.h); X.stroke();
        X.shadowBlur = 0;
        // Inner facets
        X.strokeStyle = 'rgba(155,114,207,0.15)'; X.lineWidth = 1;
        for(let i=8;i<o.h;i+=8){ const r=i/o.h, lw=o.w*r; X.beginPath(); X.moveTo(o.w/2-lw/2,i); X.lineTo(o.w/2+lw/2,i); X.stroke(); }
    } else {
        // Rock barrier
        X.fillStyle = '#2a1f3a';
        X.beginPath(); X.roundRect(0,0,o.w,o.h,3); X.fill();
        X.strokeStyle = '#FF6B6B'; X.shadowColor = '#FF6B6B'; X.shadowBlur = 8; X.lineWidth = 2;
        X.beginPath(); X.roundRect(0,0,o.w,o.h,3); X.stroke();
        X.shadowBlur = 0;
        // Glow cracks
        X.strokeStyle = 'rgba(255,107,107,0.2)'; X.lineWidth = 1;
        for(let i=6;i<o.h-4;i+=7){ X.beginPath(); X.moveTo(3,i); X.lineTo(o.w-3,i+2); X.stroke(); }
        // Top spikes
        X.fillStyle = '#FF6B6B'; X.shadowColor = '#FF6B6B'; X.shadowBlur = 4;
        for(let sx=2;sx<o.w-2;sx+=7){ X.beginPath(); X.moveTo(sx,0); X.lineTo(sx+3,-6); X.lineTo(sx+6,0); X.fill(); }
        X.shadowBlur = 0;
    }
    X.restore();
}

// ===== COLLISION =====
function collides(a, b) { return a.x<b.x+b.w && a.x+a.w>b.x && a.y<b.y+b.h && a.y+a.h>b.y; }

// ===== DEATH PARTICLES =====
let dParts = [];
function deathBurst(x, y) {
    const ch = CHARS[selChar];
    for(let i=0;i<30;i++) dParts.push({
        x, y, vx:(Math.random()-0.5)*400, vy:(Math.random()-0.5)*400-80,
        s:2+Math.random()*4, life:1,
        col:[ch.pri, ch.sec, '#FFB627','#fff'][Math.floor(Math.random()*4)]
    });
}

// ===== HUD =====
function updateHUD() {
    document.getElementById('hud-score').textContent = String(Math.floor(score)).padStart(4,'0');
    document.getElementById('hud-best').textContent = String(highScore).padStart(4,'0');
    document.getElementById('hud-speed').textContent = spdMul.toFixed(1)+'x';
    document.getElementById('hud-diff').textContent = DIFFS[selDiff].label;
}

// ===== GAME LOOP =====
function loop(ts) {
    if (!running) return;
    dt = Math.min((ts - lastT)/1000, 0.05); lastT = ts; frame++;

    X.clearRect(0,0,W,H);
    let sx=0, sy=0;
    if(shakeT>0){ shakeT-=dt; sx=(Math.random()-0.5)*shakeI; sy=(Math.random()-0.5)*shakeI; shakeI*=0.9; }
    X.save(); X.translate(sx, sy);

    const diff = DIFFS[selDiff];
    spdMul = diff.speed + score/600;
    if(spdMul > diff.maxSpeed) spdMul = diff.maxSpeed;

    // Background
    mtOff1 += 20*spdMul*dt; mtOff2 += 40*spdMul*dt; gOff += 100*spdMul*dt;
    drawSky(); drawStars(); drawMountains(); drawGround();
    flies.forEach(f => { f.update(dt, spdMul); f.draw(); });

    if (P.alive) {
        P.update(dt);
        obstT += dt;
        const minI = Math.max(0.7, obstInt - spdMul*0.2) / diff.obstMul;
        if(obstT > minI){ obstT=0; mkObst(); }

        const bSpd = 300;
        for(let i=obsts.length-1; i>=0; i--) {
            obsts[i].x -= bSpd * spdMul * dt;
            if(!obsts[i].passed && obsts[i].x+obsts[i].w < P.x){ obsts[i].passed=true; score+=10; sfxScore(); }
            if(obsts[i].x+obsts[i].w < -50){ obsts.splice(i,1); continue; }
            if(collides(P.hb, {x:obsts[i].x, y:obsts[i].y, w:obsts[i].w, h:obsts[i].h})){
                P.alive=false; deathBurst(P.x, P.y-P.h/2); shakeT=0.5; shakeI=14; sfxDeath();
                setTimeout(showGameOver, 700);
            }
        }
        score += dt * 5 * spdMul;
        obsts.forEach(drawObst);
        M.update(dt); M.draw(); P.draw();
    } else {
        obsts.forEach(drawObst); M.draw();
        for(let i=dParts.length-1;i>=0;i--){
            const p=dParts[i]; p.x+=p.vx*dt; p.y+=p.vy*dt; p.vy+=500*dt; p.life-=dt*1.5;
            if(p.life<=0){dParts.splice(i,1);continue;}
            X.globalAlpha=p.life; X.fillStyle=p.col;
            X.shadowColor=p.col; X.shadowBlur=6;
            X.beginPath(); X.arc(p.x,p.y,p.s,0,Math.PI*2); X.fill();
            X.shadowBlur=0; X.globalAlpha=1;
        }
    }

    // Vignette
    const v = X.createRadialGradient(W/2,H/2,H*0.35,W/2,H/2,W*0.75);
    v.addColorStop(0,'transparent'); v.addColorStop(1,'rgba(15,14,42,0.4)');
    X.fillStyle = v; X.fillRect(0,0,W,H);
    X.restore();
    updateHUD();
    requestAnimationFrame(loop);
}

// ===== CONTROLS =====
function showGameOver() {
    over = true;
    const fs = Math.floor(score);
    document.getElementById('go-score').textContent = String(fs).padStart(4,'0');
    const isNew = fs > highScore;
    if(isNew){ highScore=fs; localStorage.setItem('mhHighScore', String(highScore)); }
    document.getElementById('go-best').textContent = 'BEST: '+String(highScore).padStart(4,'0');
    document.getElementById('go-record').classList.toggle('hidden', !isNew);
    document.getElementById('gameover-screen').classList.remove('hidden');
    stopMusic();
}

function startGame() {
    initAudio();
    document.getElementById('start-screen').classList.add('hidden');
    resetGame(); running=true; lastT=performance.now();
    if(musicOn) startMusic();
    requestAnimationFrame(loop);
}
function restartGame() {
    document.getElementById('gameover-screen').classList.add('hidden');
    resetGame(); lastT=performance.now();
    if(musicOn) startMusic();
    requestAnimationFrame(loop);
}
function resetGame() {
    score=0; spdMul=DIFFS[selDiff].speed; frame=0; over=false; obstT=0;
    obsts.length=0; dParts.length=0; shakeT=0; shakeI=0;
    P.y=GY; P.vy=0; P.jumping=false; P.sliding=false; P.slideT=0; P.alive=true; P.rf=0; P.trail=[];
    M.x=-50; M.tx=55; running=true;
}

// ===== INPUT =====
const keys={};
document.addEventListener('keydown', e => {
    if(keys[e.code]) return; keys[e.code]=true;
    if(over){ if(e.code==='Space'||e.code==='Enter') restartGame(); return; }
    if(!running) return;
    if(e.code==='Space'||e.code==='ArrowUp'||e.code==='KeyW'){e.preventDefault(); P.jump();}
    if(e.code==='ArrowDown'||e.code==='KeyS'){e.preventDefault(); P.slide();}
});
document.addEventListener('keyup', e => { keys[e.code]=false; if(e.code==='ArrowDown'||e.code==='KeyS') if(P.sliding) P.endSlide(); });
function mJump(e){e.preventDefault(); if(!over) P.jump();}
function mSlide(e){e.preventDefault(); if(!over) P.slide();}
function mSlideEnd(e){e.preventDefault(); if(P.sliding) P.endSlide();}
document.addEventListener('touchmove', e=>e.preventDefault(), {passive:false});

// ===== AMBIENT START SCREEN =====
updateHUD();
(function ambientLoop() {
    if(running) return;
    X.clearRect(0,0,W,H);
    mtOff1 += 0.3; mtOff2 += 0.6;
    drawSky(); drawStars(); drawMountains(); drawGround();
    flies.forEach(f=>{f.update(0.016,0.3);f.draw();});
    const v=X.createRadialGradient(W/2,H/2,H*0.35,W/2,H/2,W*0.75);
    v.addColorStop(0,'transparent'); v.addColorStop(1,'rgba(15,14,42,0.5)');
    X.fillStyle=v; X.fillRect(0,0,W,H);
    requestAnimationFrame(ambientLoop);
})();