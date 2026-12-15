import { HandTracker } from './recognition.js';
import { WIDTH, HEIGHT } from './motion.js';

const paths = [
    [0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12],
    [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [17, 0]
];

/** 模型和 WASM 均由当前站点提供，不依赖外部 CDN。 */
async function loadDetector(isCurrent) {
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    if (!isCurrent()) return null;
    const base = new URL(import.meta.env.BASE_URL, document.baseURI);
    const vision = await FilesetResolver.forVisionTasks(new URL('vision/wasm', base).href);
    if (!isCurrent()) return null;
    return HandLandmarker.createFromOptions(vision, {
        baseOptions: {
            modelAssetPath: new URL('vision/hand_landmarker.task', base).href,
            delegate: 'CPU'
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.47,
        minTrackingConfidence: 0.5
    });
}

function reason(error, step) {
    if (error?.name === 'NotAllowedError') return '摄像头权限未开启，可继续用按钮操作。';
    if (error?.name === 'NotFoundError') return '未找到摄像头，可继续用按钮操作。';
    if (error?.name === 'NotReadableError') return '摄像头正被占用或无法读取。';
    if (step === 'model') return '手势模型加载失败，请检查本地模型和 WASM 文件。';
    return '摄像头启动失败，可继续用按钮操作。';
}

function releaseStream(stream) {
    if (!stream) return;
    for (const track of stream.getTracks()) {
        track.onended = null;
        track.stop();
    }
}

/**
 * 按需开启单手识别。每次启动分配独立会话，异步授权或加载迟到时只回收该次资源。
 *
 * Parameters
 * ----------
 * video, overlay : HTMLVideoElement, HTMLCanvasElement
 *     两个元素须占满同一个容器，使用相同的裁剪和镜像变换。
 * onEvent : Function
 *     接收由当前阶段选择的手势、移动、指尖轨迹或扇风事件。
 * onState : Function
 *     接收 starting、on、off 或 error 以及可选的说明文字。
 */
export class HandCamera {
    constructor({video, overlay, onEvent, onState}) {
        this.video = video;
        this.overlay = overlay;
        this.ctx = overlay.getContext('2d');
        this.onEvent = onEvent;
        this.onState = onState;
        this.tracker = new HandTracker('gift');
        this.clearMotion();
        this.active = false;
        this.starting = false;
        this.session = 0;
        this.closePage = () => this.stop();
        this.frame = null;
        this.stream = null;
        this.detector = null;
        video.muted = true;
        video.playsInline = true;
        for (const surface of [video, overlay]) {
            Object.assign(surface.style, {
                objectFit: 'cover', objectPosition: 'center',
                transform: 'scaleX(-1)', transformOrigin: 'center'
            });
        }
    }

    /** 相同阶段重复设置不打断识别。跨阶段时清空按压、滑动和姿势记录。 */
    setMode(mode) {
        if (this.tracker.mode === 'wish' && mode !== 'wish') this.clearMotion();
        this.tracker.setMode(mode);
    }

    /** 仅许愿时开启低分辨率帧差。画布只存在内存中，读图失败不影响手势和按钮。 */
    motionFrame(time) {
        if (this.noMotion || time - this.motionTime < 32) return null;
        this.motionTime = time;
        try {
            if (!this.motionCtx) {
                const canvas = document.createElement('canvas');
                canvas.width = WIDTH;
                canvas.height = HEIGHT;
                this.motionCtx = canvas.getContext('2d', {willReadFrequently: true, alpha: false});
            }
            this.motionCtx.drawImage(this.video, 0, 0, WIDTH, HEIGHT);
            return this.motionCtx.getImageData(0, 0, WIDTH, HEIGHT).data;
        } catch (error) {
            this.noMotion = true;
            console.warn('无法获取本地运动帧，仍可使用手部关键点', error);
            return null;
        }
    }

    clearMotion() {
        this.motionCtx = null;
        this.motionTime = -Infinity;
        this.noMotion = false;
    }

    async start() {
        if (this.active || this.starting) return this.active;
        const token = ++this.session;
        const current = () => this.session === token;
        if (!navigator.mediaDevices?.getUserMedia) {
            this.onState('error', '请使用 localhost 或 HTTPS 打开页面后再开启摄像头。');
            return false;
        }
        this.starting = true;
        this.onState('starting');
        window.addEventListener('pagehide', this.closePage);
        let step = 'video';
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: 'user',
                    width: {ideal: 640}, height: {ideal: 480},
                    frameRate: {ideal: 30, max: 30}
                },
                audio: false
            });
            if (!current()) {
                releaseStream(stream);
                return false;
            }
            this.stream = stream;
            for (const track of stream.getVideoTracks()) {
                track.onended = () => {
                    if (current()) this.stop('摄像头连接已中断。');
                };
            }
            this.video.srcObject = stream;
            await this.video.play();
            if (!current()) return false;
            step = 'model';
            const detector = await loadDetector(current);
            if (!current()) {
                detector?.close();
                return false;
            }
            this.detector = detector;
            this.lastTime = -1;
            this.active = true;
            this.starting = false;
            this.onState('on');
            this.schedule(token);
            return true;
        } catch (error) {
            if (current()) this.stop(reason(error, step));
            return false;
        }
    }

    /** 先让待完成的 Promise 失效，再关闭视频轨道和模型。 */
    stop(message) {
        this.session++;
        this.active = this.starting = false;
        window.removeEventListener('pagehide', this.closePage);
        if (this.frame !== null) {
            if (this.byVideo) this.video.cancelVideoFrameCallback?.(this.frame);
            else cancelAnimationFrame(this.frame);
            this.frame = null;
        }
        releaseStream(this.stream);
        this.stream = null;
        this.video.pause();
        this.video.srcObject = null;
        this.clearMotion();
        this.tracker.reset();
        this.ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
        try {
            this.detector?.close();
        } catch (error) {
            console.warn('关闭手势模型时出现异常', error);
        }
        this.detector = null;
        if (typeof message === 'string' && message) this.onState('error', message);
        else this.onState('off');
    }

    schedule(token) {
        if (!this.active || token !== this.session) return;
        const next = (now, metadata) => {
            if (token !== this.session) return;
            this.frame = null;
            const time = metadata?.mediaTime ?? this.video.currentTime;
            try {
                if (!document.hidden && this.video.readyState >= 2 && time !== this.lastTime) {
                    this.lastTime = time;
                    const result = this.detector.detectForVideo(this.video, now);
                    const points = result.landmarks[0];
                    this.draw(points);
                    const ratio = this.video.videoHeight / this.video.videoWidth;
                    const mode = this.tracker.mode;
                    const rgba = mode === 'wish' ? this.motionFrame(now) : null;
                    for (const event of this.tracker.update(points, now, ratio, rgba)) {
                        if (token !== this.session || mode !== this.tracker.mode) break;
                        this.onEvent(event);
                    }
                }
            } catch (error) {
                console.warn('手势识别已停止', error);
                this.stop('手势识别中断，可重新开启摄像头。');
                return;
            }
            this.schedule(token);
        };
        this.byVideo = typeof this.video.requestVideoFrameCallback === 'function';
        this.frame = this.byVideo
            ? this.video.requestVideoFrameCallback(next)
            : requestAnimationFrame(next);
    }

    /** 使用视频原始像素坐标作画，CSS 同步裁剪视频和骨骼。 */
    draw(points) {
        const {ctx, overlay, video} = this;
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (overlay.width !== w || overlay.height !== h) {
            overlay.width = w;
            overlay.height = h;
        }
        ctx.clearRect(0, 0, w, h);
        if (!points) return;
        const unit = Math.min(w, h) / 480;
        ctx.lineWidth = 3.8 * unit;
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.strokeStyle = '#f3d9a6';
        ctx.beginPath();
        for (const ids of paths) {
            ids.forEach((id, i) => {
                const {x, y} = points[id];
                if (i === 0) ctx.moveTo(x * w, y * h);
                else ctx.lineTo(x * w, y * h);
            });
        }
        ctx.stroke();
        points.forEach(({x, y}, i) => {
            const tip = i > 0 && i % 4 === 0;
            ctx.fillStyle = tip ? '#ffdb91' : '#fffdf6';
            ctx.beginPath();
            ctx.arc(x * w, y * h, (tip ? 7 : 4.4) * unit, 0, 2 * Math.PI);
            ctx.fill();
        });
    }
}
