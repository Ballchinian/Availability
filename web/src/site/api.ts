import type { Member } from './types.js';

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
    const res = await fetch(`/api${path}`, {
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
        ...options
    });

    const type = res.headers.get('content-type') || '';
    const body = type.includes('application/json') ? await res.json() : await res.text();

    if (!res.ok) {
        const message = (body && body.error) || res.statusText;
        console.error(`${path} failed: ${message}`);
        throw new ApiError(message, res.status);
    }
    return body;
}

export class ApiError extends Error {
    status: number;

    constructor(message: string, status: number) {
        super(message);
        this.status = status;
    }
}

export function isAuthError(err: unknown): boolean {
    return err instanceof ApiError && (err.status === 401 || err.status === 403);
}

export function errorText(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

//A backend older than the site answers 404 here, for the few minutes a deploy takes
export async function planMembers(planId: string, guildId: string): Promise<Member[]> {
    try {
        return (await api<{ members: Member[] }>(`/plans/${planId}/members`)).members;
    } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 404) throw err;
        return (await api<{ members: Member[] }>(`/guilds/${guildId}/members`)).members;
    }
}
