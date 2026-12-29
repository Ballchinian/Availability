export const SLOP = 10;
export const HOLD_MS = 300;

export interface Cells<K, S> {
    isOn(key: K): boolean;
    set(key: K, on: boolean): void;
    between(a: K, b: K): K[];
    save(): S;
    restore(saved: S): void;
}

export class Press<K, S> {
    phase = $state<'idle' | 'waiting' | 'painting'>('idle');
    anchor: K | null = null;

    #cells: Cells<K, S>;
    #saved: S | undefined;
    #on = true;
    #pointer = -1;
    #first: K | null = null;
    #over: K | null = null;
    #x = 0;
    #y = 0;
    #timer: ReturnType<typeof setTimeout> | undefined;

    constructor(cells: Cells<K, S>) {
        this.#cells = cells;
    }

    down(key: K, e: PointerEvent) {
        if (this.phase !== 'idle' || e.button !== 0) return;
        e.preventDefault();
        //A browser sends every event of a touch to the cell it began on until this lets go
        try {
            (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
        } catch {
            //Nothing to release
        }
        this.#pointer = e.pointerId;
        this.#saved = this.#cells.save();
        if (e.shiftKey && this.anchor !== null) {
            this.#stretch(key);
            this.anchor = key;
            this.phase = 'painting';
            return;
        }
        this.#first = key;
        this.#over = key;
        if (e.pointerType !== 'touch') {
            this.#begin();
            return;
        }
        this.phase = 'waiting';
        this.#x = e.clientX;
        this.#y = e.clientY;
        this.#timer = setTimeout(() => this.#begin(), HOLD_MS);
    }

    enter(key: K) {
        if (this.phase === 'waiting') this.#over = key;
        else if (this.phase === 'painting') this.#cells.set(key, this.#on);
    }

    move = (e: PointerEvent) => {
        if (this.phase !== 'waiting' || e.pointerId !== this.#pointer) return;
        const dx = Math.abs(e.clientX - this.#x);
        const dy = Math.abs(e.clientY - this.#y);
        if (dx > SLOP && dx > dy) this.#begin();
        else if (dy > SLOP) this.#end();
    };

    up = (e: PointerEvent) => {
        if (this.phase === 'idle' || e.pointerId !== this.#pointer) return;
        if (this.phase === 'waiting' && this.#first !== null) {
            this.#cells.set(this.#first, !this.#cells.isOn(this.#first));
            this.anchor = this.#first;
        }
        this.#end();
    };

    cancel = (e: PointerEvent) => {
        if (e.pointerId === this.#pointer) this.revert();
    };

    revert() {
        const painted = this.phase === 'painting';
        if (painted) this.#cells.restore(this.#saved as S);
        this.#end();
        return painted;
    }

    keydown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && this.revert()) e.preventDefault();
    };

    key(key: K, shift: boolean) {
        if (shift && this.anchor !== null) this.#stretch(key);
        else this.#cells.set(key, !this.#cells.isOn(key));
        this.anchor = key;
    }

    //Only a listener that is not passive can stop the page scrolling, and svelte's own ontouchmove is
    stopScroll = (node: HTMLElement) => {
        const still = (e: Event) => {
            if (this.phase === 'painting') e.preventDefault();
        };
        node.addEventListener('touchmove', still, { passive: false });
        node.addEventListener('contextmenu', still);
        return () => {
            node.removeEventListener('touchmove', still);
            node.removeEventListener('contextmenu', still);
            this.#end();
        };
    };

    #begin() {
        if (this.#first === null) return;
        clearTimeout(this.#timer);
        this.phase = 'painting';
        this.#on = !this.#cells.isOn(this.#first);
        this.#cells.set(this.#first, this.#on);
        if (this.#over !== null && this.#over !== this.#first) this.#cells.set(this.#over, this.#on);
        this.anchor = this.#first;
    }

    #stretch(key: K) {
        if (this.anchor === null) return;
        this.#on = this.#cells.isOn(this.anchor);
        for (const k of this.#cells.between(this.anchor, key)) this.#cells.set(k, this.#on);
    }

    #end() {
        clearTimeout(this.#timer);
        this.phase = 'idle';
        this.#pointer = -1;
        this.#first = null;
        this.#saved = undefined;
    }
}

//Depending on the browser a real tap can have detail 0 or an empty pointerType, but never both
export function fromKeyboard(e: MouseEvent) {
    return e.detail === 0 && !(e as PointerEvent).pointerType;
}
