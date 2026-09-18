import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from './api';

const GPS_LOGS_KEY = 'offline_gps_logs';

export const logGpsAction = async (actionType: string) => {
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted') {
      return; // Silently fail if no permission, since this is background tracking
    }

    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    const logEntry = {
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
  } catch (e) {
    console.log("Error capturing GPS:", e);
  }
};

export const syncGpsLogs = async () => {
  try {
    const existingLogsStr = await AsyncStorage.getItem(GPS_LOGS_KEY);
    if (!existingLogsStr) return { success: true, count: 0 };
    
    const logs = JSON.parse(existingLogsStr);
    if (logs.length === 0) return { success: true, count: 0 };

    const res = await apiFetch("/api/cabaz/gps-logs", {
      method: "POST",
      body: JSON.stringify(logs),
    });

    if (res.ok) {
      await AsyncStorage.removeItem(GPS_LOGS_KEY);
      const data = await res.json();
      return { success: true, count: data.count || logs.length };
    } else {
      return { success: false, error: "Server returned non-ok status" };
    }
  } catch (e: any) {
    console.log("Error syncing GPS logs:", e);
    return { success: false, error: e.message };
  }
};
