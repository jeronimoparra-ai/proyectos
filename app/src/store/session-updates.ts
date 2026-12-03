// Requests started by an earlier session can finish after logout or an account switch.
let generation = 0;

export function invalidateSessionUpdates() {
  generation += 1;
}

type Update<S> = Partial<S> | ((state: S) => Partial<S>);

export function forCurrentSession<S>(write: (update: Update<S>) => void): (update: Update<S>) => void {
  const started = generation;
  return update => {
    if (started === generation) write(update);
  };
}
