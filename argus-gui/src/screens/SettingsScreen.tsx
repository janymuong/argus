import React, { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useAuth } from "../context/AuthContext";
import { changeMyPassword } from "../graphql/auth";
import { colors } from "../theme/tokens";
import { styles } from "./SettingsScreen.styles";

export default function SettingsScreen() {
  const { user, accessToken, logoutLocal } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const submit = async () => {
    if (!accessToken || saving) return;
    setError("");
    setNotice("");
    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("Complete all password fields.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("Choose a new password different from your current password.");
      return;
    }

    setSaving(true);
    try {
      const result = await changeMyPassword(currentPassword, newPassword, accessToken);
      if (!result.success) {
        setError(result.message);
        return;
      }
      setNotice(result.message);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await logoutLocal();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change your password.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <View style={styles.heading}>
        <Text style={styles.eyebrow}>ACCOUNT PREFERENCES</Text>
        <Text style={styles.title}>Settings</Text>
        <Text style={styles.subtitle}>Manage your Argus account and sign-in security.</Text>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Account information</Text>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>USERNAME</Text>
          <Text style={styles.infoValue}>{user?.username ?? "—"}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>EMAIL</Text>
          <Text style={styles.infoValue}>{user?.email || "No email address provided"}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>ACCOUNT TYPE</Text>
          <Text style={styles.infoValue}>{user?.role ?? "—"}</Text>
        </View>
        <Text style={styles.helper}>For account changes that are not available here, contact your Argus administrator.</Text>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Change password</Text>
        <Text style={styles.helper}>Use your current password to set a new one. Changing it signs this account out on all devices.</Text>

        <View style={styles.field}>
          <Text style={styles.label}>CURRENT PASSWORD</Text>
          <TextInput value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} editable={!saving} placeholder="Enter current password" placeholderTextColor={colors.textSecondary} style={styles.input} />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>NEW PASSWORD</Text>
          <TextInput value={newPassword} onChangeText={setNewPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} editable={!saving} placeholder="Enter a new password" placeholderTextColor={colors.textSecondary} style={styles.input} />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>CONFIRM NEW PASSWORD</Text>
          <TextInput value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} editable={!saving} placeholder="Repeat the new password" placeholderTextColor={colors.textSecondary} style={styles.input} onSubmitEditing={() => void submit()} />
        </View>

        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {notice ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}

        <Pressable onPress={() => void submit()} disabled={saving} style={({ pressed }) => [styles.submit, (pressed || saving) && styles.submitPressed]}>
          {saving ? <ActivityIndicator color={colors.textOnPrimary} /> : <Text style={styles.submitText}>Update password</Text>}
        </Pressable>
      </View>
    </ScrollView>
  );
}
