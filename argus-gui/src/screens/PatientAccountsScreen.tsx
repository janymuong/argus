import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useAuth } from "../context/AuthContext";
import { fetchPatientAccounts, PatientAccount, resetPatientPassword, setPatientActive } from "../graphql/admin";
import { colors } from "../theme/tokens";
import { styles } from "./AdminScreen.styles";

export default function PatientAccountsScreen() {
  const { accessToken } = useAuth();
  const [patients, setPatients] = useState<PatientAccount[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try { setPatients(await fetchPatientAccounts(accessToken, search)); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load patient accounts."); }
    finally { setLoading(false); }
  }, [accessToken, search]);
  useEffect(() => { const handle = setTimeout(() => { void load(); }, 250); return () => clearTimeout(handle); }, [load]);

  const toggle = async (patient: PatientAccount) => {
    if (!accessToken || busyId) return;
    setBusyId(patient.id); setError(""); setNotice("");
    try { const result = await setPatientActive(accessToken, patient.id, !patient.isActive); if (!result.success) setError(result.message); else { setNotice(result.message); await load(); } }
    catch (e) { setError(e instanceof Error ? e.message : "Could not update patient access."); }
    finally { setBusyId(null); }
  };

  const reset = async (patient: PatientAccount) => {
    if (!accessToken || busyId) return;
    if (!newPassword) { setError("Enter a new password."); return; }
    setBusyId(patient.id); setError(""); setNotice("");
    try { const result = await resetPatientPassword(accessToken, patient.id, newPassword); if (!result.success) setError(result.message); else { setNotice(result.message); setPasswordTarget(null); setNewPassword(""); } }
    catch (e) { setError(e instanceof Error ? e.message : "Could not reset the patient password."); }
    finally { setBusyId(null); }
  };

  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <View style={styles.heading}><View><Text style={styles.eyebrow}>ARGUS ADMINISTRATION</Text><Text style={styles.title}>Patient accounts</Text><Text style={styles.subtitle}>Review patient access and assist with account recovery.</Text></View><View style={styles.count}><Text style={styles.countValue}>{patients.filter(p => p.isActive).length}</Text><Text style={styles.countLabel}>ACTIVE IN RESULTS</Text></View></View>
    <View style={styles.listPanel}>
      <View style={styles.listHeading}><View><Text style={styles.panelTitle}>Registered patients</Text><Text style={styles.panelHint}>Up to 200 matching accounts. Search by username or email.</Text></View><Pressable onPress={() => void load()}><Text style={styles.refresh}>Refresh</Text></Pressable></View>
      <TextInput value={search} onChangeText={setSearch} placeholder="Search patient accounts…" placeholderTextColor={colors.textSecondary} autoCapitalize="none" style={styles.input} />
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {notice ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}
      {loading ? <View style={styles.loading}><ActivityIndicator color={colors.primary}/><Text style={styles.panelHint}>Loading accounts…</Text></View> : patients.length === 0 ? <Text style={styles.empty}>No patient accounts found.</Text> : patients.map(patient => <View key={patient.id} style={styles.clinicianRow}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{patient.username.slice(0,1).toUpperCase()}</Text></View>
        <View style={styles.clinicianInfo}><Text style={styles.clinicianName}>{patient.username}</Text><Text style={styles.clinicianEmail}>{patient.email || "No email listed"}</Text></View>
        <View style={[styles.statusTag, patient.isActive ? styles.activeTag : styles.inactiveTag]}><Text style={[styles.statusText, patient.isActive ? styles.activeText : styles.inactiveText]}>{patient.isActive ? "ACTIVE" : "INACTIVE"}</Text></View>
        <Pressable onPress={() => { setPasswordTarget(passwordTarget === patient.id ? null : patient.id); setNewPassword(""); setError(""); }} disabled={busyId !== null} style={[styles.accessButton, styles.activateButton]}><Text style={styles.accessButtonText}>Reset password</Text></Pressable>
        <Pressable onPress={() => void toggle(patient)} disabled={busyId !== null} style={[styles.accessButton, patient.isActive ? styles.deactivateButton : styles.activateButton]}>{busyId === patient.id ? <ActivityIndicator size="small" color={colors.textPrimary}/> : <Text style={styles.accessButtonText}>{patient.isActive ? "Deactivate" : "Reactivate"}</Text>}</Pressable>
        {passwordTarget === patient.id ? <View style={styles.passwordResetRow}><TextInput value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="New strong password" placeholderTextColor={colors.textSecondary} style={styles.resetInput}/><Pressable onPress={() => void reset(patient)} disabled={busyId !== null} style={styles.resetSubmit}>{busyId === patient.id ? <ActivityIndicator size="small" color={colors.textOnPrimary}/> : <Text style={styles.submitText}>Save</Text>}</Pressable><Pressable onPress={() => {setPasswordTarget(null);setNewPassword("");}}><Text style={styles.refresh}>Cancel</Text></Pressable></View> : null}
      </View>)}
    </View>
  </ScrollView>;
}
