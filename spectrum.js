/**
 * spectrum.js
 * Real-time FFT Frequency Spectrum Analyser.
 *
 * Contains two classes:
 *  - FFTAnalyser  : Cooley-Tukey radix-2 FFT + Hann window, returns magnitude spectrum
 *  - SpectrumRenderer : Draws the spectrum as a bar/line chart on a <canvas>
 *
 * No imports required — plain globals.
 */

/* ══════════════════════════════════════════════════════════════
   FFTAnalyser
   ══════════════════════════════════════════════════════════════ */
class FFTAnalyser {
    /**
     * @param {number} fftSize  - Must be a power of 2 (e.g. 2048, 4096)
     * @param {number} sampleRate
     */
    constructor(fftSize, sampleRate) {
        this.fftSize    = this._nextPow2(fftSize);
        this.sampleRate = sampleRate;

        // Precompute Hann window coefficients
        this.window = new Float32Array(this.fftSize);
        for (let i = 0; i < this.fftSize; i++) {
            this.window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (this.fftSize - 1)));
        }

        // Working arrays for FFT (real & imaginary parts)
        this._re = new Float64Array(this.fftSize);
        this._im = new Float64Array(this.fftSize);
    }

    _nextPow2(n) {
        let p = 1;
        while (p < n) p <<= 1;
        return p;
    }

    /**
     * Cooley–Tukey iterative radix-2 FFT (in-place on this._re / this._im).
     */
    _fft() {
        const N  = this.fftSize;
        const re = this._re;
        const im = this._im;

        // Bit-reversal permutation
        let j = 0;
        for (let i = 1; i < N; i++) {
            let bit = N >> 1;
            for (; j & bit; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) {
                let t = re[i]; re[i] = re[j]; re[j] = t;
                    t = im[i]; im[i] = im[j]; im[j] = t;
            }
        }

        // Butterfly stages
        for (let len = 2; len <= N; len <<= 1) {
            const half   = len >> 1;
            const theta  = -2 * Math.PI / len;
            const wRe    = Math.cos(theta);
            const wIm    = Math.sin(theta);

            for (let i = 0; i < N; i += len) {
                let curRe = 1, curIm = 0;
                for (let k = 0; k < half; k++) {
                    const uRe = re[i + k];
                    const uIm = im[i + k];
                    const vRe = re[i + k + half] * curRe - im[i + k + half] * curIm;
                    const vIm = re[i + k + half] * curIm + im[i + k + half] * curRe;

                    re[i + k]        = uRe + vRe;
                    im[i + k]        = uIm + vIm;
                    re[i + k + half] = uRe - vRe;
                    im[i + k + half] = uIm - vIm;

                    const nextRe = curRe * wRe - curIm * wIm;
                    curIm        = curRe * wIm + curIm * wRe;
                    curRe        = nextRe;
                }
            }
        }
    }

    /**
     * Compute the magnitude spectrum.
     * @param {Float32Array} samples  - input signal (will be zero-padded / truncated to fftSize)
     * @returns {{ freqs: Float32Array, magnitudes: Float32Array, maxMag: number }}
     *          freqs       — frequency in Hz for each bin
     *          magnitudes  — linear magnitude (peak-normalised 0–1)
     *          maxMag      — the actual peak magnitude (for dB display if needed)
     */
    analyse(samples) {
        const N   = this.fftSize;
        const re  = this._re;
        const im  = this._im;

        // Fill real part with windowed samples, zero-pad remainder
        for (let i = 0; i < N; i++) {
            const s  = i < samples.length ? samples[i] : 0;
            re[i]    = s * this.window[i];
            im[i]    = 0;
        }

        this._fft();

        // Only the first N/2 bins are meaningful (positive frequencies)
        const bins   = N >> 1;
        const freqs  = new Float32Array(bins);
        const mags   = new Float32Array(bins);
        let   maxMag = 1e-10;  // avoid /0

        for (let k = 0; k < bins; k++) {
            freqs[k] = k * this.sampleRate / N;
            // Magnitude: scale by 2/N for one-sided, divide by window gain (≈0.5 for Hann)
            mags[k]  = 2 * Math.sqrt(re[k] * re[k] + im[k] * im[k]) / N;
            if (mags[k] > maxMag) maxMag = mags[k];
        }

        // Normalise to 0–1
        const normMags = new Float32Array(bins);
        for (let k = 0; k < bins; k++) normMags[k] = mags[k] / maxMag;

        return { freqs, magnitudes: normMags, rawMagnitudes: mags, maxMag };
    }
}


/* ══════════════════════════════════════════════════════════════
   SpectrumRenderer
   ══════════════════════════════════════════════════════════════ */
class SpectrumRenderer {
    /**
     * @param {string} canvasId
     * @param {number} sampleRate
     * @param {number} fftSize
     */
    constructor(canvasId, sampleRate, fftSize) {
        this.canvasEl  = document.getElementById(canvasId);
        this.ctx       = this.canvasEl.getContext('2d');
        this.analyser  = new FFTAnalyser(fftSize || 4096, sampleRate);
        this.sampleRate= sampleRate;

        // Display parameters
        this.maxFreqDisplay = 3000;  // Hz  — will auto-adjust

        this.W = 0;
        this.H = 0;

        window.addEventListener('resize', () => this._syncSize());
    }

    _syncSize() {
        const wrap = this.canvasEl.parentElement;
        if (!wrap) return;
        const r   = wrap.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        this.W    = Math.max(1, Math.floor(r.width  * dpr));
        this.H    = Math.max(1, Math.floor(r.height * dpr));
        this.canvasEl.width  = this.W;
        this.canvasEl.height = this.H;
    }

    /**
     * Draw the frequency spectrum.
     * @param {Float32Array} samples   - modulated output samples
     * @param {number}       msgFreq   - message frequency in Hz
     * @param {number}       carFreq   - carrier frequency in Hz
     * @param {string}       modMode   - 'am' | 'dsbsc' | 'fm' | 'pm'
     * @param {number}       beta      - modulation index
     * @param {number}       bwCarson  - Carson's rule bandwidth
     */
    draw(samples, msgFreq, carFreq, modMode, beta, bwCarson) {
        this._syncSize();

        const { ctx, W, H } = this;
        if (W === 0 || H === 0) return;

        ctx.fillStyle = '#020205';
        ctx.fillRect(0, 0, W, H);

        const { freqs, magnitudes } = this.analyser.analyse(samples);

        // Auto-scale X: for FM/PM show more sidebands
        const sidebands = (modMode === 'fm' || modMode === 'pm') ? Math.ceil(beta) + 2 : 2;
        const topFreq   = Math.max(carFreq + sidebands * msgFreq * 1.5, msgFreq * 6, 200);
        this.maxFreqDisplay = Math.min(topFreq * 1.2, this.sampleRate / 2);

        const padL = 44, padR = 12, padT = 10, padB = 32;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;

        const freqToX = (f) => padL + (f / this.maxFreqDisplay) * plotW;
        const magToY  = (m) => padT + plotH * (1 - Math.max(0, Math.min(1, m)));

        // Grid
        ctx.strokeStyle = 'rgba(255,255,255,0.05)';
        ctx.lineWidth = 1;
        const hDivs = 5;
        for (let i = 0; i <= hDivs; i++) {
            const y = padT + (plotH * i) / hDivs;
            ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + plotW, y); ctx.stroke();
        }
        const freqStep = this._niceStep(this.maxFreqDisplay / 8);
        for (let f = 0; f <= this.maxFreqDisplay; f += freqStep) {
            const x = freqToX(f);
            ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
        }

        // Axis labels
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.font = `${Math.max(9, Math.floor(H * 0.045))}px "Consolas", monospace`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        for (let f = 0; f <= this.maxFreqDisplay; f += freqStep) {
            ctx.fillText(f >= 1000 ? (f/1000).toFixed(1)+'k' : f.toString(), freqToX(f), padT + plotH + 4);
        }
        ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        for (let i = 0; i <= hDivs; i++) {
            ctx.fillText((1 - i / hDivs).toFixed(1), padL - 4, padT + (plotH * i) / hDivs);
        }
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.font = `${Math.max(8, Math.floor(H * 0.04))}px "Consolas", monospace`;
        ctx.fillText('Frequency (Hz)', padL + plotW / 2, H - 1);

        // Bars + line
        const binStep = this.sampleRate / this.analyser.fftSize;
        const maxBin  = Math.min(freqs.length - 1, Math.ceil(this.maxFreqDisplay / binStep));
        const barW    = Math.max(1, (plotW / maxBin) * 0.8);

        const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
        grad.addColorStop(0,   '#FFD600');
        grad.addColorStop(0.4, '#FF8C00');
        grad.addColorStop(0.8, 'rgba(255,80,0,0.6)');
        grad.addColorStop(1,   'rgba(255,40,0,0.1)');
        ctx.fillStyle = grad;
        for (let k = 1; k <= maxBin; k++) {
            if (freqs[k] > this.maxFreqDisplay) break;
            const x = freqToX(freqs[k]);
            const yTop = magToY(magnitudes[k]);
            ctx.fillRect(x - barW / 2, yTop, barW, padT + plotH - yTop);
        }

        ctx.beginPath();
        ctx.strokeStyle = 'rgba(255,214,0,0.7)';
        ctx.lineWidth = 1.5;
        ctx.shadowBlur = 6; ctx.shadowColor = '#FFD600';
        let first = true;
        for (let k = 0; k <= maxBin; k++) {
            if (freqs[k] > this.maxFreqDisplay) break;
            const x = freqToX(freqs[k]);
            const y = magToY(magnitudes[k]);
            first ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
            first = false;
        }
        ctx.stroke(); ctx.shadowBlur = 0;

        // ── Markers ────────────────────────────────────────────
        // Always draw carrier
        if (carFreq > 0 && carFreq <= this.maxFreqDisplay) {
            const label = modMode === 'dsbsc' ? `fc=${carFreq.toFixed(0)}Hz (suppressed)` : `fc=${carFreq.toFixed(0)}Hz`;
            this._drawMarker(ctx, freqToX(carFreq), padT, plotH, '#BB86FC', label);
        }

        if (modMode === 'am' || modMode === 'dsbsc') {
            // AM/DSB-SC: one USB and one LSB
            const usb = carFreq + msgFreq;
            const lsb = carFreq - msgFreq;
            if (usb <= this.maxFreqDisplay) this._drawMarker(ctx, freqToX(usb), padT, plotH, '#33FFAA', `USB=${usb.toFixed(0)}Hz`);
            if (lsb > 0 && lsb <= this.maxFreqDisplay) this._drawMarker(ctx, freqToX(lsb), padT, plotH, '#FF9F43', `LSB=${lsb.toFixed(0)}Hz`);

        } else if (modMode === 'fm' || modMode === 'pm') {
            // FM/PM: Bessel sidebands at fc ± n·fm for n = 1, 2, 3 ...
            // Show up to ceil(β)+2 pairs (significant Bessel terms)
            const maxN = Math.max(1, Math.min(Math.ceil(beta) + 2, 8));
            const colors = ['#33FFAA','#FF9F43','#FFD600','#FF6B6B','#00D4FF','#AA44FF','#FF44AA','#44FFFF'];
            for (let n = 1; n <= maxN; n++) {
                const usb = carFreq + n * msgFreq;
                const lsb = carFreq - n * msgFreq;
                const col = colors[(n - 1) % colors.length];
                if (usb <= this.maxFreqDisplay) this._drawMarker(ctx, freqToX(usb), padT, plotH, col, `+${n}·fm`);
                if (lsb > 0 && lsb <= this.maxFreqDisplay) this._drawMarker(ctx, freqToX(lsb), padT, plotH, col, `-${n}·fm`);
            }
        }

        // Border
        ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
        ctx.strokeRect(padL, padT, plotW, plotH);

        return { bw: bwCarson, fc: carFreq };
    }


    /** Draw a vertical dashed marker with a label */
    _drawMarker(ctx, x, padT, plotH, color, label, labelPos) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = color;
        ctx.lineWidth   = 1.5;
        ctx.globalAlpha = 0.85;
        ctx.shadowBlur  = 6;
        ctx.shadowColor = color;
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.shadowBlur = 0;

        // Label badge
        ctx.globalAlpha = 1;
        const fs    = Math.max(8, Math.floor(this.H * 0.042));
        ctx.font    = `${fs}px "Roboto Mono", monospace`;
        const tw    = ctx.measureText(label).width;
        const bx    = Math.min(Math.max(x - tw / 2, 0), this.W - tw);
        const by    = padT + 4;

        ctx.fillStyle = color + '22';
        ctx.fillRect(bx - 3, by - 1, tw + 6, fs + 4);
        ctx.fillStyle   = color;
        ctx.textAlign   = 'left';
        ctx.textBaseline= 'top';
        ctx.fillText(label, bx, by + 1);
        ctx.restore();
    }

    /** Choose a "nice" step for frequency axis labels */
    _niceStep(rawStep) {
        const nice = [1,2,5,10,20,50,100,200,500,1000,2000,5000,10000];
        for (const s of nice) if (s >= rawStep) return s;
        return nice[nice.length - 1];
    }
}
