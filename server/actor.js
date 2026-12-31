// Who did it, for the record. An admin acting as someone on the team ("Act as") is always named, with that person:
// "admin@example.com as person@example.com".
export const actor = (user) => (user?.viewedBy ? `${user.viewedBy} as ${user.email}` : user?.email);

// A request filed while acting as someone stays under that person's email (the reply goes there), so its note carries the admin's name.
export const signed = (user, note) => (user?.viewedBy ? [note, `[${actor(user)}]`].filter(Boolean).join(' ') : note);
