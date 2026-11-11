import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from './api';

const GPS_LOGS_KEY = 'offline_gps_logs';
const HAS_STARTED_KEY = 'has_started_collection_gps';

let lastGpsLogTime = 0;
let periodicIntervalId: any = null;

const GPS_PERMISSION_ASKED_KEY = 'gps_permission_already_requested';

export const requestGpsPermission = async (): Promise<boolean> => {
  try {
    const { status: existingStatus, canAskAgain } = await Location.getForegroundPermissionsAsync();
    if (existingStatus === 'granted') {
      return true;
    }
    if (!canAskAgain) {
      return false;
    }
    const { status } = await Location.requestForegroundPermissionsAsync();
    return status === 'granted';
  } catch (e) {
    console.log("Error requesting location permission:", e);
    return false;
  }
};

const getPositionWithFallback = async (): Promise<Location.LocationObject | null> => {
  // 1. Fast cache: if we have a recent last known position (< 15 min), return immediately
  try {
    const lastKnown = await Location.getLastKnownPositionAsync();
    if (lastKnown && lastKnown.timestamp && Date.now() - lastKnown.timestamp < 15 * 60 * 1000) {
      return lastKnown;
    }
  } catch (_e) {}

  // 2. Try Balanced accuracy (up to 5s)
  try {
    const positionPromise = Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 5000)
    );
    const position = await Promise.race([positionPromise, timeoutPromise]);
    if (position) {
      return position;
    }
  } catch (e) {
    console.log("Balanced accuracy position failed:", e);
  }

  // 3. Indoor fallback: Low accuracy (uses cell tower/Wi-Fi, up to 3s)
  try {
    const lowAccuracyPromise = Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Low,
    });
    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 3000)
    );
    const lowPos = await Promise.race([lowAccuracyPromise, timeoutPromise]);
    if (lowPos) {
      return lowPos;
    }
  } catch (_e) {}

  // 4. Final fallback: whatever last known position is stored on device
  try {
    return await Location.getLastKnownPositionAsync();
  } catch (e) {
    console.log("getLastKnownPositionAsync fallback failed:", e);
    return null;
  }
};

export const logGpsAction = async (actionType: string) => {
  try {
    let { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted') {
      if (actionType === 'LOGIN') {
        const granted = await requestGpsPermission();
        if (!granted) return;
      } else {
        return;
      }
    }

    const location = await getPositionWithFallback();
    if (!location || !location.coords) {
      return;
    }

    const username = (await AsyncStorage.getItem("logged_in_username")) || "desconhecido";

    const logEntry = {
      username,
      action_type: actionType,
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: location.coords.accuracy,
      recorded_at: new Date().toISOString(),
    };

    const existingLogsStr = await AsyncStorage.getItem(GPS_LOGS_KEY);
    const existingLogs = existingLogsStr ? JSON.parse(existingLogsStr) : [];
    existingLogs.push(logEntry);
    await AsyncStorage.setItem(GPS_LOGS_KEY, JSON.stringify(existingLogs));

    lastGpsLogTime = Date.now();

    // Non-blocking background sync attempt
    syncGpsLogs().catch((err) => console.log("Background sync ignored:", err));
  } catch (e) {
    console.log("Error capturing GPS action:", e);
  }
};

/**
 * Chamado ao gravar um artigo recolhido (formScan / newProduct).
 * - Se for o 1.º artigo da recolha: regista INICIO_RECOLHA em background.
 * - Se já passaram >= 5 minutos desde o último log: regista EM_RECOLHA em background.
 * - Caso contrário: retorna de imediato (0ms, zero impacto na UI/leitor).
 */
export const recordArticleCollectionGps = async () => {
  try {
    const hasStarted = await AsyncStorage.getItem(HAS_STARTED_KEY);
    if (!hasStarted) {
      await AsyncStorage.setItem(HAS_STARTED_KEY, "true");
      logGpsAction("INICIO_RECOLHA").catch(() => {});
      return;
    }

    const now = Date.now();
    const minIntervalMs = 5 * 60 * 1000; // 5 minutos
    if (now - lastGpsLogTime >= minIntervalMs) {
      logGpsAction("EM_RECOLHA").catch(() => {});
    }
  } catch (e) {
    console.log("Error in recordArticleCollectionGps:", e);
  }
};

/**
 * Inicia temporizador periódico discreto a cada 5 minutos em segundo plano
 * enquanto o shopper está na lista de produtos a recolher.
 * Regista também a primeira posição de imediato em background.
 */
export const startPeriodicCollectionTracking = (intervalMinutes: number = 5) => {
  if (periodicIntervalId) {
    return;
  }
  // Immediate snapshot when entering the collection list
  logGpsAction("EM_RECOLHA").catch(() => {});

  const intervalMs = intervalMinutes * 60 * 1000;
  periodicIntervalId = setInterval(() => {
    const now = Date.now();
    if (now - lastGpsLogTime >= intervalMs) {
      logGpsAction("EM_RECOLHA").catch(() => {});
    }
  }, intervalMs);
};

/**
 * Pára o temporizador periódico.
 */
export const stopPeriodicCollectionTracking = () => {
  if (periodicIntervalId) {
    clearInterval(periodicIntervalId);
    periodicIntervalId = null;
  }
};

/**
 * Reinicia o estado de sessão de recolha (ao selecionar nova loja ou ao submeter).
 */
export const resetCollectionSessionGps = async () => {
  stopPeriodicCollectionTracking();
  try {
    await AsyncStorage.removeItem(HAS_STARTED_KEY);
  } catch (e) {
    console.log("Error resetting collection session GPS:", e);
  }
};

export const syncGpsLogs = async () => {
  try {
    const existingLogsStr = await AsyncStorage.getItem(GPS_LOGS_KEY);
    if (!existingLogsStr) return { success: true, count: 0 };

    const logs = JSON.parse(existingLogsStr);
    if (!Array.isArray(logs) || logs.length === 0) return { success: true, count: 0 };

    let res: any;
    try {
      res = await apiFetch("/api/cabaz/gps-logs", {
        method: "POST",
        body: JSON.stringify(logs),
        timeout: 15000,
        retries: 2,
      });
    } catch (_firstErr) {
      // Fallback endpoint in case /api/cabaz is unavailable
      res = await apiFetch("/auth/gps-logs", {
        method: "POST",
        body: JSON.stringify(logs),
        timeout: 15000,
        retries: 1,
      });
    }

    if (res && res.ok) {
      await AsyncStorage.removeItem(GPS_LOGS_KEY);
      const data = await res.json().catch(() => ({ count: logs.length }));
      return { success: true, count: data.count || logs.length };
    } else {
      return { success: false, error: `Server returned HTTP ${res?.status || "error"}` };
    }
  } catch (e: any) {
    console.log("Error syncing GPS logs:", e);
    return { success: false, error: e?.message || "Erro de rede ao sincronizar GPS" };
  }
};
