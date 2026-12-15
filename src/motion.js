// 只在已授权的许愿近景内取样。图像不落盘、无上传，离开后丢弃上一帧。
export const WIDTH = 64;
export const HEIGHT = 48;
const count = WIDTH * HEIGHT;
const MAX_INTERVAL = 300;
const WAVE_INTERVAL = 160;
const WAVE_DISTANCE = .215;
const MOVEMENT_FLOOR = .068;
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

/**
 * 比较局部连续变化，剔除单像素噪声、自动曝光和镜头整体移动。
 * 仅保存一幅 64 × 48 的灰度参考。返回运动强度与画面中的运动中心。
 */
function comparePixels(current, previous) {
    const histogram = new Uint16Array(511);
    for (let i = 0; i < count; i++) histogram[255 + current[i] - previous[i]]++;
    let middle = 0, sum = 0;
    while ((sum += histogram[middle]) < count / 2) middle++;
    const exposure = middle - 255;
    if (Math.abs(exposure) > 16) return null;
    const mask = new Int8Array(count);
    let total = 0;
    for (let i = 0; i < count; i++) {
        const d = current[i] - previous[i] - exposure;
        if (Math.abs(d) < 16) continue;
        mask[i] = Math.sign(d);
        total++;
    }
    if (total < 18 || total > count * 0.32) return null;
    let x = 0, y = 0, light = 0, dark = 0, brightX = 0, brightY = 0;
    for (let row = 1; row < HEIGHT - 1; row++) {
        for (let col = 1; col < WIDTH - 1; col++) {
            const i = row * WIDTH + col;
            if (!mask[i]) continue;
            const adjacent = Math.abs(mask[i - 1]) + Math.abs(mask[i + 1])
                + Math.abs(mask[i - WIDTH]) + Math.abs(mask[i + WIDTH]);
            if (adjacent < 2) continue;
            if (mask[i] > 0) {
                light++;
                brightX += col;
                brightY += row;
            } else dark++;
            x += col;
            y += row;
        }
    }
    const area = light + dark;
    if (area < 16 || area < total * 0.46) return null;
    const edge = x / area < 5 || x / area > WIDTH - 5 || y / area < 4 || y / area > HEIGHT - 4;
    // 单色块从边缘进入或突然出现，不将入镜本身当成一次扇风。
    if (edge || Math.min(light, dark) < area * 0.06) return null;
    // 快速往返时，前后两次运动中心可能相同，亮、暗区域的相对位置仍会反转。
    return {
        x: x / area, y: y / area, area,
        dx: (x - brightX) / dark - brightX / light,
        dy: brightY / light - (y - brightY) / dark
    };
}

/** 分开看掌心及五根手指，支持转腕、缩放、任意方向平移和局部摆指。 */
function displacements(base, current) {
    const size = clamp((base.size + current.size) / 2, 0.075, 0.32);
    const groups = [[0, 5, 9, 13, 17], [2,3,4], [6,7,8], [10,11,12], [14,15,16], [18,19,20]];
    return groups.map(ids => {
        let x = 0, y = 0, z = 0;
        for (const id of ids) {
            const a = base.hand[id], b = current.hand[id];
            x += a.x - b.x;
            y += b.y - a.y;
            z += (a.z - b.z) * 0.62;
        }
        const amount = Math.hypot(x, y, z) / (size * ids.length);
        const direction = Math.sign(Math.abs(x) > 0.004 ? x : y || z);
        return {x, y, z, amount, direction};
    });
}

export class WishMotion {
    constructor() { this.reset(); }

    reset() {
        this.start = this.anchor = this.pending = null;
        this.previous = this.patch = null;
        this.lastHand = this.lastPixels = this.lastSignal = this.entered = -Infinity;
        this.score = 0;
        this.stroke = this.stillSince = null;
        this.lastWave = -Infinity;
    }

    /** 关键点丢失时仍对比相邻视频帧，累积局部运动，拒绝单次入镜或画面跳变。 */
    pixels(rgba, time) {
        if (!rgba || rgba.length !== count * 4 || time - this.lastPixels < 32) return null;
        const gray = new Uint8Array(count);
        for (let j = 0; j < count; j++) {
            const i = j * 4;
            gray[j] = (rgba[i] + 2 * rgba[i + 1] + rgba[i + 2]) >> 2;
        }
        const patch = this.previous && time - this.lastPixels < MAX_INTERVAL
            ? comparePixels(gray, this.previous) : null;
        this.previous = gray;
        this.lastPixels = time;
        return patch;
    }

    /** 同一组关节要在相邻帧中保持位移，单帧跳点不累计。 */
    landmarks(shape, time) {
        if (!this.anchor || time - this.anchor.time > 360 && !this.pending) {
            this.anchor = {...shape, time};
            this.pending = null;
            return [];
        }
        const movements = displacements(this.anchor, shape);
        const peak = movements.reduce((a, b) => a.amount > b.amount ? a : b);
        if (peak.amount < MOVEMENT_FLOOR || peak.amount > 2.15) {
            this.pending = null;
            if (peak.amount < MOVEMENT_FLOOR) this.still(time);
            if (peak.amount < 0.035 || peak.amount > 2.15) this.anchor = {...shape, time};
            return [];
        }
        this.stillSince = null;
        if (this.pending) {
            const prev = this.pending;
            const current = movements[prev.index];
            if (prev.x * current.x + prev.y * current.y + prev.z * current.z > 0 &&
                current.amount > MOVEMENT_FLOOR && time - prev.time >= 24) {
                this.pending = null;
                this.anchor = {...shape, time};
                return this.wind(current, current.amount, time);
            }
            if (time - prev.time < 24) return [];
        }
        this.pending = {...peak, index: movements.indexOf(peak), time};
        return [{type: 'wind', value: peak.direction * 0.38}];
    }

    /** 回到静止状态后，允许下一次朝相同方向挥动。 */
    still(time) {
        this.stillSince ??= time;
        if (time - this.stillSince >= 90) this.stroke = null;
    }

    /** 每个单程只熄一根。连续扇动时，明显换向也算一次新的动作。 */
    wind({x, y, z = 0, direction}, amount, time) {
        this.stillSince = null;
        if (time - this.lastWave < WAVE_INTERVAL) return [];
        const length = Math.hypot(x, y, z) || 1;
        if (this.stroke) {
            const prev = this.stroke;
            const cosine = (prev.x * x + prev.y * y + prev.z * z) / length;
            if (cosine > -.20) return [];
            this.stroke = null;
        }
        const dt = time - this.lastSignal;
        this.score = dt > 430 ? 0 : this.score * Math.exp(-dt / 670);
        this.score += amount;
        this.lastSignal = time;
        const events = [{type: 'wind', value: direction * clamp(0.35 + this.score * 1.6, 0.35, 1)}];
        if (this.score >= WAVE_DISTANCE) {
            this.stroke = {x: x / length, y: y / length, z: z / length};
            this.lastWave = time;
            this.score = 0;
            events.push({type: 'wave'});
        }
        return events;
    }

    /**
     * 先等近景和入镜动作稳定。可靠关键点优先，否则使用低分辨率局部帧差。
     * 关键点和局部画面共享同一个动作状态，避免识别来源切换时重复灭烛。
     */
    update(shape, time, rgba) {
        this.start ??= time;
        const patch = this.pixels(rgba, time);
        if (shape) {
            if (time - this.lastHand > 250) {
                this.entered = time;
                this.score = 0;
                this.pending = this.anchor = null;
            }
            this.lastHand = time;
        }
        // 仅进近景时过滤上个张掌动作，连续扇动不再重复等待这段时间。
        if (time - this.start < 430 || time - this.entered < 120) return [];
        if (shape) {
            this.patch = null;
            return this.landmarks(shape, time);
        }
        if (time - this.lastHand < 80) return [];
        if (!patch) {
            if (this.lastPixels === time || time - this.lastPixels > MAX_INTERVAL) this.still(time);
            return [];
        }
        this.stillSince = null;
        const last = this.patch;
        this.patch = {...patch, time};
        if (!last || time - last.time > MAX_INTERVAL || Math.hypot(patch.x - last.x, patch.y - last.y) > 26) {
            return [{type: 'wind', value: 0.34}];
        }
        let x = last.x - patch.x, y = patch.y - last.y;
        if (Math.hypot(x, y) < 0.5) {
            x = patch.dx;
            y = patch.dy;
        }
        const direction = Math.sign(x || y) || 1;
        // 低帧率时，一次快挥可能只留下两段位移。两帧都存在足够大的
        // 正负亮度变化且质心移动明确时，计入第一段，避免强制等待第三段。
        const travelled = Math.hypot(last.x - patch.x, last.y - patch.y);
        const clearSweep = travelled >= 3 && Math.min(last.area,patch.area) >= 28 &&
            last.area + patch.area >= 126;
        const effort = clearSweep ? .32 : clamp(patch.area / 240, .075, .25);
        return this.wind({x, y, direction}, effort, time);
    }
}
