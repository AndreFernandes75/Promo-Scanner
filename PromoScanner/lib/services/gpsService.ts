import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from './api';

const GPS_LOGS_KEY = 'offline_gps_logs';

export const requestGpsPermission = async (): Promise<boolean> => {
  try {
    const { status: existingStatus } = await Location.getForegroundPermissionsAsync();
    if (existingStatus === 'granted') {
      return true;
    }
    const { status } = await Location.requestForegroundPermissionsAsync();
    return status === 'granted';
  } catch (e) {
    console.log("Error requesting location permission:", e);
    return false;
  }
};

const getPositionWithFallback = async (): Promise<Location.LocationObject | null> => {
  try {
    const positionPromise = Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 4000)
    );

    const position = await Promise.race([positionPromise, timeoutPromise]);
    if (position) {
      return position;
    }
  } catch (e) {
    console.log("getCurrentPositionAsync failed, trying last known position:", e);
  }

  try {
    return await Location.getLastKnownPositionAsync();
  } catch (e) {
    console.log("getLastKnownPositionAsync failed:", e);
    return null;
  }
};

export const logGpsAction = async (actionType: string) => {
  try {
    let hasPermission = false;
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status === 'granted') {
      hasPermission = true;
    } else {
      hasPermission = await requestGpsPermission();
    }

    if (!hasPermission) {
      return;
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

    // Attempt instant sync in case network is active (Login, Descarregar, Submeter)
    await syncGpsLogs();
  } catch (e) {
    console.log("Error capturing GPS action:", e);
  }
};

export const syncGpsLogs = async () => {
  try {
    const existingLogsStr = await AsyncStorage.getItem(GPS_LOGS_KEY);
    if (!existingLogsStr) return { success: true, count: 0 };

    const logs = JSON.parse(existingLogsStr);
    if (!Array.isArray(logs) || logs.length === 0) return { success: true, count: 0 };

    const res = await apiFetch("/api/cabaz/gps-logs", {
      method: "POST",
      body: JSON.stringify(logs),
    });

    if (res.ok) {
      await AsyncStorage.removeItem(GPS_LOGS_KEY);
      const data = await res.json().catch(() => ({ count: logs.length }));
      return { success: true, count: data.count || logs.length };
    } else {
      return { success: false, error: `Server returned HTTP ${res.status}` };
    }
  } catch (e: any) {
    console.log("Error syncing GPS logs:", e);
    return { success: false, error: e?.message || "Erro de rede ao sincronizar GPS" };
  }
};
