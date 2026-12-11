import { check, sleep } from 'k6';
import { Options } from 'k6/options';
import type { LoginResponse, InventoryResponse, LogoutResponse } from '../lib/types.ts';
import { DEFAULT_PASSWORD } from '../lib/config.ts';
import { parseJson } from '../lib/http.ts';
import { getInventory, login, logout } from '../lib/api.ts';


export const options: Options = {
    vus: 2,
    duration: '10s',
};

export default function () {

    const username = `player_${__VU}_${__ITER}`;

    // Login
    const loginRes = login(username, DEFAULT_PASSWORD);
    const loginData = parseJson<LoginResponse>(loginRes);


    const loginOK = check(loginRes, {
        'login: status is 200': (r) => r.status === 200,
        'login: body has token': () => (loginData?.token.length ?? 0) > 0,
        'login: player_id matches username': () => loginData?.player_id === username,
    });

    if (!loginOK || !loginData) {
        console.warn(
            `login failed | VU=${__VU} ITER=${__ITER} status=${loginRes.status} body=${loginRes.body}`,
        );
        sleep(1);
        return;
    }

    const token = loginData.token;

    sleep(1);
    
    // Get Inventory
    const inventoryRes = getInventory(token);
    const inventory = parseJson<InventoryResponse>(inventoryRes);

    const inventoryOK = check(inventoryRes, {
        'inventory: status is 200': (r) => r.status === 200,
        'inventory: player_id matches username': () => inventory?.player_id === username,
        'inventory: has starter items': () =>
            ['starter_sword', 'health_potion'].every((item) => inventory?.items.includes(item) ?? false),
    });

    if (!inventoryOK) {
        console.warn(
            `inventory failed | VU=${__VU} ITER=${__ITER} status=${inventoryRes.status} body=${inventoryRes.body}`,
        );
    }

    // Logout
    const logoutRes = logout(token);

    check(logoutRes, {
        'logout: status is 200': (r) => r.status === 200,
        'logout: body status is "logged_out"': (r) => parseJson<LogoutResponse>(r)?.status === 'logged_out',  
    });
    
    sleep(1);
    

}
