    import http from 'k6/http';
    import { check, sleep } from 'k6';
    import { Options } from 'k6/options';

    type LoginResponse = {
    token: string;
    player_id: string;
    };

    type InventoryResponse = {
        player_id: string;
        items: string[];
    };

    type LogoutResponse = {
        status: string;
    };

    const BASE_URL = __ENV.BASE_URL || 'http://localhost:8000';


    export const options: Options = {
        vus: 2,
        duration: '10s',
    };

    export default function () {

        const username = `player_${__VU}_${__ITER}`;
        // Login
        const loginRes = http.post(`${BASE_URL}/login`, JSON.stringify({ username, password: 'PW' }), {
            headers: { 'Content-Type': 'application/json' },
            tags: { name: 'login' },
        });

        const loginOK = check(loginRes, {
            'login: status is 200': (r) => r.status === 200,
            'login: body has token': (r) => r.status === 200 && (r.json() as unknown as LoginResponse).token.length > 0,
            'login: player_id matches username': (r) => r.status === 200 && (r.json() as unknown as LoginResponse).player_id === username,
        });

        if (!loginOK) {
            console.warn(
                `login failed | VU=${__VU} ITER=${__ITER} status=${loginRes.status} body=${loginRes.body}`,
            );
            sleep(1);
            return;
        }

        const token = (loginRes.json() as unknown as LoginResponse).token;

        sleep(1);
        
        // Get Inventory

        const inventoryRes = http.get(`${BASE_URL}/inventory`,
            {
                headers: {'Authorization': token},
                tags: { name: 'inventory' },
            }
        );

        const inventoryOK = check( inventoryRes, {
            'inventory: status code is 200': (r) => r.status === 200,
            'inventory: player_id matches username': (r) => r.status === 200 && (r.json() as unknown as InventoryResponse).player_id === username,
            'inventory: has starter items': (r) => r.status === 200 && 
            ['starter_sword', 'health_potion'].every((item) => 
            (r.json() as unknown as InventoryResponse).items.includes(item)), 
        });

        if (!inventoryOK) {
            console.warn(
                `inventory failed | VU=${__VU} ITER=${__ITER} status=${inventoryRes.status} body=${inventoryRes.body}`,
            );
        }

        // Logout
        const logoutRes = http.post(`${BASE_URL}/logout`, null, {
            headers: { 'Authorization': token },
            tags: { name: 'logout' },
        });

        check(logoutRes, {
            'logout: status is 200': (r) => r.status === 200,
            'logout: body status is "logged_out"': (r) => r.status === 200 && (r.json() as unknown as LogoutResponse).status === 'logged_out',  
        });
        
        sleep(1);
        

    }
