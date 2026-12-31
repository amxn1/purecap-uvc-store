// Lots created before inventory kinds were introduced were all sellable.
export const sellableLots = {
  $or: [{ kind: "sellable" }, { kind: { $exists: false } }],
};
