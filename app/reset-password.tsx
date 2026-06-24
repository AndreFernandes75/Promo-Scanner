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

export default function ResetPasswordScreen() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleReset = async () => {
    if (!code.trim() || !email.trim() || !newPassword.trim()) {
      Alert.alert('Erro', 'Por favor preencha todos os campos.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim(), email: email.trim(), newPassword }),
      });
      if (res.ok) {
        Alert.alert('Sucesso', 'Palavra passe alterada com sucesso!', [
          { text: 'OK', onPress: () => router.replace('/login' as any) },
        ]);
      } else {
        Alert.alert('Erro', 'Código inválido ou expirado. Tente novamente.');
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
              <Text style={styles.subtitle}>
                Digite o código recebido no email e{'\n'}digite uma nova palavra passe
              </Text>
            </View>

            {/* Form */}
            <View style={styles.form}>
              {/* Code */}
              <Text style={styles.label}>CÓDIGO RECEBIDO</Text>
              <View style={styles.inputRow}>
                <MaterialIcons name="download" size={20} color="#4CAF50" style={styles.inputIcon} />
                <TextInput
                  id="reset-code"
                  style={styles.input}
                  placeholder="Digite o código Recebido"
                  placeholderTextColor="#999"
                  value={code}
                  onChangeText={setCode}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="number-pad"
                />
              </View>

              {/* Email */}
              <Text style={styles.label}>EMAIL</Text>
              <View style={styles.inputRow}>
                <MaterialIcons name="email" size={20} color="#4CAF50" style={styles.inputIcon} />
                <TextInput
                  id="reset-email"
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

              {/* New Password */}
              <Text style={styles.label}>PALAVRA PASSE</Text>
              <View style={styles.inputRow}>
                <MaterialIcons name="lock" size={20} color="#4CAF50" style={styles.inputIcon} />
                <TextInput
                  id="reset-new-password"
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Digite uma nova Palavra passe"
                  placeholderTextColor="#999"
                  secureTextEntry={!showPassword}
                  value={newPassword}
                  onChangeText={setNewPassword}
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)} id="toggle-reset-password">
                  <MaterialIcons name={showPassword ? 'visibility' : 'visibility-off'} size={20} color="#4CAF50" />
                </TouchableOpacity>
              </View>

              {/* Submit button */}
              <TouchableOpacity
                id="reset-btn"
                style={[styles.resetBtn, loading && { opacity: 0.7 }]}
                onPress={handleReset}
                disabled={loading}>
                <Text style={styles.resetBtnText}>
                  {loading ? 'A registar...' : 'REGISTRAR PALAVRA PASSE'}
                </Text>
              </TouchableOpacity>

              {/* Back to login */}
              <View style={styles.loginRow}>
                <Text style={styles.loginText}>Já te lembras da Palavra Passe?  </Text>
                <TouchableOpacity onPress={() => router.replace('/login' as any)} id="go-login-from-reset">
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
    paddingTop: 70,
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
    fontSize: 16,
    marginTop: 12,
    textAlign: 'center',
    lineHeight: 24,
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
  resetBtn: {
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
  resetBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
    letterSpacing: 1.5,
  },
  loginRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  loginText: { color: '#EEE', fontWeight: '600', fontSize: 13 },
  loginLink: { color: '#6DB33F', fontWeight: '700', fontSize: 13 },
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
