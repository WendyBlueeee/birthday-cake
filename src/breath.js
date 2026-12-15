// 全部分析都在设备上完成。音频节点只连接分析器，不通往扬声器。
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const bands = [80, 450, 1400, 3400, 7600];

/**
 * 衡量音量和宽带噪声特征，削弱风铃、音乐等窄带信号的影响。
 *
 * Parameters
 * ----------
 * waveform : Float32Array
 *     当前帧归一化的时域采样。
 * bins : Float32Array
 *     分析器返回的单边频谱，单位为 dB。
 * sampleRate : number
 *     音频上下文的实际采样率。
 *
 * Returns
 * -------
 * Object
 *     db 为均方根音量，airy 表示多个频段同时出现非音调性气流声。
 */
export function measureBreath(waveform, bins, sampleRate) {
    let energy = 0;
    for (const sample of waveform) energy += sample * sample;
    const db = 10 * Math.log10(Math.max(1e-12, energy / Math.max(1, waveform.length)));
    if (db < -44 || !bins.length || !(sampleRate > 0)) return { db, airy: false };

    const perHz = 2 * bins.length / sampleRate;
    let broad = 0;
    let upper = false;
    for (let b = 0; b < bands.length - 1; b++) {
        const start = Math.ceil(bands[b] * perHz);
        const end = Math.min(bins.length, Math.ceil(bands[b + 1] * perHz));
        if (end - start < 3) continue;
        let power = 0;
        let sumDb = 0;
        for (let i = start; i < end; i++) {
            const level = Number.isFinite(bins[i]) ? clamp(bins[i], -130, 0) : -130;
            power += 10 ** (level / 10);
            sumDb += level;
        }
        // 几何均值与算术均值越接近，频谱越平坦。忽略低于本帧噪声限的频带。
        const width = end - start;
        const avg = 10 * Math.log10(power / width);
        if (avg > Math.max(-92, db - 63) && avg - sumDb / width < 7.8) {
            broad++;
            if (b >= 2) upper = true;
        }
    }
    return { db, airy: upper && broad >= 2 };
}

/** 前半秒估算环境底噪，再按持续时间判定吹气，避免绑定屏幕刷新率。 */
export class BreathGate {
    constructor() {
        this.calibration = [];
        this.last = null;
        this.floor = -60;
        this.sustain = 0;
        this.quiet = 0;
        this.locked = false;
        this.level = 0;
    }

    update({ db, airy }, now) {
        if (this.last === null) this.begin = now;
        const elapsed = now - (this.last ?? now);
        this.last = now;
        // 后台恢复或长时间掉帧时，旧数据不计入连续吹气时间。
        const stale = elapsed < 0 || elapsed > 180;
        if (stale) this.sustain = this.quiet = 0;
        const dt = stale ? 0 : Math.min(elapsed, 80);
        if (this.calibration) {
            this.calibration.push(db);
            if (now - this.begin < 500) return { level: 0, blow: false };
            const ordered = this.calibration.sort((a, b) => a - b);
            this.floor = clamp(ordered[Math.floor(ordered.length * .30)], -80, -12);
            this.calibration = null;
        }
        const threshold = Math.max(-42, this.floor + 10);
        const signal = airy && db >= threshold;
        if (!signal) {
            const tau = db < this.floor ? 300 : 5500;
            this.floor += (clamp(db, -80, -12) - this.floor) * (1 - Math.exp(-dt / tau));
        }
        const loudness = clamp((db - threshold + 15) / 22, 0, 1);
        this.level += (loudness - this.level) * (1 - Math.exp(-dt / 65));
        this.quiet = signal ? 0 : this.quiet + dt;
        if (this.quiet >= 165) this.locked = false;
        this.sustain = signal ? Math.min(210, this.sustain + dt) : Math.max(0, this.sustain - dt * 2);
        const blow = signal && this.sustain >= 210 && !this.locked;
        if (blow) this.locked = true;
        return { level: this.level, blow };
    }
}

function stopTracks(stream) {
    for (const track of stream?.getTracks() ?? []) track.stop();
}

export class BreathSensor {
    constructor({ onBlow = () => {}, onState = () => {}, onLevel = () => {} } = {}) {
        this.onBlow = onBlow;
        this.onState = onState;
        this.onLevel = onLevel;
        this.session = null;
    }

    get active() {
        return !!this.session?.connected;
    }

    /** 仅由麦克风按钮的点击事件调用，首次 await 前同步解锁声音。 */
    async start() {
        if (this.session) return;
        const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
        const devices = globalThis.navigator?.mediaDevices;
        if (!Context || !devices?.getUserMedia) {
            this.onState('error', '麦克风需要支持音频的浏览器和 localhost 或 HTTPS。');
            return;
        }
        const current = this.session = { connected: false };
        this.onState('starting');
        if (this.session !== current) return;
        try {
            const context = current.context = new Context();
            const resume = context.resume();
            const input = devices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    autoGainControl: false,
                    noiseSuppression: false,
                    channelCount: 1
                },
                video: false
            }).then(stream => {
                // 授权框还在时可能已点击关闭，旧请求即使获准也立即释放。
                if (this.session !== current) stopTracks(stream);
                else current.stream = stream;
            });
            await Promise.all([input, resume]);
            if (this.session !== current) return;
            const track = current.stream.getAudioTracks()[0];
            if (!track || track.readyState === 'ended') throw new Error('麦克风已断开');
            track.addEventListener('ended', () => {
                if (this.session === current) this.release('error', '麦克风已断开，请重新开启。');
            }, { once: true });

            const source = current.source = context.createMediaStreamSource(current.stream);
            const analyser = context.createAnalyser();
            analyser.fftSize = context.sampleRate > 64000 ? 4096 : 2048;
            analyser.smoothingTimeConstant = .22;
            source.connect(analyser);
            const samples = new Float32Array(analyser.fftSize);
            const bins = new Float32Array(analyser.frequencyBinCount);
            const gate = new BreathGate();
            let previous = -Infinity;
            const tick = now => {
                if (this.session !== current) return;
                current.frame = requestAnimationFrame(tick);
                if (now - previous < 24 || context.state !== 'running') return;
                previous = now;
                analyser.getFloatTimeDomainData(samples);
                analyser.getFloatFrequencyData(bins);
                const { level, blow } = gate.update(measureBreath(samples, bins, context.sampleRate), now);
                this.onLevel(level);
                if (blow && this.session === current) this.onBlow();
            };
            current.connected = true;
            current.frame = requestAnimationFrame(tick);
            this.onState('on');
        } catch (error) {
            if (this.session !== current) return;
            this.release('error', error.name === 'NotAllowedError'
                ? '麦克风权限未开启，可以改用扇手或按钮吹灭蜡烛。'
                : '无法使用麦克风，请检查设备或改用按钮。');
        }
    }

    release(state, message) {
        const current = this.session;
        if (!current) return;
        this.session = null;
        if (current.frame != null) cancelAnimationFrame(current.frame);
        stopTracks(current.stream);
        current.source?.disconnect();
        if (current.context && current.context.state !== 'closed') {
            current.context.close().catch(() => {});
        }
        this.onLevel(0);
        this.onState(state, message);
    }

    stop() {
        this.release('off');
    }
}
