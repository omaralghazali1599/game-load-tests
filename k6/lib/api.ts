import http from 'k6/http';
import { BASE_URL } from './config.ts';
import { authHeaders } from './http.ts';

// GET /health: server status, active sessions, open tickets
export function getHealth() {
    return http.get(`${BASE_URL}/health`, {
        tags: { name: 'health' },
    });
}


// POST /login: login with username and password, returns token
export function login(username: string, password: string) {
    return http.post(`${BASE_URL}/login`, JSON.stringify({ username, password }), {
        headers: { 'Content-Type': 'application/json' },
        tags: { name: 'login' },
    });
}

// GET /inventory: get player inventory, requires auth token
export function getInventory(token: string) {
    return http.get(`${BASE_URL}/inventory`, {
        headers: authHeaders(token),
        tags: { name: 'inventory' },
    });
}

// POST /logout: logout, requires auth token
export function logout(token: string) {
    return http.post(`${BASE_URL}/logout`, null, {
        headers: authHeaders(token),
        tags: { name: 'logout' },
    });
}

// POST /inventory/items: add item to inventory, requires auth token
export function addItem(token: string, name: string) {
    return http.post(`${BASE_URL}/inventory/items`, JSON.stringify({ name }), {
        headers: {
            ...authHeaders(token),
            'Content-Type': 'application/json',
        },
        tags: { name: 'add_item' },
    });
}

// POST /matchmaking/join: join a match, requires auth token
export function joinMatch(token: string) {
    return http.post(`${BASE_URL}/matchmaking/join`, null, {
        headers: authHeaders(token),
        tags: { name: 'join_match' },
    });
}

// GET /matchmaking/status/{ticket_id}: get match status, requires auth token
export function getMatchStatus(token: string, ticketId: string) {
    return http.get(`${BASE_URL}/matchmaking/status/${ticketId}`, {
        headers: authHeaders(token),
        tags: { name: 'match_status' },
    });
}