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

export default function PatientInformationScreen({ page }: { page: InformationPage }) {
  const isAbout = page === "about";

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.heading}>
        <Text style={styles.eyebrow}>{isAbout ? "ABOUT ARGUS" : "PATIENT SUPPORT"}</Text>
        <Text style={styles.title}>{isAbout ? "Understanding Argus" : "Help and guidance"}</Text>
        <Text style={styles.subtitle}>
          {isAbout
            ? "A clearer view of how Argus supports retinal screening and how your clinical team uses it."
            : "Answers to common questions about your screening, results, and patient account."}
        </Text>
      </View>

      {isAbout ? (
        <>
          <View style={styles.introCard}>
            <View style={styles.introMark}><Text style={styles.introMarkText}>A</Text></View>
            <View style={styles.introCopy}>
              <Text style={styles.introTitle}>Retinal screening support</Text>
              <Text style={styles.introBody}>
                Argus is a clinical decision-support application designed to help clinicians assess retinal fundus images for signs of diabetic retinopathy.
              </Text>
            </View>
          </View>

          <View style={styles.cardGrid}>
            <InfoCard title="How the process works">
              <Bullet>Your clinician captures or selects retinal images for the right eye (OD), left eye (OS), or both.</Bullet>
              <Bullet>Argus analyzes each submitted image and provides an AI-generated result for the clinical team.</Bullet>
              <Bullet>Your clinician reviews the findings and records an assessment and any recommended follow-up.</Bullet>
            </InfoCard>
            <InfoCard title="Your results and privacy">
              <Text style={styles.body}>
                AI-generated findings are not shown in the patient portal until your clinician has completed the clinical review. Once reviewed, the assessment and follow-up information are available in your screening history.
              </Text>
            </InfoCard>
          </View>

          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Important</Text>
            <Text style={styles.noticeBody}>
              Argus is intended to support, not replace, professional clinical judgment. It does not provide a diagnosis or replace an examination and discussion with your clinician. Speak with your clinical team about your individual results or concerns.
            </Text>
          </View>
        </>
      ) : (
        <>
          <InfoCard title="Your screening journey">
            <View style={styles.steps}>
              <View style={styles.step}>
                <Text style={styles.stepNumber}>01</Text>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>Attend your screening</Text>
                  <Text style={styles.body}>Your clinician will capture or select the retinal images needed for your screening.</Text>
                </View>
              </View>
              <View style={styles.step}>
                <Text style={styles.stepNumber}>02</Text>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>Wait for clinical review</Text>
                  <Text style={styles.body}>Your clinician may review one or both eyes. AI findings remain hidden in your portal until the relevant clinical review is complete.</Text>
                </View>
              </View>
              <View style={styles.step}>
                <Text style={styles.stepNumber}>03</Text>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>Read your reviewed result</Text>
                  <Text style={styles.body}>Open Screening history to see the clinician's assessment and any follow-up recommendation.</Text>
                </View>
              </View>
            </View>
          </InfoCard>

          <InfoCard title="Frequently Asked Questions(FAQs)">
            <Question
              question="Why can't I see an AI result yet?"
              answer="Patient access to AI predictions is restricted until your clinician completes the review. Check your screening history again later, or contact your clinic if you need an update."
            />
            <Question
              question="What do OD and OS mean?"
              answer="OD refers to the right eye and OS refers to the left eye. Your screening history keeps the findings for each eye separate."
            />
            <Question
              question="Where can I find an older screening?"
              answer="Open Screening history from the patient portal navigation. Screenings are grouped by visit, with the eye records shown separately."
            />
            <Question
              question="What if my result recommends follow-up?"
              answer="Please discuss the recommendation with your clinician or clinical team. They can explain what it means and advise you on the next steps."
            />
            <Question
              question="How do I change my password?"
              answer="Open Settings in the patient portal. You will be asked to enter your current password and confirm your new password."
            />
          </InfoCard>

          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Need help with your care?</Text>
            <Text style={styles.noticeBody}>
              For appointment questions, clinical advice, urgent symptoms, or clarification of a result, contact your healthcare provider directly. Argus does not monitor messages or provide emergency assistance.
            </Text>
          </View>
        </>
      )}
      <Text style={styles.footer}>ARGUS · PATIENT PORTAL</Text>
    </ScrollView>
  );
}
