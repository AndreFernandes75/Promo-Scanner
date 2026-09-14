import { API_BASE_URL_LOCAL } from "@/lib/config/config";
import { removeToken } from "@/lib/storage/authService";
import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  Platform,
  Alert,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import AsyncStorage from '@react-native-async-storage/async-storage';

const API_BASE = API_BASE_URL_LOCAL;

export default function ProfileScreen() {
  const router = useRouter();
  const [name, setName] = useState('Andre');
  const [email, setEmail] = useState('andre.fernandes@levelsource.pt');
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    try {
      const storedName = await AsyncStorage.getItem('user_name');
      if (storedName) {
        setName(storedName);
      }
    } catch (err) {
      console.log('Error loading profile:', err);
    }
  };

  const handleSave = async () => {
    if (!name.trim() || !email.trim()) {
      Alert.alert('Erro', 'Preencha todos os campos.');
      return;
    }
    setSaving(true);
    try {
      await fetch(`${API_BASE}/api/user/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: name.trim(), email: email.trim() }),
      });
      await AsyncStorage.setItem('user_name', name.trim());
      Alert.alert('Sucesso', 'Perfil atualizado com sucesso!');
    } catch {
      await AsyncStorage.setItem('user_name', name.trim());
      Alert.alert('Sucesso', 'Perfil atualizado (modo offline).');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Terminar Sessão', 'Tem a certeza que quer sair?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Sair',
        style: 'destructive',
        onPress: async () => {
          try {
            await removeToken();
            await AsyncStorage.multiRemove([
              'user_name',
              'selected_semana',
              'selected_insignia',
              'selected_store',
              'cached_user_info',
              'logged_in_username'
            ]);
          } catch (e) {}
          router.replace('/login' as any);
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Green Header */}
      <View style={styles.header}>
        <TouchableOpacity id="profile-menu-btn" onPress={() => {}} style={styles.menuBtn}>
          <MaterialIcons name="menu" size={28} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Promo Scanner</Text>
        <TouchableOpacity id="logout-btn" onPress={handleLogout} style={styles.logoutBtn}>
          <MaterialIcons name="logout" size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Title bar */}
        <View style={styles.titleBar}>
          <Text style={styles.titleBarText}>PERFIL</Text>
        </View>

        {/* Avatar */}
        <View style={styles.avatarContainer}>
          <View style={styles.avatar}>
            <MaterialIcons name="person" size={64} color="#AAAAAA" />
          </View>
          <TouchableOpacity id="change-avatar-btn" style={styles.editAvatarBtn}>
            <MaterialIcons name="camera-alt" size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Fields */}
        <View style={styles.form}>
          <Text style={styles.label}>NOME DE UTILIZADOR</Text>
          <View style={styles.inputContainer}>
            <TextInput
              id="profile-name"
              style={styles.input}
              value={name}
              onChangeText={setName}
              autoCorrect={false}
            />
          </View>

          <Text style={styles.label}>Email</Text>
          <View style={styles.inputContainer}>
            <TextInput
              id="profile-email"
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          {/* Save button */}
          <TouchableOpacity
            id="save-profile-btn"
            style={[styles.saveBtn, saving && { opacity: 0.7 }]}
            onPress={handleSave}
            disabled={saving}>
            <Text style={styles.saveBtnText}>{saving ? 'A guardar...' : 'GUARDAR'}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    backgroundColor: '#4A7C2F',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  menuBtn: { padding: 2 },
  headerTitle: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 22,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
    fontWeight: '600',
    marginLeft: 12,
  },
  logoutBtn: { padding: 4 },
  content: { paddingBottom: 40 },
  titleBar: {
    backgroundColor: '#2D5A1B',
    paddingVertical: 18,
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 8,
  },
  titleBarText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
    letterSpacing: 2,
  },
  avatarContainer: {
    alignItems: 'center',
    marginTop: 28,
    marginBottom: 12,
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#E0E0E0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  editAvatarBtn: {
    position: 'absolute',
    bottom: 0,
    right: '35%',
    backgroundColor: '#4A7C2F',
    borderRadius: 12,
    padding: 4,
  },
  form: { paddingHorizontal: 24, marginTop: 16 },
  label: {
    color: '#555',
    fontWeight: '700',
    fontSize: 13,
    letterSpacing: 0.5,
    marginTop: 18,
    marginBottom: 8,
  },
  inputContainer: {
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 8,
    backgroundColor: '#FAFAFA',
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  input: {
    fontSize: 15,
    color: '#333',
  },
  saveBtn: {
    backgroundColor: '#6DB33F',
    borderRadius: 8,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 32,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 2,
  },
});
