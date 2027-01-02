export const DAILY_LIMIT = 30;

export const EDIT_LIMIT = 20;
export const PLAN_ANNOUNCE_LIMIT = 30;

//Each id not already cached costs a REST call to Discord
export const MAX_PARTICIPANTS = 200;
export const PLAN_FULL = `This plan is full. It can hold ${MAX_PARTICIPANTS} people.`;

export const NEEDS_PLANNER = 'You need the planner role to make a plan come round again.';

export const SAVE_LIMIT = 200;

//A Discord id is always digits, so this can never be a real server's
export const NO_GUILD = 'global';
