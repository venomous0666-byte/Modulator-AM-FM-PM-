/**
 * app.js — Antigravity DSO Main Controller
 * Supports: AM, DSB-SC, FM, PM
 * Plain globals — no imports needed.
 */

class App {
    constructor() {
        this.proc     = new SignalProcessor();
        this.scopeMsg = new Oscilloscope('cro-msg', '#33FFAA', '#33FFAA');
        this.scopeCar = new Oscilloscope('cro-car', '#FF9F43', '#FF9F43');
        this.scopeOut = new Oscilloscope('cro-out', '#BB86FC', '#BB86FC');
        this.spectrum = new SpectrumRenderer('cro-spec', this.proc.sampleRate, 4096);

        this.msgMode = 'sliders';
        this.carMode = 'sliders';

        /* ── DOM references ── */
        this.el = {
            // Message
            msgAmp:       document.getElementById('msg-amp'),
            msgFreq:      document.getElementById('msg-freq'),
            msgPhase:     document.getElementById('msg-phase'),
            msgEq:        document.getElementById('msg-eq'),
            msgEqErr:     document.getElementById('msg-eq-error'),
            // Carrier
            carAmp:       document.getElementById('car-amp'),
            carFreq:      document.getElementById('car-freq'),
            carPhase:     document.getElementById('car-phase'),
            carEq:        document.getElementById('car-eq'),
            carEqErr:     document.getElementById('car-eq-error'),
            // Modulation
            modMode:      document.getElementById('mod-mode'),
            modIndex:     document.getElementById('mod-index'),
            modFdev:      document.getElementById('mod-fdev'),
            modKp:        document.getElementById('mod-kp'),
            // Scope
            scopeTime:    document.getElementById('scope-time'),
            scopeVolts:   document.getElementById('scope-volts'),

            // Value readouts
            vMsgAmp:      document.getElementById('val-msg-amp'),
            vMsgFreq:     document.getElementById('val-msg-freq'),
            vMsgPhase:    document.getElementById('val-msg-phase'),
            vCarAmp:      document.getElementById('val-car-amp'),
            vCarFreq:     document.getElementById('val-car-freq'),
            vCarPhase:    document.getElementById('val-car-phase'),
            vModIndex:    document.getElementById('val-mod-index'),
            vModFdev:     document.getElementById('val-mod-fdev'),
            vModKp:       document.getElementById('val-mod-kp'),
            vScopeTime:   document.getElementById('val-scope-time'),
            vScopeVolts:  document.getElementById('val-scope-volts'),

            // Stats — per channel
            svMsgAmp:     document.getElementById('sv-msg-amp'),
            svMsgRms:     document.getElementById('sv-msg-rms'),
            svMsgPwr:     document.getElementById('sv-msg-pwr'),
            svMsgPhase:   document.getElementById('sv-msg-phase'),
            svMsgFreq:    document.getElementById('sv-msg-freq'),
            svCarAmp:     document.getElementById('sv-car-amp'),
            svCarRms:     document.getElementById('sv-car-rms'),
            svCarPwr:     document.getElementById('sv-car-pwr'),
            svCarPhase:   document.getElementById('sv-car-phase'),
            svCarFreq:    document.getElementById('sv-car-freq'),
            svOutAmp:     document.getElementById('sv-out-amp'),
            svOutRms:     document.getElementById('sv-out-rms'),
            svOutPwr:     document.getElementById('sv-out-pwr'),
            svOutBeta:    document.getElementById('sv-out-beta'),

            // Spectrum stats
            svSpecFc:     document.getElementById('sv-spec-fc'),
            svSpecLsb:    document.getElementById('sv-spec-lsb'),
            svSpecUsb:    document.getElementById('sv-spec-usb'),
            svSpecBeta:   document.getElementById('sv-spec-beta'),
            svSpecBw:     document.getElementById('sv-spec-bw'),
            specStatAm:   document.getElementById('spec-stat-am'),
            specStatAng:  document.getElementById('spec-stat-ang'),

            // Dynamic labels
            ch3Label:     document.getElementById('ch3-label'),

            // Modulation param containers
            modAmParams:  document.getElementById('mod-am-params'),
            modFmParams:  document.getElementById('mod-fm-params'),
            modPmParams:  document.getElementById('mod-pm-params'),
        };

        this._bindEvents();
        this._startLoop();
    }

    /* ─── Input mode toggle (Sliders ↔ Equation) ─── */
    setInputMode(ch, mode) {
        if (ch === 'msg') {
            this.msgMode = mode;
            document.getElementById('msg-sliders').style.display   = mode === 'sliders'  ? '' : 'none';
            document.getElementById('msg-equation').style.display  = mode === 'equation' ? '' : 'none';
            document.getElementById('msg-mode-sliders').classList.toggle('active',  mode === 'sliders');
            document.getElementById('msg-mode-equation').classList.toggle('active', mode === 'equation');
        } else {
            this.carMode = mode;
            document.getElementById('car-sliders').style.display   = mode === 'sliders'  ? '' : 'none';
            document.getElementById('car-equation').style.display  = mode === 'equation' ? '' : 'none';
            document.getElementById('car-mode-sliders').classList.toggle('active',  mode === 'sliders');
            document.getElementById('car-mode-equation').classList.toggle('active', mode === 'equation');
        }
    }

    /* ─── Event binding ─── */
    _bindEvents() {
        const allInputs = [
            'msgAmp','msgFreq','msgPhase',
            'carAmp','carFreq','carPhase',
            'modIndex','modFdev','modKp',
            'scopeTime','scopeVolts'
        ];
        allInputs.forEach(k => {
            this.el[k] && this.el[k].addEventListener('input', () => this._onInput());
        });

        this.el.modMode.addEventListener('change', () => {
            this._handleModModeChange();
            this._onInput();
        });

        this.el.msgEq.addEventListener('input', () => this._onInput());
        this.el.carEq.addEventListener('input', () => this._onInput());

        document.getElementById('btn-export-csv').addEventListener('click', () => this._exportCSV());
        document.getElementById('btn-export-wav').addEventListener('click', () => this._exportWAV());
        document.getElementById('btn-export-png').addEventListener('click', () => this._exportPNG());
    }

    _onInput() {
        this._updateSliderDisplays();
        this._render();
    }

    /* ─── Switch visible param section when mode changes ─── */
    _handleModModeChange() {
        const mode = this.el.modMode.value;
        const labels = { am: 'CH3 — AM Output', dsbsc: 'CH3 — DSB-SC Output',
                         fm: 'CH3 — FM Output', pm: 'CH3 — PM Output' };

        this.el.ch3Label.textContent   = labels[mode] || 'CH3 — Output';
        this.el.modAmParams.style.display  = (mode === 'am' || mode === 'dsbsc') ? '' : 'none';
        this.el.modFmParams.style.display  = mode === 'fm' ? '' : 'none';
        this.el.modPmParams.style.display  = mode === 'pm' ? '' : 'none';

        // Show/hide AM-specific vs angle-modulation spectrum stats
        this.el.specStatAm.style.display  = (mode === 'am' || mode === 'dsbsc') ? '' : 'none';
        this.el.specStatAng.style.display = (mode === 'fm' || mode === 'pm')    ? '' : 'none';
    }

    /* ─── Slider display values ─── */
    _updateSliderDisplays() {
        this.el.vMsgAmp.textContent     = parseFloat(this.el.msgAmp.value).toFixed(1);
        this.el.vMsgFreq.textContent    = this.el.msgFreq.value;
        this.el.vMsgPhase.textContent   = this.el.msgPhase.value;
        this.el.vCarAmp.textContent     = parseFloat(this.el.carAmp.value).toFixed(1);
        this.el.vCarFreq.textContent    = this.el.carFreq.value;
        this.el.vCarPhase.textContent   = this.el.carPhase.value;
        this.el.vModIndex.textContent   = parseFloat(this.el.modIndex.value).toFixed(2);
        this.el.vModFdev.textContent    = this.el.modFdev.value;
        this.el.vModKp.textContent      = parseFloat(this.el.modKp.value).toFixed(1);
        this.el.vScopeTime.textContent  = parseFloat(this.el.scopeTime.value).toFixed(1);
        this.el.vScopeVolts.textContent = parseFloat(this.el.scopeVolts.value).toFixed(1);
    }

    /* ─── Read signal parameters ─── */
    _getParams(ch) {
        const mode  = ch === 'msg' ? this.msgMode : this.carMode;
        if (mode === 'equation') {
            const raw    = ch === 'msg' ? this.el.msgEq.value : this.el.carEq.value;
            const errEl  = ch === 'msg' ? this.el.msgEqErr    : this.el.carEqErr;
            const parsed = this.proc.parseCustomSignal(raw);
            if (!parsed) {
                errEl.textContent = raw.trim() ? '✗ Invalid format (e.g. 5 sin 314t)' : '';
                return { amp: 0, freq: 1, phaseDeg: 0 };
            }
            errEl.textContent = '';
            return parsed;
        }
        return {
            amp:      parseFloat(ch === 'msg' ? this.el.msgAmp.value   : this.el.carAmp.value),
            freq:     parseFloat(ch === 'msg' ? this.el.msgFreq.value  : this.el.carFreq.value),
            phaseDeg: parseFloat(ch === 'msg' ? this.el.msgPhase.value : this.el.carPhase.value)
        };
    }

    /* ─── Main render ─── */
    _render() {
        const msg     = this._getParams('msg');
        const car     = this._getParams('car');
        const modMode = this.el.modMode.value;
        const tms     = parseFloat(this.el.scopeTime.value);
        const vpd     = parseFloat(this.el.scopeVolts.value);
        const fs      = this.proc.sampleRate;
        const dur     = (tms * 12) / 1000;  // 12 divs worth for trigger headroom

        // Generate message and carrier
        const msgSig = this.proc.generateSineWave(msg.amp, msg.freq, msg.phaseDeg, dur);
        const carSig = this.proc.generateSineWave(car.amp, car.freq, car.phaseDeg, dur);

        // Generate modulated output
        let outSig, beta = 0, bw = 0;

        if (modMode === 'am' || modMode === 'dsbsc') {
            const mu = parseFloat(this.el.modIndex.value);
            outSig   = this.proc.modulate(msgSig, carSig, mu, modMode);
            beta     = mu;
            bw       = 2 * msg.freq;
        } else if (modMode === 'fm') {
            const fdev = parseFloat(this.el.modFdev.value);
            outSig     = this.proc.generateFM(msgSig, car.amp, car.freq, fdev, car.phaseDeg);
            beta       = msg.freq > 0 ? fdev / msg.freq : 0;  // β = Δf / fm
            bw         = 2 * (fdev + msg.freq);               // Carson's rule
        } else if (modMode === 'pm') {
            const kp = parseFloat(this.el.modKp.value);
            outSig   = this.proc.generatePM(msgSig, car.amp, car.freq, kp, car.phaseDeg);
            beta     = kp * msg.amp;                           // β = kp × Am
            bw       = 2 * (beta + 1) * msg.freq;             // Carson's rule for PM
        }

        // Scope settings
        this.scopeMsg.setSettings(vpd, tms);
        this.scopeCar.setSettings(vpd, tms);
        // Auto-scale output volts: AM can be larger; FM/PM maintain carrier amplitude
        const outVpd = (modMode === 'am') ? vpd * (1 + parseFloat(this.el.modIndex.value)) * 1.2
                     : (modMode === 'dsbsc') ? vpd * 1.5
                     : vpd;
        this.scopeOut.setSettings(Math.max(vpd, outVpd), tms);

        // Draw waveforms
        this.scopeMsg.drawWaveform(msgSig, fs);
        this.scopeCar.drawWaveform(carSig, fs);
        this.scopeOut.drawWaveform(outSig, fs);

        // Draw spectrum
        const specInfo = this.spectrum.draw(outSig, msg.freq, car.freq, modMode, beta, bw);

        // Update statistics
        const sMsg = this.proc.calculateStatistics(msgSig, msg.freq, fs);
        const sCar = this.proc.calculateStatistics(carSig, car.freq, fs);
        const sOut = this.proc.calculateStatistics(outSig, 0, fs);

        this.el.svMsgAmp.textContent   = sMsg.amp.toFixed(3);
        this.el.svMsgRms.textContent   = sMsg.rms.toFixed(3);
        this.el.svMsgPwr.textContent   = sMsg.power.toFixed(3);
        this.el.svMsgPhase.textContent = msg.phaseDeg.toFixed(1);
        this.el.svMsgFreq.textContent  = msg.freq.toFixed(1);

        this.el.svCarAmp.textContent   = sCar.amp.toFixed(3);
        this.el.svCarRms.textContent   = sCar.rms.toFixed(3);
        this.el.svCarPwr.textContent   = sCar.power.toFixed(3);
        this.el.svCarPhase.textContent = car.phaseDeg.toFixed(1);
        this.el.svCarFreq.textContent  = car.freq.toFixed(1);

        this.el.svOutAmp.textContent   = sOut.amp.toFixed(3);
        this.el.svOutRms.textContent   = sOut.rms.toFixed(3);
        this.el.svOutPwr.textContent   = sOut.power.toFixed(3);
        this.el.svOutBeta.textContent  = beta.toFixed(3);

        // Spectrum header stats
        this.el.svSpecFc.textContent   = car.freq.toFixed(1);
        this.el.svSpecBw.textContent   = bw.toFixed(1);
        this.el.svSpecBeta.textContent = beta.toFixed(3);

        if (modMode === 'am' || modMode === 'dsbsc') {
            const lsb = car.freq - msg.freq;
            const usb = car.freq + msg.freq;
            this.el.svSpecLsb.textContent = lsb > 0 ? lsb.toFixed(1) : 'N/A';
            this.el.svSpecUsb.textContent = usb.toFixed(1);
        }
    }

    /* ─── Animation loop ─── */
    _startLoop() {
        this._updateSliderDisplays();
        this._handleModModeChange();

        const loop = () => {
            this._render();
            requestAnimationFrame(loop);
        };
        requestAnimationFrame(() => requestAnimationFrame(loop));
    }

    /* ─── Exports ─── */
    _exportCSV() {
        const msg  = this._getParams('msg');
        const car  = this._getParams('car');
        const mode = this.el.modMode.value;
        const fs   = this.proc.sampleRate;
        const dur  = 1.0;

        const m = this.proc.generateSineWave(msg.amp, msg.freq, msg.phaseDeg, dur);
        const c = this.proc.generateSineWave(car.amp, car.freq, car.phaseDeg, dur);
        let o;
        if (mode === 'am' || mode === 'dsbsc') {
            o = this.proc.modulate(m, c, parseFloat(this.el.modIndex.value), mode);
        } else if (mode === 'fm') {
            o = this.proc.generateFM(m, car.amp, car.freq, parseFloat(this.el.modFdev.value), car.phaseDeg);
        } else {
            o = this.proc.generatePM(m, car.amp, car.freq, parseFloat(this.el.modKp.value), car.phaseDeg);
        }

        let csv = `Time(s),Message(V),Carrier(V),${mode.toUpperCase()}_Output(V)\n`;
        for (let i = 0; i < m.length; i++) {
            csv += `${(i/fs).toFixed(6)},${m[i].toFixed(5)},${c[i].toFixed(5)},${o[i].toFixed(5)}\n`;
        }
        this._downloadBlob('antigravity_signals.csv', 'text/csv', csv);
    }

    _exportWAV() {
        const msg  = this._getParams('msg');
        const car  = this._getParams('car');
        const mode = this.el.modMode.value;
        const fs   = this.proc.sampleRate;
        const dur  = 2.0;

        const m = this.proc.generateSineWave(msg.amp, msg.freq, msg.phaseDeg, dur);
        const c = this.proc.generateSineWave(car.amp, car.freq, car.phaseDeg, dur);
        let o;
        if (mode === 'am' || mode === 'dsbsc') {
            o = this.proc.modulate(m, c, parseFloat(this.el.modIndex.value), mode);
        } else if (mode === 'fm') {
            o = this.proc.generateFM(m, car.amp, car.freq, parseFloat(this.el.modFdev.value), car.phaseDeg);
        } else {
            o = this.proc.generatePM(m, car.amp, car.freq, parseFloat(this.el.modKp.value), car.phaseDeg);
        }

        let peak = 0;
        for (let i = 0; i < o.length; i++) if (Math.abs(o[i]) > peak) peak = Math.abs(o[i]);
        if (peak === 0) peak = 1;

        const buf  = new ArrayBuffer(44 + o.length * 2);
        const view = new DataView(buf);
        const ws   = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
        ws(0, 'RIFF'); view.setUint32(4, 36 + o.length * 2, true);
        ws(8, 'WAVE'); ws(12, 'fmt ');
        view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
        view.setUint32(24, fs, true); view.setUint32(28, fs * 2, true);
        view.setUint16(32, 2, true); view.setUint16(34, 16, true);
        ws(36, 'data'); view.setUint32(40, o.length * 2, true);
        for (let i = 0; i < o.length; i++) {
            const s = Math.max(-1, Math.min(1, o[i] / peak));
            view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        }
        const blob = new Blob([view], { type: 'audio/wav' });
        const url  = URL.createObjectURL(blob);
        const a    = document.createElement('a');
        a.href = url; a.download = 'antigravity_signals.wav';
        document.body.appendChild(a); a.click();
        document.body.removeChild(a); URL.revokeObjectURL(url);
    }

    _exportPNG() {
        const c1 = this.scopeMsg.canvasEl, c2 = this.scopeCar.canvasEl, c3 = this.scopeOut.canvasEl;
        const gap = 10;
        const comp = document.createElement('canvas');
        comp.width  = c1.width + c2.width + c3.width + gap * 2;
        comp.height = Math.max(c1.height, c2.height, c3.height);
        const ctx = comp.getContext('2d');
        ctx.fillStyle = '#020205';
        ctx.fillRect(0, 0, comp.width, comp.height);
        ctx.drawImage(c1, 0, 0);
        ctx.drawImage(c2, c1.width + gap, 0);
        ctx.drawImage(c3, c1.width + c2.width + gap * 2, 0);
        const a = document.createElement('a');
        a.href = comp.toDataURL('image/png'); a.download = 'antigravity_cro.png';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
    }

    _downloadBlob(filename, type, data) {
        const blob = new Blob([data], { type });
        const url  = URL.createObjectURL(blob);
        const a    = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click();
        document.body.removeChild(a); URL.revokeObjectURL(url);
    }
}

window.addEventListener('DOMContentLoaded', () => { window.app = new App(); });
