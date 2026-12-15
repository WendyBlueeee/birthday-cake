import { WishMotion } from './motion.js';

// 以画面宽度为统一长度单位，所有时间戳使用毫秒。镜像仅影响水平移动的方向。
const palm = [0, 5, 9, 13, 17];
const roots = [5, 9, 13, 17];
const clamp = (x, min = 0, max = 1) => Math.max(min, Math.min(max, x));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const average = (ids, points, axis) => ids.reduce((v, i) => v + points[i][axis], 0) / ids.length;

function normalized(points, ratio) {
    if (!points || points.length !== 21 || !(ratio > 0)) return null;
    const hand = points.map(p => ({x: p?.x, y: p?.y * ratio, z: p?.z ?? 0}));
    if (!hand.every(p => [p.x, p.y, p.z].every(Number.isFinite))) return null;
    return hand;
}

// 两段指骨同向时为 1，回折时趋近 -1。采用三维夹角以容纳侧掌和左右手。
function alignment(a, b, c) {
    const first = distance(a, b);
    const last = distance(b, c);
    if (Math.min(first, last) < 1e-5) return 0;
    return (distance(a, c) ** 2 - first ** 2 - last ** 2) / (2 * first * last);
}

/** 以掌长、掌宽的较大者为尺度，避免手腕指向镜头时阈值趋近于零。 */
function measure(hand) {
    if (!hand) return null;
    const size = Math.max(distance(hand[0], hand[9]), 0.9 * distance(hand[5], hand[17]));
    if (size < 0.012) return null;
    let straight = 0;
    let curled = 0;
    let index = false;
    for (const i of roots) {
        const joint = hand[i + 1];
        const tip = hand[i + 3];
        const cosine = alignment(hand[i], joint, tip);
        const extension = (distance(hand[0], tip) - distance(hand[0], joint)) / size;
        if (cosine > 0.52 && extension > 0.11) {
            straight++;
            if (i === 5) index = true;
        }
        if (cosine < 0.24 && extension < 0.12) curled++;
    }
    const pose = straight === 4 ? 'open' : curled >= 3 && !straight ? 'fist' : null;
    const pointing = index && straight === 1 && curled >= 2;
    return {hand, size, pose, pointing, curled, straight};
}

/** 返回稳定手型的单帧候选。单指与过渡姿势不主动切换镜头。 */
export function classifyHand(points, ratio = 1) {
    return measure(normalized(points, ratio))?.pose ?? null;
}

/** 拇指由上举到内压。比较相邻两种姿态的三维距离，排除整手缩放或旋转。 */
class Lighter {
    reset() {
        this.up = this.down = this.baseline = this.rearm = null;
    }
    sample({hand: p, size, curled, straight}, time) {
        if (curled < 2 || straight > 0) {
            this.reset();
            return null;
        }
        const reach = distance(p[4], p[9]) / size;
        const gap = Math.min(distance(p[4], p[5]), distance(p[4], p[6])) / size;
        const bend = alignment(p[2], p[3], p[4]);
        const height = (p[2].y - p[4].y) / size;
        const raised = height > 0.29 && (p[5].y - p[4].y) / size > 0.13
            && bend > 0.56 && gap > 0.34 && reach > 0.64;
        // 半按也可能满足基本的点赞姿势。先回到接近上次抬起的位置再接受第二次。
        if (this.rearm) {
            const prev = this.rearm;
            if (!raised || gap < prev.gap - 0.14 || reach < prev.reach - 0.15 ||
                height < prev.height - 0.16) return null;
            this.rearm = null;
        }
        if (raised) {
            this.up ??= time;
            if (time - this.up >= 80) {
                if (!this.baseline) {
                    this.baseline = {reach, gap, bend, height};
                    return 'thumb';
                }
                // 拇指尚在抬起时取最舒展的一帧。
                if (reach + gap > this.baseline.reach + this.baseline.gap) {
                    this.baseline = {reach, gap, bend, height};
                }
            }
        } else {
            this.up = null;
        }
        const ref = this.baseline;
        if (!ref) return null;
        // 指尖弯向摄像头时深度增大，三维距离可能保持近似不变。
        const folded = ref.gap - gap > 0.19 || ref.reach - reach > 0.20 ||
            (ref.bend - bend > 0.36 && (ref.gap - gap > 0.07 || ref.height - height > 0.17));
        if (!folded) {
            this.down = null;
            return null;
        }
        this.up = null;
        this.down ??= time;
        if (time - this.down < 32) return null;
        this.reset();
        this.rearm = ref;
        return 'press';
    }
}

/** 计算围绕包围盒中心的有向转角，穿过圆心的往返折线不算画圈。 */
function closedLoop(points, width, height, centerX, centerY) {
    const diameter = Math.min(width, height);
    if (diameter < 0.48 * Math.max(width, height) ||
        length(points[0], points.at(-1)) > diameter * 0.32) return false;
    let turn = 0;
    let total = 0;
    let previous;
    for (const point of points) {
        const x = (point.x - centerX) / width;
        const y = (point.y - centerY) / height;
        if (Math.hypot(x, y) < 0.18) return false;
        const angle = Math.atan2(y, x);
        if (previous !== undefined) {
            const delta = angle - previous;
            const step = Math.atan2(Math.sin(delta), Math.cos(delta));
            turn += step;
            total += Math.abs(step);
        }
        previous = angle;
    }
    return Math.abs(turn) >= 5.72 && Math.abs(turn) > total * 0.72;
}

/** 单指轨迹先分类，横滑结束停稳后才翻页，避免半圈被当作直线。 */
class FingerPath {
    reset() {
        this.path = [];
        this.lastMotion = null;
    }
    sample({hand, size}, time, allowSwipe) {
        const p = {x: 1 - hand[8].x, y: hand[8].y, time};
        const previous = this.path.at(-1);
        if (previous && (time - this.lastMotion > 320 || length(previous, p) > 0.24)) this.reset();
        while (this.path.length && time - this.path[0].time > 3000) this.path.shift();
        if (!this.path.length || length(p, this.path.at(-1)) > clamp(size * 0.055, 0.006, 0.014)) {
            this.path.push(p);
            this.lastMotion = time;
        }
        const path = this.path;
        if (path.length < 3) return null;
        let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity, travel = 0;
        for (let i = 0; i < path.length; i++) {
            x1 = Math.min(x1, path[i].x);
            x2 = Math.max(x2, path[i].x);
            y1 = Math.min(y1, path[i].y);
            y2 = Math.max(y2, path[i].y);
            if (i) travel += length(path[i - 1], path[i]);
        }
        const width = x2 - x1;
        const height = y2 - y1;
        const age = time - path[0].time;
        const minSize = clamp(size * 0.7, 0.075, 0.14);
        if (age >= 260 && path.length >= 9 && Math.min(width, height) >= minSize &&
            closedLoop(path, width, height, (x1 + x2) / 2, (y1 + y2) / 2)) return 'circle';
        const dx = path.at(-1).x - path[0].x;
        if (allowSwipe && age < 1400 && time - this.lastMotion >= 115 &&
            Math.abs(dx) >= minSize && height < Math.abs(dx) * 0.24 && travel < Math.abs(dx) * 1.18) {
            return dx < 0 ? 'left' : 'right';
        }
        return null;
    }
}

export class HandTracker {
    constructor(mode = 'overview') {
        this.lighter = new Lighter();
        this.path = new FingerPath();
        this.motion = new WishMotion();
        this.setMode(mode);
    }

    setMode(mode) {
        if (this.mode === mode) return;
        // 保留转动前的拇指回弹参考，半按停顿不能在下一格重复点亮。
        const turning = (this.mode === 'lighting' && mode === 'off') ||
            (this.mode === 'off' && mode === 'lighting');
        const rearm = turning && this.releaseRequired ? this.lighter.rearm : null;
        if (this.mode === 'letters') this.returnFist = this.pose === 'fist';
        if (!['lighting', 'ready', 'off'].includes(mode)) {
            this.releaseRequired = mode === 'admire' && this.returnFist;
            this.returnFist = false;
        }
        this.mode = mode;
        this.reset();
        this.lighter.rearm = rearm;
    }

    reset() {
        this.center = this.lastFrame = null;
        this.candidate = this.pose = null;
        this.samples = this.poseTime = this.candidateTime = 0;
        this.pointStart = this.lastPoint = null;
        this.pathBlocked = -Infinity;
        this.lighter.reset();
        this.path.reset();
        this.motion.reset();
    }

    /** 单手单帧入口。动作切换、长时间间隔和整只手丢失都会取消上个动作。 */
    update(points, time, ratio = 1, rgba = null) {
        if (this.mode === 'off' || !Number.isFinite(time)) return [];
        if (this.lastFrame !== null && time <= this.lastFrame) return [];
        const shape = measure(normalized(points, ratio));
        if (this.lastFrame !== null && time - this.lastFrame > 340) this.reset();
        const dt = time - this.lastFrame;
        this.lastFrame = time;
        if (this.mode === 'wish') return this.motion.update(shape, time, rgba);
        if (!shape) {
            this.reset();
            return [];
        }
        const {pose, pointing} = shape;
        if (['album', 'overview', 'admire'].includes(this.mode)) {
            if (pointing) {
                this.pointStart ??= time;
                this.lastPoint = time;
                this.center = this.candidate = null;
                if (time - this.pointStart > 100) this.pose = null;
                if (time < this.pathBlocked) return [];
                const type = this.path.sample(shape, time, this.mode === 'album');
                if (!type) return [];
                this.pathBlocked = time + 360;
                this.path.reset();
                return [{type}];
            }
            // 指尖仍被跟踪、个别帧中手指弯曲时，短暂保留轨迹并继续冻结视角。
            if (this.lastPoint !== null && time - this.lastPoint < 105 && !pose) return [];
            this.path.reset();
            this.pointStart = null;
            if (this.mode === 'album') return [];
        }
        if (this.mode === 'lighting') {
            const type = this.lighter.sample(shape, time);
            if (type === 'press') this.releaseRequired = true;
            if (type || this.lighter.baseline || this.lighter.up !== null) {
                // 不让点赞或拇指按下的拳形充当退出近景的起手。
                this.pose = this.candidate = null;
                return type ? [{type}] : [];
            }
        }
        const events = [];
        const x = 1 - average(palm, points, 'x');
        const y = average(palm, points, 'y');
        const weight = this.center ? 1 - Math.exp(-dt / 70) : 1;
        const old = this.center ?? {x, y};
        this.center = {x: clamp(old.x + weight * (x - old.x)), y: clamp(old.y + weight * (y - old.y))};
        const event = type => ({
            type, ...this.center, from: this.pose,
            elapsed: this.pose ? time - this.poseTime : 0
        });
        if (!pointing && ['overview', 'admire', 'free', 'gift'].includes(this.mode)) events.push(event('move'));
        if (pose !== this.candidate) {
            this.candidateTime = time;
            this.samples = 0;
            this.candidate = pose;
        }
        this.samples++;
        const delay = pose === 'fist' ? 140 : 100;
        if (pose && pose !== this.pose && this.samples >= 3 && time - this.candidateTime >= delay) {
            if (pose === 'fist' && this.releaseRequired) return events;
            if (pose === 'open' && this.releaseRequired) {
                this.releaseRequired = false;
                if (this.mode === 'admire') {
                    // 返回全景后松手仅解除互锁。第八根点亮后第一次张掌直接写字。
                    this.pose = pose;
                    this.poseTime = time;
                    return events;
                }
            }
            events.push(event(pose));
            this.pose = pose;
            this.poseTime = time;
        }
        return events;
    }
}
