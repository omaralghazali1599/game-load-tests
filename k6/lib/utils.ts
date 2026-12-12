import { sleep } from 'k6';

// A value with a weight: higher weight = picked more often. */
export type WeightedOption<T> = { value: T; weight: number };

// Pause for a random time between min and max seconds, like a real user thinking. */
export function thinkTime(min = 1, max = 3): void {
  sleep(min + Math.random() * (max - min));
}

// Pick one value at random according to its weight (k6's version of Locust's @task(n)). */
export function pickWeighted<T>(options: WeightedOption<T>[]): T {
  const total = options.reduce((sum, option) => sum + option.weight, 0);
  let roll = Math.random() * total;

  for (const option of options) {
    roll -= option.weight;
    if (roll < 0) {
      return option.value;
    }
  }

  // Safety net: only reached through floating-point rounding
  return options[options.length - 1].value;
}
