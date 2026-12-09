// For the isolated, single-writer recovery test. Not an app or resume API.
export const partCommitted = (persistedCount, expectedCount) => persistedCount === expectedCount;
