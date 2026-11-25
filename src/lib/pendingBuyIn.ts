// A buy-in typed just before tapping Start is saved first: Start waits for this.
let pending: Promise<void> = Promise.resolve();

export const trackBuyInSave = (save: Promise<void>) => {
  pending = save;
  return save;
};

export const buyInSaved = () => pending;
