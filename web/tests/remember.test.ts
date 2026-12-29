import { describe, it, expect, vi, afterEach } from 'vitest';
import { recallMiss, rememberMiss } from '../src/site/remember.js';

//Node has no localStorage, the same as a browser with it turned off
const withStorage = (start: Record<string, string> = {}) => {
    const store = new Map(Object.entries(start));
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v)
    });
    return store;
};

afterEach(() => vi.unstubAllGlobals());

describe('recallMiss', () => {
    it('hands back what was last put down', () => {
        withStorage();
        rememberMiss('p1', 3);
        expect(recallMiss('p1', 9)).toBe(3);
    });

    it('keeps one plan out of what another plan answers', () => {
        withStorage();
        rememberMiss('p1', 3);
        rememberMiss('p2', 1);
        expect(recallMiss('p1', 9)).toBe(3);
        expect(recallMiss('p2', 9)).toBe(1);
    });

    it('comes back no higher than the plan now allows', () => {
        withStorage();
        rememberMiss('p1', 5);
        expect(recallMiss('p1', 2)).toBe(2);
        expect(recallMiss('p1', 0)).toBe(0);
    });

    it('reads nought from a plan nobody has touched, and from junk', () => {
        withStorage({ 'miss:p2': 'two', 'miss:p3': '-4' });
        expect(recallMiss('p1', 9)).toBe(0);
        expect(recallMiss('p2', 9)).toBe(0);
        expect(recallMiss('p3', 9)).toBe(0);
    });

    it('forgets rather than throwing when there is no storage to read', () => {
        expect(() => rememberMiss('p1', 3)).not.toThrow();
        expect(recallMiss('p1', 9)).toBe(0);
    });
});
