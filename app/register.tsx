import { getResolvedBaseUrl } from "@/app/config/config";
import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  StatusBar,
  Alert,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

const BG = require('../assets/images/login_bg.png');

const API_BASE = getResolvedBaseUrl();

export default function RegisterScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (!name.trim() || !email.trim() || !password.trim() || !confirmPassword.trim()) {
      Alert.alert('Erro', 'Por favor preencha todos os campos.');
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert('Erro', 'As palavras passe não coincidem.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: name.trim(), email: email.trim(), password }),
      });
      if (res.ok) {
        Alert.alert('Sucesso', 'Conta criada com sucesso!', [
          { text: 'OK', onPress: () => (router.replace as any)('/login') },
        ]);
      } else {
        Alert.alert('Erro', 'Não foi possível criar a conta. Tente novamente.');
      }
    } catch {
      Alert.alert('Erro', 'Sem ligação ao servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <ImageBackground source={BG} style={styles.bg} resizeMode="cover">
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {/* Logo / Branding */}
            <View style={styles.brandingBlock}>
              <Text style={styles.brandPingo}>pingo doce</Text>
              <Text style={styles.brandPromo}>Promo Scanner</Text>
              <Text style={styles.subtitle}>Crie um novo utilizador</Text>
            </View>

            {/* Form */}
            <View style={styles.form}>
              {/* Nome */}
              <Text style={styles.label}>NOME</Text>
              <View style={styles.inputRow}>
                <MaterialIcons name="person" size={20} color="#4CAF50" style={styles.inputIcon} />
                <TextInput
                  id="register-name"
                  style={styles.input}
                  placeholder="Digite o seu Utilizador"
                  placeholderTextColor="#999"
                  value={name}
                  onChangeText={setName}
                  autoCorrect={false}
                />
              </View>

              {/* Email */}
              <Text style={styles.label}>EMAIL</Text>
              <View style={styles.inputRow}>
                <MaterialIcons name="email" size={20} color="#4CAF50" style={styles.inputIcon} />
                <TextInput
                  id="register-email"
                  style={styles.input}
                  placeholder="Digite o seu Email"
                  placeholderTextColor="#999"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              {/* Password */}
              <Text style={styles.label}>PALAVRA PASSE</Text>
              <View style={styles.inputRow}>
                <MaterialIcons name="lock" size={20} color="#4CAF50" style={styles.inputIcon} />
                <TextInput
                  id="register-password"
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Digite a sua Palavra passe"
                  placeholderTextColor="#999"
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)} id="toggle-reg-password">
                  <MaterialIcons name={showPassword ? 'visibility' : 'visibility-off'} size={20} color="#4CAF50" />
                </TouchableOpacity>
              </View>

              {/* Confirm Password */}
              <Text style={styles.label}>CONFIRMAR PALAVRA PASSE</Text>
              <View style={styles.inputRow}>
                <MaterialIcons name="lock" size={20} color="#4CAF50" style={styles.inputIcon} />
                <TextInput
                  id="register-confirm-password"
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Confirme a sua Palavra passe"
                  placeholderTextColor="#999"
                  secureTextEntry={!showConfirm}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                />
                <TouchableOpacity onPress={() => setShowConfirm(!showConfirm)} id="toggle-reg-confirm">
                  <MaterialIcons name={showConfirm ? 'visibility' : 'visibility-off'} size={20} color="#4CAF50" />
                </TouchableOpacity>
              </View>

              {/* Register button */}
              <TouchableOpacity
                id="register-btn"
                style={[styles.registerBtn, loading && { opacity: 0.7 }]}
                onPress={handleRegister}
                disabled={loading}>
                <Text style={styles.registerBtnText}>{loading ? 'A registar...' : 'REGISTRAR'}</Text>
              </TouchableOpacity>

              {/* Already have account */}
              <View style={styles.loginRow}>
                <Text style={styles.loginText}>Já tem uma conta?  </Text>
                <TouchableOpacity onPress={() => router.replace('/login' as any)} id="go-login">
                  <Text style={styles.loginLink}>Iniciar Sessão</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Footer */}
            <View style={styles.footer}>
              <Text style={styles.footerText}>POWERED BY</Text>
              <View style={styles.footerBadge}>
                <Text style={styles.footerBadgeText}>LS</Text>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </ImageBackground>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  bg: { flex: 1, width: '100%', height: '100%' },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingTop: 80,
    paddingBottom: 30,
  },
  brandingBlock: {
    alignItems: 'center',
    marginBottom: 24,
  },
  brandPingo: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 44,
    fontStyle: 'italic',
    color: '#FFFFFF',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 4,
  },
  brandPromo: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 26,
    fontStyle: 'italic',
    color: '#FFFFFF',
    marginTop: -6,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 3,
    borderBottomWidth: 2,
    borderBottomColor: '#FFFFFF',
    paddingBottom: 4,
  },
  subtitle: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 18,
    marginTop: 12,
    textAlign: 'center',
  },
  form: { width: '100%' },
  label: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
    letterSpacing: 1,
    marginBottom: 6,
    marginTop: 14,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 14,
    marginBottom: 4,
  },
  inputIcon: { marginRight: 10 },
  input: {
    flex: 1,
    fontSize: 14,
    color: '#333',
  },
  registerBtn: {
    backgroundColor: '#6DB33F',
    borderRadius: 8,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },
  registerBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: 2,
  },
  loginRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loginText: { color: '#EEE', fontWeight: '600', fontSize: 14 },
  loginLink: { color: '#6DB33F', fontWeight: '700', fontSize: 14 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginTop: 30,
    gap: 8,
  },
  footerText: { color: '#CCC', fontSize: 11, letterSpacing: 1 },
  footerBadge: {
    backgroundColor: '#1565C0',
    borderRadius: 4,
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  footerBadgeText: { color: '#FFF', fontWeight: '900', fontSize: 12 },
});
