/**
 * oscilloscope.js
 * Canvas renderer — no imports, plain global class.
 * Each instance renders one channel with its own colour.
 */

class Oscilloscope {
    /**
     * @param {string} canvasId  - id of <canvas> element
     * @param {string} color     - CSS color for the trace
     * @param {string} glowColor - CSS color for the glow shadow
     */
    constructor(canvasId, color, glowColor) {
        this.canvasEl   = document.getElementById(canvasId);
        this.ctx        = this.canvasEl.getContext('2d');
        this.color      = color      || '#33FFAA';
        this.glowColor  = glowColor  || this.color;

        this.voltsPerDiv   = 1.0;
        this.timePerDivMs  = 5.0;
        this.numDivsX      = 10;
        this.numDivsY      = 10;

        // Physical pixel dimensions (set on first draw / resize)
        this.W = 0;
        this.H = 0;

        // Listen to window resize
        window.addEventListener('resize', () => this._syncSize());
    }

    /** Sync canvas pixel size to its CSS display size */
    _syncSize() {
        const wrap = this.canvasEl.parentElement;
        if (!wrap) return;
        const r = wrap.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        this.W = Math.max(1, Math.floor(r.width  * dpr));
        this.H = Math.max(1, Math.floor(r.height * dpr));
        this.canvasEl.width  = this.W;
        this.canvasEl.height = this.H;
    }

    /** Update scope scale */
    setSettings(voltsPerDiv, timePerDivMs) {
        this.voltsPerDiv  = voltsPerDiv  || 1;
        this.timePerDivMs = timePerDivMs || 5;
    }

    /** Draw grid only (idle state) */
    drawGrid() {
        const { ctx, W, H, numDivsX, numDivsY } = this;
        ctx.fillStyle = '#020205';
        ctx.fillRect(0, 0, W, H);

        const dx = W / numDivsX;
        const dy = H / numDivsY;

        // Minor grid
        ctx.strokeStyle = 'rgba(255,255,255,0.04)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= numDivsX; i++) {
            ctx.beginPath();
            ctx.moveTo(Math.round(i * dx) + 0.5, 0);
            ctx.lineTo(Math.round(i * dx) + 0.5, H);
            ctx.stroke();
        }
        for (let j = 0; j <= numDivsY; j++) {
            ctx.beginPath();
            ctx.moveTo(0,   Math.round(j * dy) + 0.5);
            ctx.lineTo(W,   Math.round(j * dy) + 0.5);
            ctx.stroke();
        }

        // Centre axes — slightly brighter
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0,       Math.round(H / 2) + 0.5);
        ctx.lineTo(W,       Math.round(H / 2) + 0.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(Math.round(W / 2) + 0.5, 0);
        ctx.lineTo(Math.round(W / 2) + 0.5, H);
        ctx.stroke();

        // Tick marks on the centre axes
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 1;
        const tickLen = 5;
        for (let i = 0; i <= numDivsX; i++) {
            const x = Math.round(i * dx);
            ctx.beginPath();
            ctx.moveTo(x, H / 2 - tickLen);
            ctx.lineTo(x, H / 2 + tickLen);
            ctx.stroke();
        }
        for (let j = 0; j <= numDivsY; j++) {
            const y = Math.round(j * dy);
            ctx.beginPath();
            ctx.moveTo(W / 2 - tickLen, y);
            ctx.lineTo(W / 2 + tickLen, y);
            ctx.stroke();
        }
    }

    /**
     * Main draw call.
     * @param {Float32Array} samples    - signal samples
     * @param {number}       sampleRate - samples per second
     */
    drawWaveform(samples, sampleRate) {
        // Ensure canvas is correctly sized
        this._syncSize();

        this.drawGrid();

        if (!samples || samples.length === 0) return;

        const { ctx, W, H, voltsPerDiv, timePerDivMs, numDivsX, numDivsY } = this;

        // How many samples fit in the visible window?
        const totalMs      = timePerDivMs * numDivsX;          // e.g. 50 ms
        const totalSamples = Math.floor((totalMs / 1000) * sampleRate);

        // Find first rising zero-crossing for trigger-like sync
        let startIdx = 0;
        for (let i = 1; i < Math.min(totalSamples, samples.length - 1); i++) {
            if (samples[i - 1] < 0 && samples[i] >= 0) {
                startIdx = i;
                break;
            }
        }

        const drawCount  = Math.min(totalSamples, samples.length - startIdx);
        if (drawCount <= 0) return;

        const pxPerSample = W / totalSamples;
        const totalVolts  = voltsPerDiv * numDivsY;             // e.g. 10 V
        const pxPerVolt   = H / totalVolts;

        // ── Draw glow (thick, low alpha) ──────────────────────────
        ctx.save();
        ctx.beginPath();
        ctx.strokeStyle = this.glowColor;
        ctx.lineWidth   = 6;
        ctx.globalAlpha = 0.12;
        ctx.lineJoin    = 'round';
        ctx.lineCap     = 'round';
        ctx.shadowBlur  = 0;

        for (let i = 0; i < drawCount; i++) {
            const x = i * pxPerSample;
            const y = H / 2 - samples[startIdx + i] * pxPerVolt;
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();

        // ── Draw main trace ───────────────────────────────────────
        ctx.save();
        ctx.beginPath();
        ctx.strokeStyle = this.color;
        ctx.lineWidth   = 1.8;
        ctx.globalAlpha = 1;
        ctx.lineJoin    = 'round';
        ctx.lineCap     = 'round';
        ctx.shadowBlur  = 8;
        ctx.shadowColor = this.glowColor;

        for (let i = 0; i < drawCount; i++) {
            const x = i * pxPerSample;
            const y = H / 2 - samples[startIdx + i] * pxPerVolt;
            i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
    }
}
