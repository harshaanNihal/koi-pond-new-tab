// A todo as the page stores it: (id, task = id, done = false, added?). `added` is left out unless given, like a todo saved before the field existed.
export const T = (id, task = id, done = false, added) => ({ id, task, done, ...(added === undefined ? {} : { added }) });

// The store listens for page lifecycle events; node has no page, so give it one that stays quiet.
export const quiet = { win: { addEventListener() {} }, doc: { addEventListener() {} } };

// A todo id factory: id1, id2, ...
export const ids = () => { let n = 0; return () => `id${++n}`; };
