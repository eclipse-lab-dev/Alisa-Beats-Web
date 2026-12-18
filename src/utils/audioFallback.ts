const cachedWavUrls = new Map<number, string>();

/**
 * Generates a gentle 24-second harmonic ambient chord progression as an in-memory WAV Blob URL
 * so offline/curated tracks always play smooth real audio in HTML5 <audio> without errors.
 */
export function getAmbientFallbackAudioUrl(seed = 1): string {
  const existing = cachedWavUrls.get(seed);
  if (existing) return existing;

  const sampleRate = 22050;
  const durationSeconds = 24;
  const numSamples = sampleRate * durationSeconds;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const progressions = [
    [
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 392.0], // G6
      [164.81, 196.0, 246.94, 329.63], // Em7
    ],
    [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 349.23], // Fmaj7
      [196.0, 246.94, 293.66, 349.23], // G7sus4
    ],
    [
      [293.66, 349.23, 440.0, 523.25], // Dm9
      [196.0, 246.94, 293.66, 392.0], // G6
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 440.0], // Am
    ],
  ];

  const chords = progressions[Math.abs(seed) % progressions.length];
  const chordLen = durationSeconds / chords.length;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.min(chords.length - 1, Math.floor(t / chordLen));
    const localT = t - chordIdx * chordLen;
    const chord = chords[chordIdx];

    // Smooth crossfade envelope per chord
    const fadeIn = Math.min(1, localT / 0.9);
    const fadeOut = Math.min(1, (chordLen - localT) / 0.9);
    const masterFade = Math.min(1, t / 0.5) * Math.min(1, (durationSeconds - t) / 0.8);
    const env = fadeIn * fadeOut * masterFade;

    let sample = 0;
    for (let v = 0; v < chord.length; v++) {
      const freq = chord[v];
      const shimmer = 1 + 0.0022 * Math.sin(2 * Math.PI * (0.4 + v * 0.15) * t);
      sample += Math.sin(2 * Math.PI * freq * shimmer * t) * (v === 0 ? 0.35 : 0.2);
    }
    // Gentle soft bell pulse every 1.5s
    const pulsePhase = t % 1.5;
    const bellEnv = Math.exp(-pulsePhase * 3.2) * 0.14;
    sample += Math.sin(2 * Math.PI * chord[2] * 2 * t) * bellEnv;

    const pcm = Math.max(-1, Math.min(1, sample * env * 0.42));
    view.setInt16(44 + i * 2, Math.round(pcm * 32767), true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  cachedWavUrls.set(seed, url);
  return url;
}
