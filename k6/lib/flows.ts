import { check, sleep } from 'k6';
import { joinMatch, getMatchStatus } from './api.ts';
import { parseJson } from './http.ts';
import { timeToMatch, matchSuccess, matchTimeouts } from './metrics.ts';
import type { JoinMatchResponse, MatchStatusResponse } from './types.ts';

const MATCH_TIMEOUT_MS = 10_000;
const POLL_INTERVAL_S = 0.5;

export type FindMatchResult = { matched: boolean; durationMs: number };

// Join matchmaking, then poll the ticket until matched or MATCH_TIMEOUT_MS passes
export function findMatch(token: string): FindMatchResult {
  const joinRes = joinMatch(token);
  const ticketId = parseJson<JoinMatchResponse>(joinRes)?.ticket_id;

  const joinOK = check(joinRes, {
    'join match: status is 200': (r) => r.status === 200,
    'join match: has ticket_id': () => ticketId !== undefined,
  });

  if (!joinOK || !ticketId) {
    // Never got a ticket: counts as a failed match, but not as a timeout
    matchSuccess.add(false);
    return { matched: false, durationMs: 0 };
  }

  const start = Date.now();
  let matched = false;

  while (Date.now() - start < MATCH_TIMEOUT_MS) {
    const statusRes = getMatchStatus(token, ticketId);

    if (statusRes.status !== 200) {
      console.warn(`match status failed | status=${statusRes.status} body=${statusRes.body}`);
      break; // a real error, not a slow queue
    }

    if (parseJson<MatchStatusResponse>(statusRes)?.status === 'matched') {
      matched = true;
      break;
    }

    sleep(POLL_INTERVAL_S);
  }

  const elapsedMs = Date.now() - start;

  matchSuccess.add(matched);
  if (matched) {
    timeToMatch.add(elapsedMs);
  } else {
    matchTimeouts.add(1);
  }

  return { matched, durationMs: elapsedMs };
}
