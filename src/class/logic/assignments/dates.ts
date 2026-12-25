/** Due dates as a date field has them, on this device's clock. */
const pad = (n: number) => String(n).padStart(2, "0");

export const dateOf = (time: number | null) => {
  if (time === null) return "";
  const date = new Date(time);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** Due at the end of that day. Null for no date. */
export const endOf = (day: string): number | null => {
  const found = /^(\d{4})-(\d\d)-(\d\d)$/.exec(day);
  if (!found) return null;
  const time = new Date(Number(found[1]), Number(found[2]) - 1, Number(found[3]), 23, 59, 59).getTime();
  return Number.isFinite(time) && time >= 0 ? time : null;
};
