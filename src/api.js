const S = () => window.FinLens.storage;

export async function loadServerState() {
  return S().loadState();
}

export async function saveServerState(state) {
  return S().saveState(state);
}
