// 原生音频元素只负责用户提供的本地歌曲。预加载不会推进播放位置。
export class BirthdayAudio {
    constructor(track, onChange, onNotice) {
        this.track = track;
        this.onChange = onChange;
        this.onNotice = onNotice;
        this.enabled = true;
        this.hidden = false;
        this.opened = false;
        this.version = 0;
        this.track.loop = false;
    }

    /** 在「开启摄像头」的真实点击中初始化媒体，随后张掌才播放。 */
    prepare() {
        if (!this.opened && this.enabled) this.track.load();
    }

    /** 仅在进入开盒阶段时调用，点击开盒和摄像头张掌走同一个入口。 */
    open() {
        if (this.opened) return;
        this.opened = true;
        this.sync();
    }

    setEnabled(enabled) {
        this.enabled = enabled;
        this.onChange(enabled);
        this.sync();
    }

    setHidden(hidden) {
        this.hidden = hidden;
        this.sync();
    }

    /** 暂停沿用原位置。取消尚在等待的 play 时忽略对应的过期异常。 */
    async sync() {
        const version = ++this.version;
        if (this.hidden || !this.opened || !this.enabled) {
            this.track.pause();
            return;
        }
        if (this.track.ended || !this.track.paused) return;
        try {
            if (this.track.error) this.track.load();
            await this.track.play();
        } catch (error) {
            if (version !== this.version) return;
            this.setEnabled(false);
            this.onNotice(error.name === 'NotAllowedError'
                ? '浏览器暂停了音乐，点左上角的声音按钮即可播放。'
                : '音乐加载失败，点左上角的声音按钮可重试。');
        }
    }

    reset() {
        this.opened = false;
        this.sync();
        this.track.currentTime = 0;
    }
}

