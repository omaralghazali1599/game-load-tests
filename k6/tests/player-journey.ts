import { check, group } from 'k6';
import type { Options } from 'k6/options';
import type {
  AddItemResponse,
  InventoryResponse,
  LoginResponse,
  LogoutResponse,
} from '../lib/types.ts';
import { DEFAULT_PASSWORD } from '../lib/config.ts';
import { parseJson } from '../lib/http.ts';
import { addItem, getInventory, login, logout } from '../lib/api.ts';
import { findMatch } from '../lib/flows.ts';
import { pickWeighted, thinkTime, type WeightedOption } from '../lib/utils.ts';
import { getProfile } from '../lib/profiles.ts';
import { THRESHOLDS } from '../lib/thresholds.ts';

const profile = getProfile();

export const options: Options = {
  scenarios: {
    [profile.name]: profile.scenario,
  },
  thresholds: THRESHOLDS,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

const STARTER_ITEMS = ['starter_sword', 'health_potion'];
const PICKUP_ITEM = 'gold_coin';
const MIN_ACTIONS = 5;
const MAX_ACTIONS = 10;

// Actions

function viewInventory(token: string): void {
  group('View inventory', () => {
    const res = getInventory(token);
    const items = parseJson<InventoryResponse>(res)?.items ?? [];

    check(res, {
      'inventory: status is 200': (r) => r.status === 200,
      'inventory: has starter items': () => STARTER_ITEMS.every((item) => items.includes(item)),
    });
  });
}

function pickUpItem(token: string): void {
  group('Pick up an item', () => {
    const res = addItem(token, PICKUP_ITEM);
    const items = parseJson<AddItemResponse>(res)?.items ?? [];

    check(res, {
      'add item: status is 200': (r) => r.status === 200,
      // Check the result, not just the status
      'add item: gold_coin was added': () => items[items.length - 1] === PICKUP_ITEM,
    });
  });
}

function playMatch(token: string): void {
  group('Find a match', () => {
    const result = findMatch(token);

    check(result, {
      'find match: matched': (r) => r.matched,
    });
  });
}

const ACTIONS: WeightedOption<(token: string) => void>[] = [
  { value: viewInventory, weight: 3 },
  { value: playMatch, weight: 2 },
  { value: pickUpItem, weight: 1 },
];

// Journey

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
    thinkTime();
    return;
  }

  const token = loginData.token;

  try {
    const actionCount = MIN_ACTIONS + Math.floor(Math.random() * (MAX_ACTIONS - MIN_ACTIONS + 1));

    for (let i = 0; i < actionCount; i++) {
      const action = pickWeighted(ACTIONS);
      action(token);
      thinkTime();
    }
  } finally {
    // Always log out, even if an action throws
    const logoutRes = logout(token);

    check(logoutRes, {
      'logout: status is 200': (r) => r.status === 200,
      'logout: body status is "logged_out"': () =>
        parseJson<LogoutResponse>(logoutRes)?.status === 'logged_out',
    });
  }
}
