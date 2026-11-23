export const uid = () => Math.random().toString(36).slice(2, 9);
export const DAY = 86400000;
export const dayOffset = (off) => new Date(Date.now() + off * DAY).toISOString().slice(0, 10);
export const today = () => new Date().toISOString().slice(0, 10);
