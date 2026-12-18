// Música y efectos generados con WebAudio (sin archivos externos).
class AudioEngine {
  constructor() {
    this.ctx = null;
    this.musicOn = true;
    this.sfxOn = true;
    this.track = null;
    this.timer = null;
    this.master = null;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.22;
    this.master.connect(this.ctx.destination);
  }
  tone(freq, dur = 0.12, type = "square", vol = 0.2, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.03);
  }
  sfx(name) {
    if (!this.ctx || !this.sfxOn) return;
    switch (name) {
      case "click": this.tone(760, 0.05, "square", 0.12); break;
      case "select": this.tone(520, 0.07, "square", 0.13); this.tone(780, 0.09, "square", 0.11, 0.06); break;
      case "cancel": this.tone(320, 0.08, "triangle", 0.12); break;
      case "hit": this.tone(150, 0.11, "sawtooth", 0.22, 0, 60); break;
      case "super": this.tone(130, 0.16, "sawtooth", 0.25, 0, 50); this.tone(300, 0.1, "square", 0.14, 0.05); break;
      case "weak": this.tone(220, 0.07, "triangle", 0.12); break;
      case "faint": this.tone(420, 0.5, "square", 0.18, 0, 90); break;
      case "heal": [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.14, "triangle", 0.13, i * 0.07)); break;
      case "levelup": [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.16, "square", 0.12, i * 0.08)); break;
      case "catch": [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.13, "square", 0.15, i * 0.1)); break;
      case "ball": this.tone(880, 0.08, "square", 0.14); this.tone(660, 0.1, "square", 0.1, 0.07); break;
      case "mega": [262, 330, 392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, "sawtooth", 0.09, i * 0.06)); break;
      case "encounter": this.tone(180, 0.2, "square", 0.2, 0, 520); break;
      case "save": [523, 784, 1046].forEach((f, i) => this.tone(f, 0.12, "triangle", 0.12, i * 0.09)); break;
      case "badge": [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => this.tone(f, 0.2, "square", 0.11, i * 0.1)); break;
      case "shiny": [1046, 1318, 1568, 2093].forEach((f, i) => this.tone(f, 0.15, "triangle", 0.09, i * 0.08)); break;
      case "legend": [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.3, "triangle", 0.12, i * 0.12)); break;
      default: this.tone(600, 0.06, "square", 0.1);
    }
  }
  // Melodías cortas y bucles por ambiente.
  startMusic(trackName = "town") {
    if (!this.ctx) return;
    if (this.track === trackName && this.timer) return;
    this.stopMusic();
    this.track = trackName;
    const TRACKS = {
      town: { bpm: 108, wave: "square", vol: 0.055, notes: "E4 G4 B4 A4 G4 E4 D4 E4 G4 A4 B4 D5 B4 A4 G4 E4" },
      route: { bpm: 132, wave: "square", vol: 0.05, notes: "C4 E4 G4 E4 A4 G4 E4 D4 C4 E4 G4 C5 B4 G4 E4 D4" },
      forest: { bpm: 96, wave: "triangle", vol: 0.06, notes: "D4 F4 A4 C5 A4 F4 E4 D4 F4 A4 D5 C5 A4 G4 F4 D4" },
      cave: { bpm: 78, wave: "sine", vol: 0.08, notes: "C3 Eb3 G3 Eb3 Bb3 G3 F3 Eb3 C3 F3 Ab3 G3 Eb3 C3 Bb2 C3" },
      battle: { bpm: 156, wave: "square", vol: 0.05, notes: "E4 E4 G4 A4 B4 A4 G4 E4 D4 E4 G4 A4 E5 D5 B4 G4" },
      gym: { bpm: 144, wave: "square", vol: 0.052, notes: "A3 C4 E4 A4 G4 E4 C4 E4 F4 A4 C5 A4 G4 F4 E4 C4" },
      league: { bpm: 120, wave: "sawtooth", vol: 0.045, notes: "D4 F4 A4 D5 C5 A4 F4 A4 Bb4 D5 F5 D5 C5 A4 G4 F4" },
      legendary: { bpm: 90, wave: "triangle", vol: 0.07, notes: "A3 C4 E4 A4 E4 C4 B3 G3 A3 E4 C5 B4 A4 E4 D4 C4" },
      victory: { bpm: 132, wave: "square", vol: 0.06, notes: "C5 B4 C5 E5 G5 E5 C5 G4 A4 C5 F5 A5 G5 E5 C5 G4" }
    };
    const tr = TRACKS[trackName] || TRACKS.town;
    const notes = tr.notes.split(" ");
    const NOTE = { C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11 };
    const freq = n => {
      const m = /^([A-G][b#]?)(\d)$/.exec(n); if (!m) return 440;
      const semis = NOTE[m[1]] + (parseInt(m[2], 10) + 1) * 12;
      return 440 * Math.pow(2, (semis - 69) / 12);
    };
    let i = 0;
    const beat = 60 / tr.bpm;
    const bassNotes = notes.map(n => { const m = /^([A-G][b#]?)(\d)$/.exec(n); return m ? m[1] + (parseInt(m[2], 10) - 2) : "C2"; });
    this.timer = setInterval(() => {
      if (!this.musicOn || !this.ctx) return;
      const n = notes[i % notes.length];
      this.tone(freq(n), beat * 0.78, tr.wave, tr.vol);
      if (i % 2 === 0) this.tone(freq(bassNotes[i % bassNotes.length]), beat * 1.4, "triangle", tr.vol * 0.7);
      if (i % 4 === 2) this.tone(120, 0.05, "sine", 0.08);
      i++;
    }, beat * 1000);
  }
  stopMusic() { if (this.timer) clearInterval(this.timer); this.timer = null; this.track = null; }
  toggleMusic() { this.musicOn = !this.musicOn; if (!this.musicOn) this.stopMusic(); return this.musicOn; }
}
export const Audio = new AudioEngine();
