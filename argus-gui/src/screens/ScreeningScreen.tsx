import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  Platform,
  View,
  Text,
  ScrollView,
  Image,
  Animated,
  Easing,
  Pressable,
  TextInput,
  useWindowDimensions,
} from "react-native";

import * as ImagePicker from "expo-image-picker";

import AppButton from "../components/AppButton";
import { screeningStyles as styles } from "./ScreeningScreen.styles";
import { useAuth } from "../context/AuthContext";

import {
  runPrediction,
  fetchPatients,
  PatientOption,
  PredictResponse,
  PredictionResult,
  PredictionError,
} from "../graphql/predict";

type EyeSelection = "Left" | "Right" | "Both";

const analysisStages = [
  {
    title: "Preparing image",
    description:
      "Argus is preparing the retinal image for screening.",
  },
  {
    title: "Analyzing image",
    description:
      "Argus is analyzing the retinal image for screening patterns.",
  },
  {
    title: "Preparing result",
    description:
      "Argus is preparing the screening output for clinical review.",
  },
];

type ScreeningScreenProps = {
  initialPatient?: PatientOption | null;
};

export default function ScreeningScreen({
  initialPatient = null,
}: ScreeningScreenProps) {
  const { user, accessToken } = useAuth();
  const { width } = useWindowDimensions();

  const isCompact = width < 900;

  const [imageUri, setImageUri] = useState<string | null>(null);
  const [result, setResult] = useState<PredictResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [eye, setEye] = useState<EyeSelection>("Right");
  const [analysisStage, setAnalysisStage] = useState(0);
  const [patients, setPatients] = useState<PatientOption[]>(
    initialPatient ? [initialPatient] : [],
  );

  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(
    initialPatient?.id ?? null,
  );
  const [patientSearch, setPatientSearch] = useState("");
  const [patientsLoading, setPatientsLoading] = useState(false);
  const [patientsError, setPatientsError] = useState<string | null>(null);

  const sessionId = useMemo(() => {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    return `ARG-${suffix}`;
  }, []);

  useEffect(() => {
    let active = true;

    const loadPatients = async () => {
      if (!accessToken || user?.role !== "CLINICIAN") return;
      setPatientsLoading(true);
      setPatientsError(null);
      try {
        const loadedPatients = await fetchPatients(accessToken);
        if (active) {
          setPatients(
            initialPatient &&
              !loadedPatients.some(
                (patient) => patient.id === initialPatient.id,
              )
              ? [initialPatient, ...loadedPatients]
              : loadedPatients,
          );
        }
      } catch (error: any) {
        if (active) setPatientsError(error?.message ?? "Could not load patients.");
      } finally {
        if (active) setPatientsLoading(false);
      }
    };

    loadPatients();
    return () => { active = false; };
  }, [accessToken, user?.role, initialPatient]);

  useEffect(() => {
    if (!initialPatient) return;

    setSelectedPatientId(initialPatient.id);

    setPatients((current) =>
      current.some((patient) => patient.id === initialPatient.id)
        ? current
        : [initialPatient, ...current],
    );

    setPatientSearch("");
    setImageUri(null);
    setResult(null);
  }, [initialPatient]);

  const filteredPatients = patients.filter((patient) => {
    const search = patientSearch.trim().toLowerCase();
    return !search || patient.username.toLowerCase().includes(search) ||
      patient.email.toLowerCase().includes(search);
  });
  const selectedPatient = patients.find((patient) => patient.id === selectedPatientId) ?? null;

  const pulse = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!loading) {
      pulse.stopAnimation();
      rotate.stopAnimation();

      pulse.setValue(0);
      rotate.setValue(0);
      setAnalysisStage(0);

      return;
    }

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    const rotateLoop = Animated.loop(
      Animated.timing(rotate, {
        toValue: 1,
        duration: 4500,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    pulseLoop.start();
    rotateLoop.start();

    return () => {
      pulseLoop.stop();
      rotateLoop.stop();
    };
  }, [loading, pulse, rotate]);

  useEffect(() => {
    if (!loading) {
      return;
    }

    setAnalysisStage(0);

    const stageTimer = setInterval(() => {
      setAnalysisStage((current) =>
        current < analysisStages.length - 1
          ? current + 1
          : current
      );
    }, 1800);

    return () => {
      clearInterval(stageTimer);
    };
  }, [loading]);

  const pickFromGallery = async () => {
    const permission =
      await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      alert("Permission to access photos is required.");
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 1,
    });

    if (!picked.canceled && picked.assets.length > 0) {
      setImageUri(picked.assets[0].uri);
      setResult(null);
    }
  };

  const captureFromCamera = async () => {
    if (Platform.OS === "web") {
      alert("Camera capture is not available in the browser yet.");
      return;
    }

    const permission =
      await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      alert("Camera permission is required.");
      return;
    }

    const captured = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 1,
    });

    if (!captured.canceled && captured.assets.length > 0) {
      setImageUri(captured.assets[0].uri);
      setResult(null);
    }
  };

  const reset = () => {
    setImageUri(null);
    setResult(null);
  };

  const analyze = async () => {
    if (!imageUri) return;
    if (!selectedPatientId) {
      setResult({
        __typename: "PredictionError",
        message: "Select a patient before running the screening.",
      });
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      if (!accessToken) {
        setResult({
          __typename: "PredictionError",
          message: "Your session has expired. Please sign in again.",
        });
        return;
      }

      const response = await runPrediction(
        imageUri,
        accessToken,
        selectedPatientId,
      );

      setResult(response);
    } catch (err: any) {
      setResult({
        __typename: "PredictionError",
        message: err?.message ?? "Request failed.",
      });
    } finally {
      setLoading(false);
    }
  };

  /*
   * ---------------------------------------------------------
   * PATIENT VIEW
   * ---------------------------------------------------------
   */

  if (user?.role !== "CLINICIAN") {
    const orbScale = pulse.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 1.12],
    });

    const orbOpacity = pulse.interpolate({
      inputRange: [0, 1],
      outputRange: [0.65, 1],
    });

    return (
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.shell}>
          <View style={styles.patientCard}>
            <View style={styles.patientOrbArea}>
              <Animated.View
                style={[
                  styles.patientOrbGlow,
                  {
                    transform: [{ scale: orbScale }],
                    opacity: orbOpacity,
                  },
                ]}
              />

              <View style={styles.patientOrb}>
                <Text style={styles.patientOrbText}>
                  A
                </Text>
              </View>
            </View>

            <Text style={styles.patientEyebrow}>
              ARGUS ASSISTANT
            </Text>

            <Text style={styles.patientTitle}>
              Your retinal screening starts with your clinician
            </Text>

            <Text style={styles.patientCopy}>
              Argus helps clinicians analyze retinal images and
              provides decision-support information that can
              support a professional eye examination.
            </Text>

            <View style={styles.patientInfoCard}>
              <Text style={styles.patientInfoTitle}>
                What happens next?
              </Text>

              <Text style={styles.patientInfoItem}>
                • Your clinician captures or selects a retinal image.
              </Text>

              <Text style={styles.patientInfoItem}>
                • Argus analyzes the image for diabetic retinopathy
                severity.
              </Text>

              <Text style={styles.patientInfoItem}>
                • Your clinician reviews the result and discusses
                it with you.
              </Text>
            </View>

            <View style={styles.patientStatus}>
              <View style={styles.patientStatusDot} />

              <Text style={styles.patientStatusText}>
                Argus is ready when your clinician is ready.
              </Text>
            </View>

            <View style={styles.disclaimerBox}>
              <Text style={styles.disclaimerText}>
                Argus predictions are decision-support outputs and
                are not a substitute for professional clinical
                judgment.
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    );
  }

  /*
   * ---------------------------------------------------------
   * CLINICIAN SCREENING VIEW
   * ---------------------------------------------------------
   */

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.shell}>

        {/* Screening workspace */}
        <View style={styles.workspaceCard}>
          <View style={styles.workspaceHeader}>
            <View style={styles.workspaceHeaderMain}>
              <Text style={styles.workspaceEyebrow}>
                SCREENING WORKSPACE
              </Text>

              <Text style={styles.sectionTitle}>
                Retinal image
              </Text>

              <Text style={styles.sectionDescription}>
                Select a retinal fundus image, review it, and submit
                it for screening.
              </Text>
            </View>

            <View style={styles.imageReadyBadge}>
              <View style={styles.imageReadyDot} />

              <Text style={styles.imageReadyText}>
                {imageUri ? "IMAGE READY" : "AWAITING IMAGE"}
              </Text>
            </View>
          </View>

          {/* Patient selection */}
          <View style={styles.patientSelectionCard}>
            <View style={styles.patientSelectionHeader}>
              <View>
                <Text style={styles.patientSelectionTitle}>PATIENT</Text>
                <Text style={styles.patientSelectionHint}>
                  Choose the patient this screening belongs to.
                </Text>
              </View>
              {selectedPatient ? (
                <Text style={styles.patientSelectedBadge}>SELECTED</Text>
              ) : null}
            </View>

            <TextInput
              value={patientSearch}
              onChangeText={setPatientSearch}
              placeholder="Search patients by username or email"
              placeholderTextColor="#8FA7AC"
              style={styles.patientSearchInput}
              autoCapitalize="none"
              editable={!loading}
            />

            {selectedPatient ? (
              <View style={styles.selectedPatientRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.selectedPatientName}>{selectedPatient.username}</Text>
                  <Text style={styles.selectedPatientEmail}>{selectedPatient.email || "No email provided"}</Text>
                </View>
                <Pressable
                  onPress={() => setSelectedPatientId(null)}
                  disabled={loading}
                  style={styles.clearPatientButton}
                >
                  <Text style={styles.clearPatientButtonText}>Change</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.patientResults}>
                {patientsLoading ? (
                  <Text style={styles.patientListMessage}>Loading patients…</Text>
                ) : patientsError ? (
                  <Text style={styles.patientListError}>{patientsError}</Text>
                ) : filteredPatients.length === 0 ? (
                  <Text style={styles.patientListMessage}>
                    {patients.length === 0 ? "No patient accounts are available yet." : "No patients match your search."}
                  </Text>
                ) : (
                  filteredPatients.slice(0, 8).map((patient) => (
                    <Pressable
                      key={patient.id}
                      onPress={() => {
                        setSelectedPatientId(patient.id);
                        setPatientSearch("");
                        setResult(null);
                      }}
                      style={({ pressed }) => [styles.patientOption, pressed && styles.patientOptionPressed]}
                      disabled={loading}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.patientOptionName}>{patient.username}</Text>
                        <Text style={styles.patientOptionEmail}>{patient.email || "No email provided"}</Text>
                      </View>
                      <Text style={styles.patientOptionAction}>SELECT</Text>
                    </Pressable>
                  ))
                )}
              </View>
            )}
          </View>

          {/* Case information */}
          <View
            style={[
              styles.caseStrip,
              isCompact && styles.caseStripCompact,
            ]}
          >
            <View style={styles.caseItem}>
              <Text style={styles.caseLabel}>
                SESSION
              </Text>

              <Text style={styles.caseValue}>
                {sessionId}
              </Text>
            </View>

            <View style={styles.caseDivider} />

            <View style={styles.caseItem}>
              <Text style={styles.caseLabel}>
                STATUS
              </Text>

              <View style={styles.caseStatusRow}>
                <View
                  style={[
                    styles.caseStatusDot,
                    loading && styles.caseStatusDotBusy,
                  ]}
                />

                <Text style={styles.caseValue}>
                  {loading ? "Analyzing" : "Ready"}
                </Text>
              </View>
            </View>

            <View style={styles.caseDivider} />

            <View style={styles.caseItem}>
              <Text style={styles.caseLabel}>
                EYE
              </Text>

              <View style={styles.eyeSelector}>
                {(["Left", "Right", "Both"] as EyeSelection[]).map(
                  (option) => (
                    <Pressable
                      key={option}
                      onPress={() => setEye(option)}
                      style={({ pressed }) => [
                        styles.eyeOption,
                        eye === option &&
                        styles.eyeOptionActive,
                        pressed &&
                        styles.eyeOptionPressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.eyeOptionText,
                          eye === option &&
                          styles.eyeOptionTextActive,
                        ]}
                      >
                        {option}
                      </Text>
                    </Pressable>
                  )
                )}
              </View>
            </View>
          </View>

          {/* Main workspace */}
          <View
            style={[
              styles.workspaceGrid,
              isCompact && styles.workspaceGridCompact,
            ]}
          >
            {/* Image column */}
            <View style={styles.imageColumn}>
              <View style={styles.imagePanelHeader}>
                <View>
                  <Text style={styles.imagePanelTitle}>
                    RETINAL IMAGE
                  </Text>

                  <Text style={styles.imagePanelMeta}>
                    {eye.toUpperCase()} EYE
                  </Text>
                </View>

                <View style={styles.imageMetaBadge}>
                  <Text style={styles.imageMetaBadgeText}>
                    {imageUri ? "SELECTED" : "EMPTY"}
                  </Text>
                </View>
              </View>

              <View style={styles.workspaceFrame}>
                {imageUri ? (
                  <Image
                    source={{ uri: imageUri }}
                    style={styles.preview}
                    resizeMode="contain"
                  />
                ) : (
                  <View style={styles.emptyPreview}>
                    <View style={styles.emptyIcon}>
                      <Text style={styles.emptyIconText}>
                        +
                      </Text>
                    </View>

                    <Text style={styles.emptyPreviewTitle}>
                      No retinal image selected
                    </Text>

                    <Text style={styles.emptyPreviewCopy}>
                      Select a fundus image from the gallery
                      {Platform.OS !== "web"
                        ? " or capture one with the camera"
                        : ""}
                      .
                    </Text>

                    <Text style={styles.emptyPreviewHint}>
                      REVIEW THE IMAGE BEFORE SCREENING
                    </Text>
                  </View>
                )}
              </View>

              {!imageUri ? (
                <View style={styles.actionStack}>
                  <AppButton
                    title="Select retinal image"
                    onPress={pickFromGallery}
                  />

                  {Platform.OS !== "web" && (
                    <AppButton
                      title="Capture with camera"
                      variant="secondary"
                      onPress={captureFromCamera}
                    />
                  )}
                </View>
              ) : (
                <View style={styles.actionStack}>
                  <AppButton
                    title="Run retinal screening"
                    onPress={analyze}
                    disabled={loading || !selectedPatientId}
                  />

                  <AppButton
                    title="Choose a different image"
                    variant="ghost"
                    onPress={reset}
                    disabled={loading}
                  />
                </View>
              )}

              {loading && (
                <View style={styles.processingBar}>
                  <View style={styles.processingIndicator} />

                  <Text style={styles.processingText}>
                    Argus is processing the retinal image...
                  </Text>
                </View>
              )}

              <View style={styles.imageNote}>
                <View style={styles.imageNoteIndicator} />

                <Text style={styles.imageNoteText}>
                  Use a clear retinal fundus image with the relevant
                  anatomical structures visible for review.
                </Text>
              </View>
            </View>

            {/* Clinical context */}
            <View style={styles.clinicalPanel}>
              <Text style={styles.clinicalPanelEyebrow}>
                SCREENING CONTEXT
              </Text>

              <Text style={styles.clinicalPanelTitle}>
                Clinical context
              </Text>

              <View style={styles.infoList}>
                <View style={styles.infoItem}>
                  <View style={styles.infoMarker} />

                  <View style={styles.infoContent}>
                    <Text style={styles.infoLabel}>
                      EXAMINATION
                    </Text>

                    <Text style={styles.infoValue}>
                      Retinal fundus screening
                    </Text>
                  </View>
                </View>

                <View style={styles.infoItem}>
                  <View style={styles.infoMarker} />

                  <View style={styles.infoContent}>
                    <Text style={styles.infoLabel}>
                      EYE
                    </Text>

                    <Text style={styles.infoValue}>
                      {eye} eye
                    </Text>
                  </View>
                </View>

                <View style={styles.infoItem}>
                  <View
                    style={[
                      styles.infoMarker,
                      styles.infoMarkerSuccess,
                    ]}
                  />

                  <View style={styles.infoContent}>
                    <Text style={styles.infoLabel}>
                      ASSESSMENT
                    </Text>

                    <Text style={styles.infoValue}>
                      Diabetic retinopathy severity
                    </Text>
                  </View>
                </View>

                <View style={styles.infoItem}>
                  <View style={styles.infoMarker} />

                  <View style={styles.infoContent}>
                    <Text style={styles.infoLabel}>
                      IMAGE STATUS
                    </Text>

                    <Text style={styles.infoValue}>
                      {imageUri
                        ? "Image selected and ready for review"
                        : "Waiting for retinal image"}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.panelDivider} />

              <View style={styles.workflowNote}>
                <Text style={styles.workflowNoteTitle}>
                  Workflow
                </Text>

                <Text style={styles.workflowNoteText}>
                  Select the appropriate eye, review the image, then
                  run screening. The output is intended to support
                  clinician review.
                </Text>
              </View>
            </View>
          </View>

          {/* AI analysis state */}
          {loading && (
            <View style={styles.analysisState}>
              <View style={styles.analysisOrbArea}>
                <Animated.View
                  style={[
                    styles.analysisOrbGlow,
                    {
                      transform: [
                        {
                          scale: pulse.interpolate({
                            inputRange: [0, 1],
                            outputRange: [1, 1.15],
                          }),
                        },
                      ],
                      opacity: pulse.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.45, 0.9],
                      }),
                    },
                  ]}
                />

                <Animated.View
                  style={[
                    styles.analysisOrb,
                    {
                      transform: [
                        {
                          rotate: rotate.interpolate({
                            inputRange: [0, 1],
                            outputRange: [
                              "0deg",
                              "360deg",
                            ],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <Text style={styles.analysisOrbText}>
                    A
                  </Text>
                </Animated.View>
              </View>

              <View style={styles.analysisTextBlock}>
                <Text style={styles.analysisEyebrow}>
                  ARGUS IS WORKING
                </Text>

                <Text style={styles.analysisTitle}>
                  {analysisStages[analysisStage].title}
                </Text>

                <Text style={styles.analysisStep}>
                  {analysisStages[analysisStage].description}
                </Text>
              </View>

              <View style={styles.analysisStages}>
                {analysisStages.map((stage, index) => {
                  const isComplete = index < analysisStage;
                  const isActive = index === analysisStage;

                  return (
                    <React.Fragment key={stage.title}>
                      <View style={styles.analysisStage}>
                        <View
                          style={[
                            styles.analysisStageDot,
                            isActive &&
                            styles.analysisStageDotActive,
                            isComplete &&
                            styles.analysisStageDotComplete,
                          ]}
                        >
                          {isComplete && (
                            <Text
                              style={
                                styles.analysisStageCheck
                              }
                            >
                              ✓
                            </Text>
                          )}
                        </View>

                        <Text
                          style={[
                            styles.analysisStageText,
                            isActive &&
                            styles.analysisStageTextActive,
                            isComplete &&
                            styles.analysisStageTextComplete,
                          ]}
                        >
                          {stage.title}
                        </Text>
                      </View>

                      {index < analysisStages.length - 1 && (
                        <View
                          style={[
                            styles.analysisStageLine,
                            index < analysisStage &&
                            styles.analysisStageLineComplete,
                          ]}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </View>
            </View>
          )}

          {/* Screening result */}
          {result &&
            result.__typename === "PredictionResult" && (
              <View style={styles.resultBox}>
                <View style={styles.resultTopRow}>
                  <View style={styles.resultHeader}>
                    <Text style={styles.resultEyebrow}>
                      SCREENING RESULT
                    </Text>

                    <Text style={styles.resultLabel}>
                      {
                        (result as PredictionResult)
                          .predictedClass
                      }
                    </Text>

                    <Text style={styles.resultMeta}>
                      Record #{(result as PredictionResult).screeningRecordId} · {selectedPatient?.username ?? "Patient"} · {eye} eye
                    </Text>
                  </View>

                  <View style={styles.resultStatusBadge}>
                    <View style={styles.resultStatusDot} />

                    <Text style={styles.resultStatusText}>
                      ANALYSIS COMPLETE
                    </Text>
                  </View>
                </View>

                <View style={styles.primaryConfidence}>
                  <View style={styles.primaryConfidenceHeader}>
                    <View>
                      <Text
                        style={styles.primaryConfidenceLabel}
                      >
                        MODEL CONFIDENCE
                      </Text>

                      <Text
                        style={
                          styles.primaryConfidenceDescription
                        }
                      >
                        Confidence associated with the predicted
                        screening class.
                      </Text>
                    </View>

                    <Text
                      style={styles.primaryConfidenceValue}
                    >
                      {(
                        (result as PredictionResult).confidence *
                        100
                      ).toFixed(1)}
                      %
                    </Text>
                  </View>

                  <View style={styles.primaryConfidenceTrack}>
                    <View
                      style={[
                        styles.primaryConfidenceFill,
                        {
                          width: `${Math.max(
                            0,
                            Math.min(
                              100,
                              (result as PredictionResult)
                                .confidence * 100
                            )
                          )}%`,
                        },
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.secondaryProbabilities}>
                  <Text
                    style={
                      styles.secondaryProbabilitiesLabel
                    }
                  >
                    OTHER MODEL PROBABILITIES
                  </Text>

                  <View style={styles.probabilityInlineList}>
                    {(result as PredictionResult).allProbabilities
                      .filter(
                        (p) =>
                          p.label !==
                          (result as PredictionResult)
                            .predictedClass
                      )
                      .map((p) => (
                        <View
                          key={p.label}
                          style={
                            styles.probabilityInlineItem
                          }
                        >
                          <Text
                            style={
                              styles.probabilityInlineName
                            }
                          >
                            {p.label}
                          </Text>

                          <Text
                            style={
                              styles.probabilityInlineValue
                            }
                          >
                            {(p.probability * 100).toFixed(1)}%
                          </Text>
                        </View>
                      ))}
                  </View>
                </View>

                <View style={styles.clinicalReview}>
                  <View style={styles.clinicalReviewHeading}>
                    <Text style={styles.clinicalReviewTitle}>
                      Clinical review
                    </Text>

                    <Text
                      style={styles.clinicalReviewEyebrow}
                    >
                      DECISION SUPPORT
                    </Text>
                  </View>

                  <Text style={styles.clinicalReviewText}>
                    Review the retinal image together with the
                    screening output and relevant clinical
                    information before making any clinical decision.
                  </Text>
                </View>

                <View style={styles.resultActions}>
                  <View style={styles.resultActionPrimary}>
                    <AppButton
                      title="Screen another image"
                      onPress={reset}
                    />
                  </View>

                  <View style={styles.resultActionSecondary}>
                    <AppButton
                      title="Keep this result"
                      variant="secondary"
                      onPress={() => { }}
                    />
                  </View>
                </View>
              </View>
            )}

          {/* Error */}
          {result &&
            result.__typename === "PredictionError" && (
              <View style={styles.errorBox}>
                <Text style={styles.errorTitle}>
                  Screening could not be completed
                </Text>

                <Text style={styles.errorText}>
                  {(result as PredictionError).message}
                </Text>

                <View style={styles.errorAction}>
                  <AppButton
                    title="Try again"
                    onPress={analyze}
                    disabled={!imageUri || loading}
                  />
                </View>
              </View>
            )}

          <View style={styles.disclaimerBox}>
            <Text style={styles.disclaimerText}>
              Argus provides decision-support information only.
              Results should be reviewed by a qualified clinician
              and should not be used as a standalone clinical
              diagnosis.
            </Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}