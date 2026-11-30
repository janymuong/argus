import React, { useEffect, useMemo, useState } from "react";
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import * as ImagePicker from "expo-image-picker";

import { useAuth } from "../context/AuthContext";
import {
  fetchPatients,
  PatientOption,
  PredictResponse,
  PredictionError,
  PredictionResult,
  runPrediction,
} from "../graphql/predict";
import { screeningStyles as styles } from "./ScreeningScreen.styles";

type EyeSelection = "Left" | "Right";
type WorkspaceTab = "summary" | "details";

type ScreeningScreenProps = {
  initialPatient?: PatientOption | null;
};

export default function ScreeningScreen({
  initialPatient = null,
}: ScreeningScreenProps) {
  const { user, accessToken } = useAuth();
  const { width } = useWindowDimensions();
  const compact = width < 900;

  const [leftImageUri, setLeftImageUri] = useState<string | null>(null);
  const [rightImageUri, setRightImageUri] = useState<string | null>(null);
  const [activeEye, setActiveEye] = useState<EyeSelection>("Right");
  const [result, setResult] = useState<PredictResponse | null>(null);
  const [resultEye, setResultEye] = useState<EyeSelection | null>(null);
  const [loading, setLoading] = useState(false);
  const [patients, setPatients] = useState<PatientOption[]>(
    initialPatient ? [initialPatient] : [],
  );
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(
    initialPatient?.id ?? null,
  );
  const [patientSearch, setPatientSearch] = useState("");
  const [patientsLoading, setPatientsLoading] = useState(false);
  const [patientsError, setPatientsError] = useState<string | null>(null);
  const [patientPickerOpen, setPatientPickerOpen] = useState(!initialPatient);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("summary");

  const sessionId = useMemo(() => {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    return `ARG-${suffix}`;
  }, []);

  const activeImageUri = activeEye === "Right" ? rightImageUri : leftImageUri;
  const selectedPatient = patients.find((patient) => patient.id === selectedPatientId) ?? null;
  const filteredPatients = patients.filter((patient) => {
    const term = patientSearch.trim().toLowerCase();
    return !term || patient.username.toLowerCase().includes(term) || patient.email.toLowerCase().includes(term);
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!accessToken || user?.role !== "CLINICIAN") return;
      setPatientsLoading(true);
      setPatientsError(null);
      try {
        const loaded = await fetchPatients(accessToken);
        if (active) {
          setPatients(
            initialPatient && !loaded.some((patient) => patient.id === initialPatient.id)
              ? [initialPatient, ...loaded]
              : loaded,
          );
        }
      } catch (error: any) {
        if (active) setPatientsError(error?.message ?? "Could not load patients.");
      } finally {
        if (active) setPatientsLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [accessToken, user?.role, initialPatient]);

  useEffect(() => {
    if (!initialPatient) return;
    setSelectedPatientId(initialPatient.id);
    setPatients((current) => current.some((p) => p.id === initialPatient.id) ? current : [initialPatient, ...current]);
    setPatientSearch("");
    setPatientPickerOpen(false);
    setLeftImageUri(null);
    setRightImageUri(null);
    setResult(null);
    setResultEye(null);
  }, [initialPatient]);

  const setActiveImage = (uri: string | null) => {
    if (activeEye === "Right") setRightImageUri(uri);
    else setLeftImageUri(uri);
    setResult(null);
    setResultEye(null);
  };

  const chooseGalleryImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      alert("Permission to access photos is required.");
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
    if (!picked.canceled && picked.assets.length > 0) setActiveImage(picked.assets[0].uri);
  };

  const captureImage = async () => {
    if (Platform.OS === "web") {
      alert("Camera capture is not available in the browser yet.");
      return;
    }
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      alert("Camera permission is required.");
      return;
    }
    const captured = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 });
    if (!captured.canceled && captured.assets.length > 0) setActiveImage(captured.assets[0].uri);
  };

  const analyze = async () => {
    if (!activeImageUri || loading) return;
    if (!selectedPatientId) {
      setResult({ __typename: "PredictionError", message: "Select a patient before running the screening." });
      setResultEye(activeEye);
      setActiveTab("summary");
      return;
    }
    if (!accessToken) {
      setResult({ __typename: "PredictionError", message: "Your session has expired. Please sign in again." });
      setResultEye(activeEye);
      setActiveTab("summary");
      return;
    }

    setLoading(true);
    setResult(null);
    setResultEye(activeEye);
    try {
      const response = await runPrediction(activeImageUri, accessToken, selectedPatientId);
      setResult(response);
      setActiveTab("summary");
    } catch (error: any) {
      setResult({ __typename: "PredictionError", message: error?.message ?? "Request failed." });
      setResultEye(activeEye);
      setActiveTab("summary");
    } finally {
      setLoading(false);
    }
  };

  const resetCurrentImage = () => setActiveImage(null);

  if (user?.role !== "CLINICIAN") {
    return (
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.patientNotice}>
          <Text style={styles.eyebrow}>ARGUS</Text>
          <Text style={styles.patientNoticeTitle}>Your retinal screening starts with your clinician</Text>
          <Text style={styles.bodyText}>Argus helps clinicians review retinal images and provides decision-support information for professional assessment.</Text>
          <Text style={styles.disclaimer}>Predictions are decision-support outputs and are not a substitute for professional clinical judgment.</Text>
        </View>
      </ScrollView>
    );
  }

  const renderEyePanel = (eye: EyeSelection, uri: string | null) => {
    const active = activeEye === eye;
    return (
      <Pressable
        key={eye}
        onPress={() => setActiveEye(eye)}
        style={[styles.eyePanel, active && styles.eyePanelActive]}
      >
        <View style={styles.eyePanelHeader}>
          <View>
            <Text style={styles.eyePanelTitle}>{eye === "Right" ? "Right eye (OD)" : "Left eye (OS)"}</Text>
            <Text style={styles.eyePanelSubtitle}>{active ? "ACTIVE IMAGE" : "SELECT TO WORK ON THIS EYE"}</Text>
          </View>
          <Text style={[styles.eyePanelState, uri && styles.eyePanelStateReady]}>{uri ? "IMAGE ADDED" : "NO IMAGE"}</Text>
        </View>
        <View style={styles.imageViewport}>
          {uri ? (
            <Image source={{ uri }} style={styles.fundusImage} resizeMode="contain" />
          ) : (
            <View style={styles.imagePlaceholder}>
              <View style={styles.placeholderMark}><Text style={styles.placeholderMarkText}>+</Text></View>
              <Text style={styles.placeholderTitle}>No image selected</Text>
              <Text style={styles.placeholderCopy}>Choose this eye, then add a retinal fundus image.</Text>
            </View>
          )}
        </View>
        <Text style={styles.eyePanelFooter}>{uri ? "Image ready for review" : "Awaiting image"}</Text>
      </Pressable>
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
      <View style={styles.screenHeader}>
        <View>
          <Text style={styles.eyebrow}>CLINICAL WORKSPACE</Text>
          <Text style={styles.screenTitle}>Screening</Text>
          <Text style={styles.screenSubtitle}>Retinal image assessment</Text>
        </View>
        <View style={styles.sessionPill}><Text style={styles.sessionPillText}>{sessionId}</Text></View>
      </View>

      <View style={styles.patientBar}>
        <View style={styles.patientBarMain}>
          <Text style={styles.patientBarLabel}>PATIENT</Text>
          <Text style={styles.patientBarName}>{selectedPatient?.username ?? "No patient selected"}</Text>
          <Text style={styles.patientBarEmail}>{selectedPatient?.email ?? "Select a patient to associate this screening"}</Text>
        </View>
        <Pressable style={styles.secondaryButton} onPress={() => setPatientPickerOpen((open) => !open)} disabled={loading}>
          <Text style={styles.secondaryButtonText}>{selectedPatient ? "Change patient" : "Select patient"}</Text>
        </Pressable>
      </View>

      {patientPickerOpen && (
        <View style={styles.patientPicker}>
          <TextInput
            value={patientSearch}
            onChangeText={setPatientSearch}
            placeholder="Search by username or email"
            placeholderTextColor="#829194"
            style={styles.patientSearchInput}
            autoCapitalize="none"
            editable={!loading}
          />
          {patientsLoading ? <Text style={styles.helperText}>Loading patients…</Text>
            : patientsError ? <Text style={styles.errorText}>{patientsError}</Text>
            : filteredPatients.length === 0 ? <Text style={styles.helperText}>No matching patient accounts.</Text>
            : filteredPatients.slice(0, 8).map((patient) => (
              <Pressable key={patient.id} style={styles.patientOption} onPress={() => {
                setSelectedPatientId(patient.id);
                setPatientPickerOpen(false);
                setPatientSearch("");
                setResult(null);
                setResultEye(null);
              }}>
                <View style={styles.patientOptionTextWrap}>
                  <Text style={styles.patientOptionName}>{patient.username}</Text>
                  <Text style={styles.patientOptionEmail}>{patient.email || "No email provided"}</Text>
                </View>
                <Text style={styles.patientOptionAction}>SELECT</Text>
              </Pressable>
            ))}
        </View>
      )}

      <View style={[styles.workspace, compact && styles.workspaceCompact]}>
        <View style={[styles.toolRail, compact && styles.toolRailCompact]}>
          <Text style={styles.toolRailLabel}>IMAGE TOOLS</Text>
          <Pressable style={[styles.toolButton, compact && styles.toolButtonCompact]} onPress={chooseGalleryImage} disabled={loading}>
            <Text style={styles.toolButtonGlyph}>＋</Text><Text style={styles.toolButtonText}>Select</Text>
          </Pressable>
          {Platform.OS !== "web" && (
            <Pressable style={[styles.toolButton, compact && styles.toolButtonCompact]} onPress={captureImage} disabled={loading}>
              <Text style={styles.toolButtonGlyph}>◉</Text><Text style={styles.toolButtonText}>Capture</Text>
            </Pressable>
          )}
          <Pressable style={[styles.toolButton, compact && styles.toolButtonCompact, !activeImageUri && styles.toolButtonDisabled]} onPress={resetCurrentImage} disabled={!activeImageUri || loading}>
            <Text style={styles.toolButtonGlyph}>×</Text><Text style={styles.toolButtonText}>Clear</Text>
          </Pressable>
          <View style={styles.toolDivider} />
          <Text style={styles.activeEyeLabel}>{activeEye.toUpperCase()}</Text>
        </View>

        <View style={[styles.eyePanels, compact && styles.eyePanelsCompact]}>
          {renderEyePanel("Right", rightImageUri)}
          {renderEyePanel("Left", leftImageUri)}
        </View>
      </View>

      <View style={styles.actionBar}>
        <View style={styles.actionBarCopy}>
          <Text style={styles.actionBarTitle}>{activeImageUri ? `${activeEye} eye image selected` : `Select an image for the ${activeEye.toLowerCase()} eye`}</Text>
          <Text style={styles.actionBarHint}>Each screening analyzes one eye image at a time.</Text>
        </View>
        <Pressable style={[styles.primaryButton, (!activeImageUri || !selectedPatientId || loading) && styles.primaryButtonDisabled]} onPress={analyze} disabled={!activeImageUri || !selectedPatientId || loading}>
          <Text style={styles.primaryButtonText}>{loading ? "Analyzing…" : "Run screening"}</Text>
        </Pressable>
      </View>

      {loading && <View style={styles.processingBar}><View style={styles.processingDot} /><Text style={styles.helperText}>Analyzing the {activeEye.toLowerCase()} eye image…</Text></View>}

      <View style={styles.detailCard}>
        <View style={styles.tabBar}>
          <Pressable onPress={() => setActiveTab("summary")} style={[styles.tab, activeTab === "summary" && styles.tabActive]}>
            <Text style={[styles.tabText, activeTab === "summary" && styles.tabTextActive]}>Analysis summary</Text>
          </Pressable>
          <Pressable onPress={() => setActiveTab("details")} style={[styles.tab, activeTab === "details" && styles.tabActive]}>
            <Text style={[styles.tabText, activeTab === "details" && styles.tabTextActive]}>Image details</Text>
          </Pressable>
        </View>

        {activeTab === "summary" ? (
          <View style={styles.tabContent}>
            {result && resultEye ? (
              <>
                {result.__typename === "PredictionResult" ? (
                  <>
                    <View style={styles.resultHeader}>
                      <View>
                        <Text style={styles.resultEyebrow}>SCREENING RESULT · {resultEye.toUpperCase()} EYE</Text>
                        <Text style={styles.resultClass}>{(result as PredictionResult).predictedClass}</Text>
                        <Text style={styles.resultMeta}>Record #{(result as PredictionResult).screeningRecordId} · {selectedPatient?.username ?? "Patient"}</Text>
                      </View>
                      <View style={styles.confidenceBlock}>
                        <Text style={styles.confidenceValue}>{(((result as PredictionResult).confidence) * 100).toFixed(1)}%</Text>
                        <Text style={styles.confidenceLabel}>CONFIDENCE</Text>
                      </View>
                    </View>
                    <Text style={styles.probabilityHeading}>Probability breakdown</Text>
                    {(result as PredictionResult).allProbabilities.map((item) => (
                      <View key={item.label} style={styles.probabilityRow}>
                        <Text style={styles.probabilityName}>{item.label}</Text>
                        <View style={styles.probabilityTrack}><View style={[styles.probabilityFill, { width: `${Math.max(0, Math.min(100, item.probability * 100))}%` }]} /></View>
                        <Text style={styles.probabilityValue}>{(item.probability * 100).toFixed(1)}%</Text>
                      </View>
                    ))}
                    <Text style={styles.disclaimer}>Decision-support output only. Review the image and relevant clinical information before making a clinical decision.</Text>
                  </>
                ) : (
                  <View style={styles.errorPanel}>
                    <Text style={styles.errorTitle}>Screening could not be completed</Text>
                    <Text style={styles.errorText}>{(result as PredictionError).message}</Text>
                    <Pressable onPress={analyze} disabled={!activeImageUri || loading} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Try again</Text></Pressable>
                  </View>
                )}
              </>
            ) : (
              <View style={styles.emptySummary}>
                <Text style={styles.emptySummaryTitle}>Analysis summary</Text>
                <Text style={styles.helperText}>The screening result and original model probability breakdown will appear here after analysis.</Text>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.tabContent}>
            <View style={styles.detailGrid}>
              <View style={styles.detailItem}><Text style={styles.detailLabel}>PATIENT</Text><Text style={styles.detailValue}>{selectedPatient?.username ?? "Not selected"}</Text></View>
              <View style={styles.detailItem}><Text style={styles.detailLabel}>RIGHT EYE</Text><Text style={styles.detailValue}>{rightImageUri ? "Image selected" : "No image"}</Text></View>
              <View style={styles.detailItem}><Text style={styles.detailLabel}>LEFT EYE</Text><Text style={styles.detailValue}>{leftImageUri ? "Image selected" : "No image"}</Text></View>
              <View style={styles.detailItem}><Text style={styles.detailLabel}>ACTIVE EYE</Text><Text style={styles.detailValue}>{activeEye}</Text></View>
            </View>
          </View>
        )}
      </View>
      <Text style={styles.footerDisclaimer}>Argus supports clinical review; it does not replace professional judgment.</Text>
    </ScrollView>
  );
}
