import { api } from './api.js';
import { syncZone } from '../calendar/zone.js';

export interface User {
    id: string;
    username: string;
    displayName: string;
    avatar: string;
}

export const auth: { user: User | null; loaded: boolean } = $state({ user: null, loaded: false });

let inFlight: Promise<void> | null = null;

export async function loadMe(): Promise<void> {
    if (auth.loaded) return;
    if (!inFlight) {
        inFlight = (async () => {
            try {
                const res = await api<{ user: User | null }>('/auth/me');
                auth.user = res.user;
                if (res.user) await syncZone();
            } catch {
                auth.user = null;
            }
            auth.loaded = true;
        })();
    }
    await inFlight;
}

export function loginHref(): string {
    const returnTo = location.hash ? location.hash.slice(1) : '/';
    return `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
}

export async function logout(): Promise<void> {
    try {
        await api('/auth/logout', { method: 'POST' });
    } catch {
        //Logged out on this device either way
    }
    auth.user = null;
}
