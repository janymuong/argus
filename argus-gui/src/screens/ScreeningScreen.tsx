import React, { useEffect, useRef, useState } from "react";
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
  cancelScreeningSession,
  fetchIncompleteScreeningSessions,
  IncompleteScreeningSession,
  PatientOption,
  PredictResponse,
  PredictionError,
  PredictionResult,
  runPrediction,
} from "../graphql/predict";
import { screeningStyles as styles } from "./ScreeningScreen.styles";

type EyeSelection = "Left" | "Right";
type WorkspaceTab = "summary" | "details";

// UUID-shaped request identifier; uniqueness, not secrecy.
function createScreeningRequestKey(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    return (char === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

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
  const [rightResult, setRightResult] = useState<PredictResponse | null>(null);
  const [leftResult, setLeftResult] = useState<PredictResponse | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = useState<"IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "EXPIRED" | null>(null);
  const [screeningRequestKey, setScreeningRequestKey] = useState<string | null>(null);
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
  const [incompleteSessions, setIncompleteSessions] = useState<IncompleteScreeningSession[]>([]);
  const [incompleteLoading, setIncompleteLoading] = useState(false);
  const [incompleteError, setIncompleteError] = useState<string | null>(null);
  const [cancellingSessionId, setCancellingSessionId] = useState<string | null>(null);
  const galleryPickerOpenRef = useRef(false);
  const eyeClickRef = useRef<{ eye: EyeSelection; timestamp: number } | null>(null);

  const activeImageUri = activeEye === "Right" ? rightImageUri : leftImageUri;
  const activeResult = activeEye === "Right" ? rightResult : leftResult;
  const selectedPatient = patients.find((patient) => patient.id === selectedPatientId) ?? null;
  const screeningComplete = (!rightImageUri || rightResult?.__typename === "PredictionResult") && (!leftImageUri || leftResult?.__typename === "PredictionResult");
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
    let active = true;
    const loadIncomplete = async () => {
      if (!accessToken || user?.role !== "CLINICIAN") return;
      setIncompleteLoading(true);
      setIncompleteError(null);
      try {
        const sessions = await fetchIncompleteScreeningSessions(accessToken);
        if (active) setIncompleteSessions(sessions);
      } catch (error: any) {
        if (active) setIncompleteError(error?.message ?? "Could not load incomplete screenings.");
      } finally {
        if (active) setIncompleteLoading(false);
      }
    };
    loadIncomplete();
    return () => { active = false; };
  }, [accessToken, user?.role, sessionId, rightResult?.__typename, leftResult?.__typename]);

  useEffect(() => {
    if (!initialPatient) return;
    setSelectedPatientId(initialPatient.id);
    setPatients((current) => current.some((p) => p.id === initialPatient.id) ? current : [initialPatient, ...current]);
    setPatientSearch("");
    setPatientPickerOpen(false);
    setLeftImageUri(null);
    setRightImageUri(null);
    setRightResult(null);
    setLeftResult(null);
    setSessionId(null);
    setSessionStatus(null);
    setScreeningRequestKey(null);
  }, [initialPatient]);

  const setActiveImage = (uri: string | null, targetEye: EyeSelection = activeEye) => {
    const currentEyeResult = targetEye === "Right" ? rightResult : leftResult;
    if (sessionStatus === "CANCELLED" || sessionStatus === "EXPIRED") {
      setRightResult(null);
      setLeftResult(null);
      setSessionId(null);
      setSessionStatus(null);
      setScreeningRequestKey(null);
    } else if (currentEyeResult?.__typename === "PredictionResult") {
      // Replacing an eye that already has a persisted result starts a new
      // encounter, so old and new images are never mixed in one session.
      setRightResult(null);
      setLeftResult(null);
      setSessionId(null);
      setSessionStatus(null);
      setScreeningRequestKey(null);
    } else if (targetEye === "Right") {
      setRightResult(null);
    } else {
      setLeftResult(null);
    }
    if (targetEye === "Right") setRightImageUri(uri);
    else setLeftImageUri(uri);
  };

  const handleEyePanelPress = (eye: EyeSelection) => {
    // a normal click only changes the active eye; a second click on the same
    // panel within the double-click window opens the picker for that eye.
    const now = Date.now();
    const previousClick = eyeClickRef.current;
    setActiveEye(eye);

    if (previousClick && previousClick.eye === eye && now - previousClick.timestamp <= 350) {
      eyeClickRef.current = null;
      void chooseGalleryImage(eye);
      return;
    }

    eyeClickRef.current = { eye, timestamp: now };
  };

  const chooseGalleryImage = async (targetEye: EyeSelection = activeEye) => {
    // a rapid double click/tap should open the native picker only once.
    if (galleryPickerOpenRef.current || loading) return;
    galleryPickerOpenRef.current = true;
    setActiveEye(targetEye);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        alert("Permission to access photos is required.");
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
      if (!picked.canceled && picked.assets.length > 0) {
        setActiveImage(picked.assets[0].uri, targetEye);
      }
    } finally {
      galleryPickerOpenRef.current = false;
    }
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

  const resumeIncompleteSession = (session: IncompleteScreeningSession) => {
    const savedRecord = session.records[0];
    if (!savedRecord || (savedRecord.eyeSide !== "OD" && savedRecord.eyeSide !== "OS")) return;

    const savedResult: PredictionResult = {
      __typename: "PredictionResult",
      screeningRecordId: savedRecord.id,
      sessionId: session.id,
      eyeSide: savedRecord.eyeSide,
      predictedClass: savedRecord.predictedClass,
      confidence: savedRecord.confidence,
      allProbabilities: savedRecord.allProbabilities,
    };

    setSelectedPatientId(session.patientId);
    setPatients((current) => current.some((patient) => patient.id === session.patientId)
      ? current
      : [{ id: session.patientId, username: session.patientUsername, email: session.patientEmail, role: "PATIENT" }, ...current]);
    setPatientPickerOpen(false);
    setSessionId(session.id);
    setSessionStatus("IN_PROGRESS");
    setScreeningRequestKey(session.idempotencyKey);
    setRightImageUri(null);
    setLeftImageUri(null);
    setRightResult(savedRecord.eyeSide === "OD" ? savedResult : null);
    setLeftResult(savedRecord.eyeSide === "OS" ? savedResult : null);
    setActiveEye(savedRecord.eyeSide === "OD" ? "Left" : "Right");
    setActiveTab("summary");
  };

  const cancelIncompleteSession = async (sessionIdToCancel: string) => {
    if (!accessToken || cancellingSessionId) return;
    setCancellingSessionId(sessionIdToCancel);
    setIncompleteError(null);
    try {
      const result = await cancelScreeningSession(accessToken, sessionIdToCancel);
      if (!result.success) {
        setIncompleteError(result.message);
        return;
      }
      setIncompleteSessions((current) => current.filter((item) => item.id !== sessionIdToCancel));
    } catch (error: any) {
      setIncompleteError(error?.message ?? "Could not cancel this screening session.");
    } finally {
      setCancellingSessionId(null);
    }
  };

  const cancelCurrentSession = async () => {
    if (!accessToken || !sessionId || sessionStatus !== "IN_PROGRESS" || cancellingSessionId) return;
    setCancellingSessionId(sessionId);
    try {
      const result = await cancelScreeningSession(accessToken, sessionId);
      if (!result.success) {
        if (result.status === "EXPIRED") setSessionStatus("EXPIRED");
        alert(result.message);
        return;
      }
      setSessionStatus("CANCELLED");
      setIncompleteSessions((current) => current.filter((item) => item.id !== sessionId));
    } catch (error: any) {
      alert(error?.message ?? "Could not cancel this screening session.");
    } finally {
      setCancellingSessionId(null);
    }
  };

  const analyze = async () => {
    if (loading || sessionStatus === "CANCELLED" || sessionStatus === "EXPIRED" || (!rightImageUri && !leftImageUri)) return;
    if (!selectedPatientId) {
      alert("Select a patient before running the screening.");
      return;
    }
    if (!accessToken) {
      alert("Your session has expired. Please sign in again.");
      return;
    }

    setLoading(true);
    setActiveTab("summary");

    let currentSessionId = sessionId;
    // older resumable sessions have no stored key; keep using the legacy
    // session-ID path rather than binding a new key to that existing session.
    const requestKey = screeningRequestKey ?? (sessionId ? null : createScreeningRequestKey());
    if (requestKey && !screeningRequestKey) setScreeningRequestKey(requestKey);
    let processingEye: "right" | "left" = rightImageUri && rightResult?.__typename !== "PredictionResult" ? "right" : "left";
    let rightCompleted = rightResult?.__typename === "PredictionResult";
    let leftCompleted = leftResult?.__typename === "PredictionResult";
    try {
      if (rightImageUri && rightResult?.__typename !== "PredictionResult") {
        processingEye = "right";
        const rightResponse = await runPrediction(
          rightImageUri, accessToken, selectedPatientId, "OD", currentSessionId, requestKey,
        );
        setRightResult(rightResponse);
        if (rightResponse.__typename === "PredictionError") {
          const message = rightResponse.message.toLowerCase();
          if (message.includes("expired")) setSessionStatus("EXPIRED");
          else if (message.includes("closed")) setSessionStatus("CANCELLED");
          return;
        }
        rightCompleted = true;
        setSessionStatus("IN_PROGRESS");
        currentSessionId = rightResponse.sessionId;
        setSessionId(currentSessionId);
      }

      if (leftImageUri && leftResult?.__typename !== "PredictionResult") {
        processingEye = "left";
        const leftResponse = await runPrediction(
          leftImageUri, accessToken, selectedPatientId, "OS", currentSessionId, requestKey,
        );
        setLeftResult(leftResponse);
        if (leftResponse.__typename === "PredictionError") {
          const message = leftResponse.message.toLowerCase();
          if (message.includes("expired")) setSessionStatus("EXPIRED");
          else if (message.includes("closed")) setSessionStatus("CANCELLED");
        }
        if (leftResponse.__typename === "PredictionResult") {
          leftCompleted = true;
          setSessionStatus("IN_PROGRESS");
          currentSessionId = leftResponse.sessionId;
          setSessionId(currentSessionId);
        }
      }
      if (rightCompleted && leftCompleted) setSessionStatus("COMPLETED");
      else if (currentSessionId) setSessionStatus("IN_PROGRESS");
    } catch (error: any) {
      const failure: PredictResponse = {
        __typename: "PredictionError",
        message: error?.message ?? "The screening request failed.",
      };
      if (processingEye === "right") setRightResult(failure);
      else setLeftResult(failure);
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
        onPress={() => handleEyePanelPress(eye)}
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
              <Text style={styles.placeholderCopy}>Single-click to select this eye. Double-click to choose its fundus image.</Text>
            </View>
          )}
        </View>
        <Text style={styles.eyePanelFooter}>
          {uri
            ? (eye === "Right" ? rightResult : leftResult)?.__typename === "PredictionResult"
              ? "Analysis complete · double-click to replace image"
              : "Image ready · double-click to replace"
            : "Single-click to select · double-click to add image"}
        </Text>
      </Pressable>
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
      <View style={styles.screenHeader}>
        <View>
          <Text style={styles.eyebrow}>SCREENING</Text>
          <Text style={styles.screenTitle}>Screening</Text>
          <Text style={styles.screenSubtitle}>Retinal image assessment</Text>
        </View>
        <View style={styles.sessionHeaderActions}>
          <View style={styles.sessionPill}><Text style={styles.sessionPillText}>{sessionId ? `SESSION #${sessionId} · ${(sessionStatus ?? "IN_PROGRESS").replace(/_/g, " ")}` : "NEW SCREENING"}</Text></View>
          {sessionId && sessionStatus === "IN_PROGRESS" && (
            <Pressable style={styles.headerCancelButton} onPress={cancelCurrentSession} disabled={!!cancellingSessionId || loading}>
              <Text style={styles.headerCancelButtonText}>{cancellingSessionId === sessionId ? "Cancelling…" : "Cancel session"}</Text>
            </Pressable>
          )}
        </View>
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

      {(incompleteLoading || incompleteError || incompleteSessions.length > 0) && !sessionId && (
        <View style={styles.resumePanel}>
          <View style={styles.resumePanelHeader}>
            <View style={styles.resumePanelCopy}>
              <Text style={styles.resumePanelTitle}>Incomplete screenings</Text>
              <Text style={styles.helperText}>Resume a session with one saved eye. The saved result is retained; add the missing eye image to continue.</Text>
            </View>
            {incompleteLoading && <Text style={styles.resumeMeta}>LOADING</Text>}
          </View>
          {incompleteError ? <Text style={styles.errorText}>{incompleteError}</Text> : null}
          {incompleteSessions.map((session) => {
            const savedEye = session.completedEyeSides[0];
            const missingEye = savedEye === "OD" ? "OS" : "OD";
            const savedRecord = session.records[0];
            return (
              <View key={session.id} style={styles.resumeRow}>
                <View style={styles.resumeRowCopy}>
                  <Text style={styles.resumePatient}>{session.patientUsername}</Text>
                  <Text style={styles.resumeMeta}>SESSION #{session.id} · {savedEye} saved · {missingEye} missing</Text>
                  <Text style={styles.resumeFinding}>{savedRecord?.predictedClass ?? "Existing result saved"} · Expires {new Date(session.expiresAt).toLocaleString()}</Text>
                </View>
                <View style={styles.resumeActions}>
                  <Pressable style={styles.resumeButton} onPress={() => resumeIncompleteSession(session)} disabled={loading || !!cancellingSessionId}>
                    <Text style={styles.resumeButtonText}>Resume</Text>
                  </Pressable>
                  <Pressable style={styles.cancelSessionButton} onPress={() => cancelIncompleteSession(session.id)} disabled={loading || !!cancellingSessionId}>
                    <Text style={styles.cancelSessionButtonText}>{cancellingSessionId === session.id ? "Cancelling…" : "Cancel"}</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      )}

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
                    setRightImageUri(null);
                    setLeftImageUri(null);
                    setRightResult(null);
                    setLeftResult(null);
                    setSessionId(null);
                    setSessionStatus(null);
                    setScreeningRequestKey(null);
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
          <Pressable style={[styles.toolButton, compact && styles.toolButtonCompact]} onPress={() => chooseGalleryImage()} disabled={loading}>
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
          {renderEyePanel("Left", leftImageUri)}
          {renderEyePanel("Right", rightImageUri)}
        </View>
      </View>

      <View style={styles.actionBar}>
        <View style={styles.actionBarCopy}>
          <Text style={styles.actionBarTitle}>{rightImageUri && leftImageUri ? "Both eye images ready" : rightImageUri ? "Right eye image ready" : leftImageUri ? "Left eye image ready" : "Add at least one eye image"}</Text>
          <Text style={styles.actionBarHint}>Run once to analyze the selected eye images in one screening session.</Text>
        </View>
        <Pressable style={[styles.primaryButton, ((!rightImageUri && !leftImageUri) || !selectedPatientId || loading || screeningComplete || sessionStatus === "CANCELLED" || sessionStatus === "EXPIRED") && styles.primaryButtonDisabled]} onPress={analyze} disabled={(!rightImageUri && !leftImageUri) || !selectedPatientId || loading || screeningComplete || sessionStatus === "CANCELLED" || sessionStatus === "EXPIRED"}>
          <Text style={styles.primaryButtonText}>{loading ? "Analyzing eyes…" : sessionStatus === "CANCELLED" ? "Session cancelled" : sessionStatus === "EXPIRED" ? "Session expired" : "Run screening"}</Text>
        </Pressable>
      </View>

      {loading && <View style={styles.processingBar}><View style={styles.processingDot} /><Text style={styles.helperText}>Analyzing selected eye images in this screening session…</Text></View>}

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
            <View style={styles.combinedResultsHeader}>
              <Text style={styles.emptySummaryTitle}>Screening results</Text>
              <Text style={styles.helperText}>{sessionId ? `One screening session · #${sessionId}` : "Results for each selected eye will appear here."}</Text>
            </View>
            {([{ eye: "Left", side: "OS", result: leftResult }, { eye: "Right", side: "OD", result: rightResult }] as const).filter(item => (item.eye === "Right" ? rightImageUri : leftImageUri) || item.result).map(({ eye, side, result }) => (
              <View key={side} style={styles.eyeResultCard}>
                <Text style={styles.resultEyebrow}>{eye.toUpperCase()} EYE · {side}</Text>
                {!result ? (
                  <Text style={styles.helperText}>{loading ? "Waiting for analysis…" : "Image selected; awaiting screening."}</Text>
                ) : result.__typename === "PredictionResult" ? (
                  <>
                    <View style={styles.resultHeader}>
                      <View style={styles.resultMainCopy}>
                        <Text style={styles.resultClass}>{result.predictedClass}</Text>
                        <Text style={styles.resultMeta}>Record #{result.screeningRecordId} · {selectedPatient?.username ?? "Patient"}</Text>
                      </View>
                      <View style={styles.confidenceBlock}>
                        <Text style={styles.confidenceValue}>{(result.confidence * 100).toFixed(1)}%</Text>
                        <Text style={styles.confidenceLabel}>CONFIDENCE</Text>
                      </View>
                    </View>
                    <Text style={styles.probabilityHeading}>Model probabilities: {result.allProbabilities.map(item => `${item.label} ${(item.probability * 100).toFixed(1)}%`).join(" · ")}</Text>
                  </>
                ) : (
                  <View style={styles.errorPanel}>
                    <Text style={styles.errorTitle}>This eye could not be analyzed</Text>
                    <Text style={styles.errorText}>{result.message}</Text>
                  </View>
                )}
              </View>
            ))}
            {!rightImageUri && !leftImageUri && !rightResult && !leftResult && (
              <View style={styles.emptySummary}><Text style={styles.helperText}>Add a right-eye image, left-eye image, or both. One Run screening action will process all selected images.</Text></View>
            )}
            <Text style={styles.disclaimer}>Decision-support output only. Review each image and relevant clinical information before making a clinical decision.</Text>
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
