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

export default function AdminInformationScreen({ page }: { page: InformationPage }) {
  const isAbout = page === "about";

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.heading}>
        <Text style={styles.eyebrow}>{isAbout ? "ABOUT ARGUS" : "ADMINISTRATOR SUPPORT"}</Text>
        <Text style={styles.title}>{isAbout ? "Administration and access governance" : "Administrator help and guidance"}</Text>
        <Text style={styles.subtitle}>
          {isAbout
            ? "An overview of the administrator workspace and its role in maintaining controlled access to Argus."
            : "Guidance for provisioning clinician accounts, managing access, and maintaining administrator account security."}
        </Text>
      </View>

      {isAbout ? (
        <>
          <View style={styles.introCard}>
            <View style={styles.introMark}><Text style={styles.introMarkText}>A</Text></View>
            <View style={styles.introCopy}>
              <Text style={styles.introTitle}>Secure administration of clinical access</Text>
              <Text style={styles.introBody}>
                Argus provides an administrator workspace for managing clinician accounts and supporting the controlled operation of the retinal screening application. Administrative actions help ensure that clinical access is provisioned and maintained deliberately.
              </Text>
            </View>
          </View>
          <View style={styles.cardGrid}>
            <InfoCard title="Administrator responsibilities">
              <Bullet>Create clinician accounts for authorized clinical staff.</Bullet>
              <Bullet>Review account status and deactivate access when it is no longer appropriate.</Bullet>
              <Bullet>Reactivate eligible accounts and reset clinician passwords when required.</Bullet>
              <Bullet>Protect administrator credentials and follow organizational access-control procedures.</Bullet>
            </InfoCard>
            <InfoCard title="Clinical and data boundaries">
              <Text style={styles.body}>
                Administrator account-management privileges do not replace clinical responsibilities. Clinical interpretation and review remain with authorized clinicians. Use only the access necessary for your administrative duties and follow your organization's privacy and governance policies.
              </Text>
            </InfoCard>
          </View>
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Protect privileged access</Text>
            <Text style={styles.noticeBody}>
              Keep administrator credentials private, use strong passwords, and promptly review or remove access that is no longer required. Password resets should be communicated securely to the intended account holder.
            </Text>
          </View>
        </>
      ) : (
        <>
          <InfoCard title="Managing clinician accounts">
            <View style={styles.steps}>
              <View style={styles.step}>
                <Text style={styles.stepNumber}>01</Text>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>Create an account</Text>
                  <Text style={styles.body}>Open Clinician accounts, enter a unique username, optionally provide an email address, and set a temporary password. Public registration remains patient-only.</Text>
                </View>
              </View>
              <View style={styles.step}>
                <Text style={styles.stepNumber}>02</Text>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>Review account status</Text>
                  <Text style={styles.body}>Use the registered clinicians list to check which accounts are active. Refresh the list after changes or when you need the latest status.</Text>
                </View>
              </View>
              <View style={styles.step}>
                <Text style={styles.stepNumber}>03</Text>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>Change access</Text>
                  <Text style={styles.body}>Deactivate an account when access should be suspended. Reactivate it only after confirming that access is authorized.</Text>
                </View>
              </View>
              <View style={styles.step}>
                <Text style={styles.stepNumber}>04</Text>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>Reset a password</Text>
                  <Text style={styles.body}>Choose Reset password for the intended clinician, enter a new password that meets the application's password requirements, and save it. Share the new credential through a secure channel.</Text>
                </View>
              </View>
            </View>
          </InfoCard>
          <InfoCard title="Frequently asked questions">
            <Question question="Can someone register themselves as a clinician?" answer="No. Public registration creates patient accounts. Clinician accounts are provisioned through the administrator workspace." />
            <Question question="What happens when I deactivate an account?" answer="The clinician account is marked inactive and cannot be used for normal access while it remains deactivated. Reactivate it only when the person is authorized to use Argus again." />
            <Question question="Does resetting a clinician password keep existing sessions active?" answer="The password-reset workflow is designed to revoke existing authentication tokens. The clinician will need to sign in again with the new password." />
            <Question question="Where do I manage my own password?" answer="Open Settings and use the change-password section. You will need your current password and must confirm the new password." />
            <Question question="Can administrators make clinical decisions?" answer="Account administration is separate from clinical review. Clinical assessments and follow-up decisions should be made by authorized clinicians through the clinical workflow." />
          </InfoCard>
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>If an account change fails</Text>
            <Text style={styles.noticeBody}>
              Check that the account is still available and that your administrator session is active. Do not share passwords in support requests. Follow your organization's IT escalation process if access cannot be restored safely.
            </Text>
          </View>
        </>
      )}
      <Text style={styles.footer}>ARGUS · ADMINISTRATION</Text>
    </ScrollView>
  );
}
