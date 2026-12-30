import React from "react";
import { ScrollView, Text, View } from "react-native";
import styles from "./PatientInformationScreen.styles";

type InformationPage = "about" | "help";

function InfoCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.bulletRow}>
      <View style={styles.bullet} />
      <Text style={styles.body}>{children}</Text>
    </View>
  );
}

function Question({ question, answer }: { question: string; answer: string }) {
  return (
    <View style={styles.question}>
      <Text style={styles.questionTitle}>{question}</Text>
      <Text style={styles.body}>{answer}</Text>
    </View>
  );
}

export default function ClinicianInformationScreen({ page }: { page: InformationPage }) {
  const isAbout = page === "about";

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.heading}>
        <Text style={styles.eyebrow}>{isAbout ? "ABOUT ARGUS" : "CLINICIAN SUPPORT"}</Text>
        <Text style={styles.title}>{isAbout ? "Clinical screening support" : "Clinical workflow guide"}</Text>
        <Text style={styles.subtitle}>
          {isAbout
            ? "An overview of Argus, its intended role in retinal screening, and the responsibilities that remain with the clinical team."
            : "Practical guidance for managing screening sessions, reviewing findings, and maintaining clear patient records."}
        </Text>
      </View>

      {isAbout ? (
        <>
          <View style={styles.introCard}>
            <View style={styles.introMark}><Text style={styles.introMarkText}>A</Text></View>
            <View style={styles.introCopy}>
              <Text style={styles.introTitle}>Retinal screening decision support</Text>
              <Text style={styles.introBody}>
                Argus supports clinicians by analyzing retinal fundus images for patterns associated with diabetic retinopathy and organizing the resulting screening records for clinical review.
              </Text>
            </View>
          </View>
          <View style={styles.cardGrid}>
            <InfoCard title="What Argus supports">
              <Bullet>Organizing patient screening encounters and the right-eye (OD) and left-eye (OS) image records.</Bullet>
              <Bullet>Producing AI-generated class predictions and probability information for clinician review.</Bullet>
              <Bullet>Recording clinical assessments, follow-up decisions, and an auditable history of important workflow events.</Bullet>
            </InfoCard>
            <InfoCard title="Clinical responsibility">
              <Text style={styles.body}>
                AI output is decision-support information, not an independent diagnosis. Review image quality and clinical context, apply professional judgment, and document the assessment before communicating findings to the patient.
              </Text>
            </InfoCard>
          </View>
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Important limitation</Text>
            <Text style={styles.noticeBody}>
              Argus does not replace a comprehensive eye examination, established clinical protocols, or specialist referral when indicated. Model performance must be interpreted in light of image quality, the intended population, and local validation requirements.
            </Text>
          </View>
        </>
      ) : (
        <>
          <InfoCard title="A typical screening workflow">
            <View style={styles.steps}>
              <View style={styles.step}>
                <Text style={styles.stepNumber}>01</Text>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>Select the patient</Text>
                  <Text style={styles.body}>Open the patient workspace or begin a screening from the Screening section. Confirm that the correct patient is selected before uploading images.</Text>
                </View>
              </View>
              <View style={styles.step}>
                <Text style={styles.stepNumber}>02</Text>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>Add eye images</Text>
                  <Text style={styles.body}>Select the OD and/or OS fundus image. Check laterality and image quality before submitting the screening.</Text>
                </View>
              </View>
              <View style={styles.step}>
                <Text style={styles.stepNumber}>03</Text>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>Review and document</Text>
                  <Text style={styles.body}>Inspect the AI output alongside the image and clinical context. Record a meaningful assessment and indicate whether follow-up is required.</Text>
                </View>
              </View>
              <View style={styles.step}>
                <Text style={styles.stepNumber}>04</Text>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>Confirm the encounter</Text>
                  <Text style={styles.body}>Use History to check the session and its separate eye records. Use the Audit log when you need to review recorded workflow events.</Text>
                </View>
              </View>
            </View>
          </InfoCard>
          <InfoCard title="Frequently asked questions">
            <Question question="What do OD and OS mean?" answer="OD identifies the right eye and OS identifies the left eye. Confirm laterality against the source image and keep the eye records distinct." />
            <Question question="Can I review one eye while the other is still pending?" answer="Yes. Eye records are maintained separately, so review and completion status can differ between the two eyes in the same screening session." />
            <Question question="Why is a session still awaiting review?" answer="A session can remain pending while one or more eye records still require clinical review. Open the session in History and check each eye's review status." />
            <Question question="What should I do when an image is poor quality?" answer="Do not rely on an uncertain model output. Follow your clinic's image-quality procedure, obtain a suitable replacement image where appropriate, or arrange an alternative assessment." />
            <Question question="Where can I inspect previous actions?" answer="Open Audit log to inspect available recorded events, including screening creation, review, completion, cancellation, and expiry." />
            <Question question="How do I change my password?" answer="Open Settings and use the change-password section. You will need your current password and must confirm the new one." />
          </InfoCard>
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Need technical or clinical assistance?</Text>
            <Text style={styles.noticeBody}>
              Follow your organization's clinical governance and IT support procedures. Escalate uncertain findings through the appropriate clinical pathway; do not treat the AI output as a substitute for professional assessment.
            </Text>
          </View>
        </>
      )}
      <Text style={styles.footer}>ARGUS · CLINICIAN PORTAL</Text>
    </ScrollView>
  );
}
