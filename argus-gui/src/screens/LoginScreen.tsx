import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";

import Logo from "../components/Logo";
import AppButton from "../components/AppButton";
import { useAuth } from "../context/AuthContext";
import { colors } from "../theme/tokens";
import { loginStyles as styles } from "./LoginScreen.styles";

function LoginArtwork() {
  return (
    <Svg width="100%" height={310} viewBox="0 0 520 360" preserveAspectRatio="xMidYMid meet">
      <Circle cx="260" cy="180" r="148" fill="#10272D" opacity="0.62" />
      <Circle cx="260" cy="180" r="136" fill="none" stroke="#3E9298" strokeWidth="1" opacity="0.18" />
      <Circle cx="260" cy="180" r="112" fill="none" stroke="#5BC0C5" strokeWidth="1" opacity="0.2" strokeDasharray="3 8" />
      <Circle cx="260" cy="180" r="88" fill="none" stroke="#5BC0C5" strokeWidth="1.2" opacity="0.28" />
      <Circle cx="260" cy="180" r="66" fill="#173940" stroke="#4BAAB0" strokeWidth="1.4" opacity="0.95" />
      <Circle cx="260" cy="180" r="49" fill="none" stroke="#8ED4D3" strokeWidth="1" opacity="0.48" />
      <Ellipse cx="260" cy="180" rx="36" ry="47" fill="none" stroke="#5BC0C5" strokeWidth="1.4" opacity="0.7" />
      <Path d="M260 180 C260 151 292 143 310 164 C332 190 309 224 279 225 C240 226 217 192 229 159 C244 119 296 111 329 137 C369 168 365 232 322 259 C274 289 206 267 184 219 C159 164 187 100 241 78 C305 51 384 85 406 149" fill="none" stroke="#54B9BE" strokeWidth="3" strokeLinecap="round" opacity="0.88" />
      <Path d="M260 180 C280 160 302 176 291 197 C278 221 245 210 241 184 C236 149 277 128 309 145 C342 163 341 207 316 230" fill="none" stroke="#E5B36C" strokeWidth="2.5" strokeLinecap="round" />
      <Circle cx="260" cy="180" r="13" fill="#E8A23C" opacity="0.16" />
      <Circle cx="260" cy="180" r="5.5" fill="#E8A23C" />
      <Circle cx="406" cy="149" r="5" fill="#E8A23C" />
      <Circle cx="184" cy="219" r="4" fill="#73C8C9" />
      <Path d="M38 180 H104 M416 180 H482 M260 16 V57 M260 303 V344" stroke="#65BFC2" strokeWidth="1" opacity="0.24" />
      <G opacity="0.8">
        <Circle cx="112" cy="88" r="3" fill="#E8A23C" />
        <Circle cx="414" cy="274" r="3" fill="#5BC0C5" />
        <Circle cx="98" cy="275" r="2" fill="#5BC0C5" />
        <Path d="M112 88 L145 112 M414 274 L390 250 M98 275 L126 255" stroke="#5BC0C5" strokeWidth="1" opacity="0.38" />
      </G>
      <Rect x="18" y="18" width="484" height="324" rx="22" fill="none" stroke="#8ED4D3" strokeWidth="1" opacity="0.08" />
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
              <Text style={styles.visualEyebrow}>A CLEARER VIEW OF RETINAL HEALTH</Text>
              <Text style={styles.visualTitle}>See more. Understand better.</Text>
              <Text style={styles.visualDescription}>AI-assisted retinal screening, thoughtful clinical review, and clearer insight at every step.</Text>
            </View>
            <View style={styles.visualArtwork}><LoginArtwork /></View>
            <View style={styles.featureRow}>
              <View style={styles.featurePill}><Text style={styles.featurePillText}>AI-ASSISTED INSIGHT</Text></View>
              <View style={styles.featurePill}><Text style={styles.featurePillText}>CLINICIAN-LED REVIEW</Text></View>
            </View>
            <View style={styles.visualFooter}>
              <View style={styles.visualStatusDot} />
              <Text style={styles.visualFooterText}>PRIVATE · SECURE · PURPOSE-BUILT</Text>
            </View>
          </View>

          <View style={styles.formPanel}>
            <View style={styles.formCard}>
              <View style={styles.heading}>
                <Text style={styles.formEyebrow}>YOUR ARGUS ACCOUNT</Text>
                <Text style={styles.title}>Welcome back</Text>
                <Text style={styles.subtitle}>Sign in to continue to your account.</Text>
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
            <Text style={styles.footer}>© ARGUS · SECURE ACCESS</Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
