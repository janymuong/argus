import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import Logo from "../components/Logo";
import AppButton from "../components/AppButton";
import { useAuth } from "../context/AuthContext";
import { colors } from "../theme/tokens";
import { loginStyles as styles } from "./LoginScreen.styles";

function BrandMark() {
  return (
    <Svg width={44} height={44} viewBox="0 0 44 44">
      <Circle cx="22" cy="22" r="20" fill="#183036" stroke="#2A9DA6" strokeWidth="1.5" />
      <Path d="M7 22 C13 11 31 11 37 22 C31 33 13 33 7 22 Z" fill="none" stroke="#8ED4D3" strokeWidth="1.8" />
      <Circle cx="22" cy="22" r="7" fill="#2A9DA6" />
      <Circle cx="22" cy="22" r="3" fill="#10191C" />
      <Circle cx="24" cy="20" r="1.2" fill="#FFFFFF" />
    </Svg>
  );
}

function LoginArtwork() {
  return (
    <Svg width="100%" height={280} viewBox="0 0 420 280" preserveAspectRatio="xMidYMid meet">
      <Circle cx="210" cy="140" r="112" fill="none" stroke="#2A9DA6" strokeWidth="1" opacity="0.18" />
      <Circle cx="210" cy="140" r="82" fill="none" stroke="#2A9DA6" strokeWidth="1" opacity="0.28" />
      <Circle cx="210" cy="140" r="54" fill="none" stroke="#5BC0C5" strokeWidth="1.5" opacity="0.45" />
      <Path d="M210 140 C210 108 250 100 269 125 C293 158 257 199 214 190 C156 178 145 113 186 75 C239 26 326 61 335 135 C346 226 248 267 166 238" fill="none" stroke="#43AEB5" strokeWidth="3" strokeLinecap="round" />
      <Path d="M210 140 C225 122 247 137 239 156 C229 180 194 169 190 142 C184 101 238 80 272 105" fill="none" stroke="#E8A23C" strokeWidth="2.5" strokeLinecap="round" />
      <Circle cx="210" cy="140" r="7" fill="#E8A23C" />
      <Circle cx="335" cy="135" r="4" fill="#E8A23C" />
      <Circle cx="166" cy="238" r="4" fill="#5BC0C5" />
      <Path d="M34 140 H91 M329 140 H386 M210 14 V55 M210 225 V266" stroke="#5BC0C5" strokeWidth="1.2" opacity="0.22" />
      <Circle cx="83" cy="65" r="3" fill="#5BC0C5" opacity="0.8" />
      <Circle cx="350" cy="218" r="3" fill="#5BC0C5" opacity="0.8" />
    </Svg>
  );
}

export default function LoginScreen({ navigation }: any) {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    if (!username.trim() || !password) {
      setError("Enter your username and password.");
      return;
    }
    setBusy(true);
    try {
      const result = await login(username.trim(), password);
      if (!result.success) setError(result.message);
    } catch (err: any) {
      setError(err?.message ?? "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.layout}>
          <View style={styles.visualPanel}>
            <View style={styles.visualBrand}><Logo width={164} height={48} /></View>
            <View style={styles.visualCopy}>
              <Text style={styles.visualEyebrow}>RETINAL INTELLIGENCE</Text>
              <Text style={styles.visualTitle}>Clarity for every screening.</Text>
              <Text style={styles.visualDescription}>A focused workspace for retinal assessment, AI-assisted insights, and clinical review.</Text>
            </View>
            <View style={styles.visualArtwork}><LoginArtwork /></View>
            <View style={styles.visualFooter}>
              <View style={styles.visualStatusDot} />
              <Text style={styles.visualFooterText}>SECURE CLINICAL WORKSPACE</Text>
            </View>
          </View>

          <View style={styles.formPanel}>
            <View style={styles.formCard}>
              <View style={styles.formBrand}><BrandMark /></View>
              <View style={styles.heading}>
                <Text style={styles.title}>Sign in</Text>
                <Text style={styles.subtitle}>Use your Argus account to continue.</Text>
              </View>

              <View style={styles.form}>
                <View style={styles.field}>
                  <Text style={styles.label}>USERNAME</Text>
                  <TextInput
                    value={username}
                    onChangeText={(value) => { setUsername(value); if (error) setError(null); }}
                    autoCapitalize="none" autoCorrect={false} autoComplete="username" textContentType="username"
                    returnKeyType="next" style={styles.input} placeholder="Enter your username"
                    placeholderTextColor={colors.textSecondary} editable={!busy}
                  />
                </View>

                <View style={styles.field}>
                  <Text style={styles.label}>PASSWORD</Text>
                  <TextInput
                    value={password}
                    onChangeText={(value) => { setPassword(value); if (error) setError(null); }}
                    secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password"
                    textContentType="password" returnKeyType="done" style={styles.input}
                    placeholder="Enter your password" placeholderTextColor={colors.textSecondary}
                    editable={!busy} onSubmitEditing={submit}
                  />
                </View>

                {error && <View style={styles.error}><Text style={styles.errorText}>{error}</Text></View>}
                <AppButton title={busy ? "Signing in…" : "Continue"} onPress={submit} disabled={busy} />
              </View>

              <View style={styles.registerRow}>
                <Text style={styles.registerText}>New to Argus?</Text>
                <Pressable onPress={() => navigation.navigate("Register")} hitSlop={8}>
                  <Text style={styles.registerLink}>Create a patient account</Text>
                </Pressable>
              </View>
              <Text style={styles.disclaimer}>AI-generated outputs are decision-support information and must be reviewed by a qualified clinician.</Text>
            </View>
            <Text style={styles.footer}>© ARGUS · SECURE CLINICAL ACCESS</Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
