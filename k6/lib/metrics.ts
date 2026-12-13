import { Counter, Trend, Rate } from 'k6/metrics';

// Created in init code (top level), once per VU
export const timeToMatch = new Trend('time_to_match', true);
export const matchTimeouts = new Counter('match_timeouts');
export const matchSuccess = new Rate('match_success');
