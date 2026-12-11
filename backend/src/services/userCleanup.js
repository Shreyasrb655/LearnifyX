// Decision 5 (11 Dec 2026): rows that point at a user without a foreign key (so no ON DELETE CASCADE)
// go with the user: the last saved knowledge state and the device-lock log. Every place that deletes
// users (admin delete, seed resets, test scripts) calls this in the same breath as DELETE FROM users.
export async function deleteUserSideRows(db, userIds) {
  const ids = [...new Set((userIds ?? []).map(Number))].filter((id) => Number.isInteger(id) && id > 0);
  if (!ids.length) return;
  // kt_state_cache ids <= 0 are the teacher's cohort caches, never a user: only positive ids are touched.
  await db.query('DELETE FROM kt_state_cache WHERE user_id IN (?)', [ids]);
  await db.query('DELETE FROM device_lock_events WHERE user_id IN (?)', [ids]);
}
