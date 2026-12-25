/** The highest number a page may give to one of its messages: more than one page can ever send, and safe in every column. */
const MAX_MESSAGE_NO = 1e9;
/** The number of an answer or a hand-in, on both ways in (socket and HTTP): a whole number from 1 on. */
export const validMessageNo = (v) => Number.isInteger(v) && v >= 1 && v <= MAX_MESSAGE_NO;
