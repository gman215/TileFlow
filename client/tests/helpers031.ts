/** What a plan looks like after the trip through JSON (undefined keys gone). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const planToJSON = (plan: unknown): any => JSON.parse(JSON.stringify(plan));
