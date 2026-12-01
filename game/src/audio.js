// Sound, synthesised with WebAudio — no audio files anywhere in the game.
// The context is created on the first user gesture; M toggles mute.

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let crackleTimer = null;

  /** Build the context lazily, on the first gesture that asks for sound. */
  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  function setMuted(value) {
    muted = value;
    if (master) master.gain.value = muted ? 0 : 0.5;
    return muted;
  }

  function isMuted() {
    return muted;
  }

  /** A short oscillator blip with an exponential decay. */
  function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  /** A burst of filtered noise: thocks, clinks, crackles. */
  function noise(dur, vol = 0.2, filterFreq = 1200, type = 'bandpass', delay = 0) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0);
  }

  const sfx = {
    chop() {
      noise(0.09, 0.35, 700, 'lowpass');
      tone(140, 0.09, 'triangle', 0.25, 70);
    },
    rock() {
      noise(0.06, 0.25, 2600, 'highpass');
      tone(1180, 0.05, 'square', 0.06, 900);
    },
    pluck() {
      tone(660, 0.08, 'sine', 0.18, 990);
      tone(990, 0.1, 'sine', 0.1, 1320, 0.04);
    },
    pickup() {
      tone(520, 0.07, 'sine', 0.16, 780);
    },
    craft() {
      noise(0.07, 0.3, 900, 'bandpass');
      tone(220, 0.08, 'triangle', 0.2, 160);
      noise(0.07, 0.25, 900, 'bandpass', 0.12);
    },
    eat() {
      tone(300, 0.06, 'triangle', 0.18, 180);
      tone(260, 0.06, 'triangle', 0.15, 150, 0.09);
    },
    hurt() {
      tone(160, 0.22, 'sawtooth', 0.25, 55);
      noise(0.12, 0.2, 400, 'lowpass');
    },
    roll() {
      noise(0.16, 0.12, 1800, 'bandpass');
    },
    swing() {
      noise(0.08, 0.1, 2400, 'bandpass');
    },
    growl() {
      tone(72, 0.7, 'sawtooth', 0.16, 48);
      tone(108, 0.7, 'sawtooth', 0.08, 70);
    },
    yelp() {
      tone(420, 0.16, 'sawtooth', 0.16, 900);
    },
    dawn() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, 'sine', 0.12, null, i * 0.12));
    },
    win() {
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.6, 'triangle', 0.14, null, i * 0.13));
    },
    fire() {
      noise(0.05, 0.06, 3200, 'highpass');
    },
  };

  /** A quiet, irregular campfire crackle while a fire is lit. Call once per frame. */
  function crackle(dt, nearFire) {
    if (!ctx || !nearFire) return;
    crackleTimer = (crackleTimer ?? 0) - dt;
    if (crackleTimer <= 0) {
      crackleTimer = 0.12 + Math.random() * 0.35;
      sfx.fire();
    }
  }

  return { ensure, setMuted, isMuted, crackle, ...sfx };
}
