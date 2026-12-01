// Who "came back": a customer with a visit in the period who either joined before it, or had already visited at least 8
// hours before that visit (another visit, not a few stamps at once). So a business that opened this month still sees
// the customers who came again. `e` is the visit event and `c` its customer in the query; `start` the period's start.

/** Visits: a stamp, a reward, a purchase or use of balance. */
export const VISIT_KINDS = "('stamp', 'redeem', 'earn', 'spend', 'visit')";

export function cameBackSql(start: string): string {
  return `(c.created < ${start} OR EXISTS (SELECT 1 FROM events p WHERE p.customer = e.customer AND p.kind IN ${VISIT_KINDS}
    AND p.created < strftime('%Y-%m-%dT%H:%M:%fZ', e.created, '-8 hours')))`;
}
