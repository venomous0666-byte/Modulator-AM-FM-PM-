/**
 * signalProcessing.js
 * Pure signal math — no imports, plain global class.
 */

class SignalProcessor {
    constructor() {
        this.sampleRate = 96000; // 96 kHz
    }

    /**
     * Parse "A sin ωt" or "A cos ωt".
     * ω is angular frequency in rad/s → f = ω / (2π)
     */
    parseCustomSignal(str) {
        if (!str) return null;
        str = str.trim();
        const re = /^([\d.]+)\s*\*?\s*(sin|cos)\s*\(?\s*([\d.]+)\s*\*?\s*t\s*\)?$/i;
        const m  = str.match(re);
        if (!m) return null;
        const amp      = parseFloat(m[1]);
        const iscos    = m[2].toLowerCase() === 'cos';
        const omega    = parseFloat(m[3]);
        const freq     = omega / (2 * Math.PI);
        const phaseDeg = iscos ? 90 : 0;
        if (!isFinite(amp) || !isFinite(freq) || freq <= 0) return null;
        return { amp, freq, phaseDeg };
    }

    /** Generate a sine wave Float32Array */
    generateSineWave(amplitude, freqHz, phaseDeg, durationSec) {
        const N        = Math.ceil(durationSec * this.sampleRate);
        const samples  = new Float32Array(N);
        const phaseRad = (phaseDeg * Math.PI) / 180;
        const omega    = 2 * Math.PI * freqHz;
        for (let n = 0; n < N; n++) {
            samples[n] = amplitude * Math.sin(omega * n / this.sampleRate + phaseRad);
        }
        return samples;
    }

    /**
     * Amplitude Modulation (AM / DSB-SC)
     * AM    : s(t) = Ac[1 + μ·m̂(t)]·sin(ωc·t)
     * DSB-SC: s(t) = μ·m̂(t)·sin(ωc·t)
     */
    modulate(msgSamples, carSamples, modIndex, mode) {
        const N = msgSamples.length;
        const out = new Float32Array(N);
        let peakMsg = 0;
        for (let i = 0; i < N; i++) {
            const a = Math.abs(msgSamples[i]);
            if (a > peakMsg) peakMsg = a;
        }
        const norm = peakMsg > 0 ? 1 / peakMsg : 1;
        for (let n = 0; n < N; n++) {
            const mhat = msgSamples[n] * norm;
            if (mode === 'dsbsc') {
                out[n] = modIndex * mhat * carSamples[n];
            } else {
                out[n] = (1 + modIndex * mhat) * carSamples[n];
            }
        }
        return out;
    }

    /**
     * Frequency Modulation: s(t) = Ac · sin(2π·fc·t + 2π·Δf · ∫m̂(τ)dτ)
     * Instantaneous frequency = fc + Δf · m̂(t)
     * Modulation index β = Δf / fm
     *
     * @param {Float32Array} msgSamples  - message signal
     * @param {number} carAmp            - carrier amplitude Ac
     * @param {number} carFreq           - carrier frequency fc (Hz)
     * @param {number} freqDev           - frequency deviation Δf (Hz)
     * @param {number} carPhaseDeg       - carrier initial phase (degrees)
     */
    generateFM(msgSamples, carAmp, carFreq, freqDev, carPhaseDeg) {
        const N        = msgSamples.length;
        const out      = new Float32Array(N);
        const fs       = this.sampleRate;
        const TWO_PI   = 2 * Math.PI;
        const phaseRad = (carPhaseDeg * Math.PI) / 180;

        // Normalise message to -1…+1
        let peakMsg = 0;
        for (let i = 0; i < N; i++) {
            const a = Math.abs(msgSamples[i]);
            if (a > peakMsg) peakMsg = a;
        }
        const norm = peakMsg > 0 ? 1 / peakMsg : 1;

        // Accumulate phase integral: 2π·Δf·m̂(t)/fs per sample
        let intPhase = phaseRad;
        for (let n = 0; n < N; n++) {
            const t = n / fs;
            intPhase += TWO_PI * freqDev * msgSamples[n] * norm / fs;
            out[n] = carAmp * Math.sin(TWO_PI * carFreq * t + intPhase);
        }
        return out;
    }

    /**
     * Phase Modulation: s(t) = Ac · sin(2π·fc·t + kp·m(t))
     * Instantaneous phase deviation = kp · m(t)
     * Modulation index β = kp · Am (peak phase deviation in radians)
     *
     * @param {Float32Array} msgSamples  - message signal
     * @param {number} carAmp            - carrier amplitude Ac
     * @param {number} carFreq           - carrier frequency fc (Hz)
     * @param {number} kp                - phase sensitivity (rad/V)
     * @param {number} carPhaseDeg       - carrier initial phase (degrees)
     */
    generatePM(msgSamples, carAmp, carFreq, kp, carPhaseDeg) {
        const N        = msgSamples.length;
        const out      = new Float32Array(N);
        const fs       = this.sampleRate;
        const TWO_PI   = 2 * Math.PI;
        const phaseRad = (carPhaseDeg * Math.PI) / 180;
        for (let n = 0; n < N; n++) {
            const t = n / fs;
            out[n] = carAmp * Math.sin(TWO_PI * carFreq * t + phaseRad + kp * msgSamples[n]);
        }
        return out;
    }

    /**
     * Calculate statistics for a signal array.
     * Assumes 1 Ω load for power (PWR = RMS²).
     */
    calculateStatistics(samples, freqHz, sampleRate) {
        if (!samples || samples.length === 0) {
            return { amp: 0, rms: 0, power: 0, freq: freqHz };
        }
        let peak = 0, sumSq = 0;
        for (let i = 0; i < samples.length; i++) {
            const a = Math.abs(samples[i]);
            if (a > peak) peak = a;
            sumSq += samples[i] * samples[i];
        }
        const rms   = Math.sqrt(sumSq / samples.length);
        const power = rms * rms;
        return { amp: peak, rms, power, freq: freqHz };
    }
}
