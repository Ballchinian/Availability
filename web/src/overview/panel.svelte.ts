import { errorText } from '../site/api.js';
import { refocus } from '../site/focus.js';

export class Panel {
    open = $state(false);
    busy = $state(false);
    msg = $state('');
    failed = $state(false);

    #opener: HTMLElement | null = null;

    opener = (el: HTMLElement) => {
        this.#opener = el;
        return () => {
            if (this.#opener === el) this.#opener = null;
        };
    };

    show() {
        this.open = true;
        this.msg = '';
        this.failed = false;
    }

    close() {
        this.open = false;
        refocus(() => this.#opener);
    }

    reject(msg: string) {
        this.msg = msg;
        this.failed = true;
    }

    async run(action: () => Promise<string | void>) {
        const from = document.activeElement as HTMLElement | null;
        this.msg = '';
        this.failed = false;
        this.busy = true;
        try {
            const said = await action();
            if (said) this.msg = said;
        } catch (err) {
            this.msg = errorText(err);
            this.failed = true;
        }
        this.busy = false;
        refocus(() => (from instanceof HTMLElement && from !== document.body && from.isConnected ? from : this.#opener));
    }
}
