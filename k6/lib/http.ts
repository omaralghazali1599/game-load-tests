import type { Response } from 'k6/http';

export function authHeaders(token: string): { Authorization: string } {
    return { Authorization: token };
}

// Returns the body as T, or null if the request failed (not 2xx) or the body isn't valid JSON.
export function parseJson<T>(res: Response): T | null {
    if (res.status < 200 || res.status >= 300) {
        return null;
    }
    try {
        return res.json() as unknown as T;
    } catch {
        return null;
    }
}
