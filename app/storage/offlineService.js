import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch } from "../services/api";

const PENDING_SYNC_KEY = "pending_sync_collections";
const CACHED_PRODUCTS_PREFIX = "cached_products_";

// Get list of pending collections to upload
export const getPendingCollections = async () => {
  try {
    const data = await AsyncStorage.getItem(PENDING_SYNC_KEY);
    return data ? JSON.parse(data) : {};
  } catch (e) {
    console.error("Error getting pending collections:", e);
    return {};
  }
};

// Save a collection locally (offline-first)
export const saveCollectionLocally = async (item) => {
  try {
    const pending = await getPendingCollections();
    pending[item.id] = {
      ...item,
      recolhido: true,
      dataRecolha: new Date().toISOString(),
    };
    await AsyncStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(pending));
    
    // Also update any cached product lists so the offline UI reflects the collected status immediately
    await updateCachedProductStatus(item.id, true, item);
  } catch (e) {
    console.error("Error saving collection locally:", e);
  }
};

// Sync pending collections to backend
export const syncPendingCollections = async () => {
  try {
    const pending = await getPendingCollections();
    const items = Object.values(pending);
    if (items.length === 0) {
      return { success: true, count: 0 };
    }
    
    const response = await apiFetch("/api/cabaz/bulk", {
      method: "POST",
      body: JSON.stringify(items),
    });
    
    if (response.ok) {
      await AsyncStorage.removeItem(PENDING_SYNC_KEY);
      return { success: true, count: items.length };
    } else {
      throw new Error("Failed to sync to server");
    }
  } catch (e) {
    console.error("Sync error:", e);
    return { success: false, error: e.message };
  }
};

// Cache downloaded products for a store/week
export const cacheProducts = async (semana, insignia, loja, products) => {
  try {
    const key = `${CACHED_PRODUCTS_PREFIX}${semana}_${insignia}_${loja}`;
    await AsyncStorage.setItem(key, JSON.stringify(products));
  } catch (e) {
    console.error("Error caching products:", e);
  }
};

// Get cached products for offline use
export const getCachedProducts = async (semana, insignia, loja) => {
  try {
    const key = `${CACHED_PRODUCTS_PREFIX}${semana}_${insignia}_${loja}`;
    const data = await AsyncStorage.getItem(key);
    return data ? JSON.parse(data) : null;
  } catch (e) {
    console.error("Error getting cached products:", e);
    return null;
  }
};

// Helper to update status in cache
const updateCachedProductStatus = async (id, recolhido, details) => {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const productKeys = keys.filter(k => k.startsWith(CACHED_PRODUCTS_PREFIX));
    for (const key of productKeys) {
      const dataStr = await AsyncStorage.getItem(key);
      if (dataStr) {
        const products = JSON.parse(dataStr);
        let updated = false;
        const newProducts = products.map(p => {
          if (Number(p.id) === Number(id)) {
            updated = true;
            return {
              ...p,
              ...details,
              recolhido: recolhido
            };
          }
          return p;
        });
        if (updated) {
          await AsyncStorage.setItem(key, JSON.stringify(newProducts));
        }
      }
    }
  } catch (e) {
    console.error("Error updating cached status:", e);
  }
};

const PENDING_SHOPPING_LIVRE_KEY = "pending_sync_shopping_livre";
const SHOPPING_LIVRE_COLLECTIONS_KEY = "shopping_livre_collections";

// Get active local Shopping Livre collections
export const getShoppingLivreLocally = async () => {
  try {
    const data = await AsyncStorage.getItem(SHOPPING_LIVRE_COLLECTIONS_KEY);
    return data ? JSON.parse(data) : [];
  } catch (e) {
    console.error("Error getting local shopping livre collections:", e);
    return [];
  }
};

// Save a Shopping Livre collection locally
export const saveShoppingLivreLocally = async (item) => {
  try {
    // 1. Update active local list
    const currentList = await getShoppingLivreLocally();
    currentList.unshift(item); // Add newest first
    await AsyncStorage.setItem(SHOPPING_LIVRE_COLLECTIONS_KEY, JSON.stringify(currentList));

    // 2. Add to pending sync list
    const pendingData = await AsyncStorage.getItem(PENDING_SHOPPING_LIVRE_KEY);
    const pending = pendingData ? JSON.parse(pendingData) : [];
    pending.push(item);
    await AsyncStorage.setItem(PENDING_SHOPPING_LIVRE_KEY, JSON.stringify(pending));
  } catch (e) {
    console.error("Error saving shopping livre collection locally:", e);
  }
};

// Clear active local Shopping Livre session
export const clearShoppingLivreLocally = async () => {
  try {
    await AsyncStorage.removeItem(SHOPPING_LIVRE_COLLECTIONS_KEY);
    await AsyncStorage.removeItem(PENDING_SHOPPING_LIVRE_KEY);
  } catch (e) {
    console.error("Error clearing local shopping livre collections:", e);
  }
};

// Get pending sync collections for Shopping Livre
export const getPendingShoppingLivre = async () => {
  try {
    const data = await AsyncStorage.getItem(PENDING_SHOPPING_LIVRE_KEY);
    return data ? JSON.parse(data) : [];
  } catch (e) {
    console.error("Error getting pending shopping livre:", e);
    return [];
  }
};

// Sync pending Shopping Livre collections
export const syncPendingShoppingLivre = async () => {
  try {
    const items = await getPendingShoppingLivre();
    if (items.length === 0) {
      return { success: true, count: 0 };
    }

    const response = await apiFetch("/api/shopping-livre/bulk", {
      method: "POST",
      body: JSON.stringify(items),
    });

    if (response.ok) {
      await AsyncStorage.removeItem(PENDING_SHOPPING_LIVRE_KEY);
      return { success: true, count: items.length };
    } else {
      throw new Error("Failed to sync Shopping Livre collections to server");
    }
  } catch (e) {
    console.error("Shopping Livre sync error:", e);
    return { success: false, error: e.message };
  }
};

// Update weekly progress stats cache in AsyncStorage directly
export const updateWeeklyStatsCache = async (semana, wasCollectedBefore, isCollectedNow) => {
  try {
    const cacheKey = `home_stats_${semana}`;
    const cachedStatsStr = await AsyncStorage.getItem(cacheKey);
    if (cachedStatsStr) {
      const stats = JSON.parse(cachedStatsStr);
      if (!wasCollectedBefore && isCollectedNow) {
        stats.collected = Math.min(stats.total, stats.collected + 1);
      } else if (wasCollectedBefore && !isCollectedNow) {
        stats.collected = Math.max(0, stats.collected - 1);
      }
      await AsyncStorage.setItem(cacheKey, JSON.stringify(stats));
    }
  } catch (e) {
    console.error("Error updating weekly stats cache:", e);
  }
};

// Increment total and collected stats for a newly added product
export const updateWeeklyStatsCacheForNew = async (semana) => {
  try {
    const cacheKey = `home_stats_${semana}`;
    const cachedStatsStr = await AsyncStorage.getItem(cacheKey);
    if (cachedStatsStr) {
      const stats = JSON.parse(cachedStatsStr);
      stats.total += 1;
      stats.collected += 1;
      await AsyncStorage.setItem(cacheKey, JSON.stringify(stats));
    }
  } catch (e) {
    console.error("Error updating weekly stats cache for new product:", e);
  }
};
