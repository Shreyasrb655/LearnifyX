/**
 * The moment in whole seconds, rounded DOWN, for a DATETIME column. TiDB and MySQL round a fraction, so
 * 10:00:00.900 would be stored as 10:00:01, in the future; MariaDB on the laptop cuts it off instead.
 */
export const secondsDown = (date = new Date()) => new Date(Math.floor(date.getTime() / 1000) * 1000);
