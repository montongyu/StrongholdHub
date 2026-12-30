// A renderer reload may reattach, but must never re-arm a stopped listener
// or request Windows permissions a second time after a failed startup.
export function startupListener(
  automated: boolean,
  active: () => boolean,
  start: (options: { recordVideo: false; continuous: true }) => void,
) {
  let first = true;
  return (enabled: boolean) => {
    if (automated) return false;
    const launch = first;
    first = false;
    if (active()) return true;
    if (!launch || !enabled) return false;
    start({ recordVideo: false, continuous: true });
    return true;
  };
}
