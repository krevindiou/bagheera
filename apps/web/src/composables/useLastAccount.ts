import { ref } from 'vue';

const STORAGE_KEY = 'bagheera.lastAccountId';

/**
 * The account whose operations the member last looked at, on this browser:
 * where "Operations" in the bar opens. Read again by each caller.
 */
export function useLastAccount() {
  const lastAccountId = ref<string | null>(null);
  try {
    lastAccountId.value = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Blocked storage.
  }
  function remember(id: string) {
    lastAccountId.value = id;
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // Storage blocked — the choice just won't survive a reload.
    }
  }
  return { lastAccountId, remember };
}
