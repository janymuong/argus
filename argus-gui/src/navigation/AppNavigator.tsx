import React, { useState } from "react";

import {
  Pressable,
  Text,
  View,
} from "react-native";

import {
  NavigationContainer,
  DefaultTheme,
} from "@react-navigation/native";

import {
  createNativeStackNavigator,
} from "@react-navigation/native-stack";

import { useAuth } from "../context/AuthContext";
import type { PatientOption } from "../graphql/predict";

import ScreeningScreen from "../screens/ScreeningScreen";
import ScreeningHistoryScreen from "../screens/ScreeningHistoryScreen";
import AuditLogScreen from "../screens/AuditLogScreen";
import LoginScreen from "../screens/LoginScreen";
import OverviewScreen from "../screens/OverviewScreen";
import PatientOverviewScreen from "../screens/PatientOverviewScreen";
import PatientsScreen from "../screens/PatientsScreen";
import AdminScreen from "../screens/AdminScreen";
import AdminOverviewScreen from "../screens/AdminOverviewScreen";
import PatientAccountsScreen from "../screens/PatientAccountsScreen";
import RegisterScreen from "../screens/RegisterScreen";
import SettingsScreen from "../screens/SettingsScreen";
import PatientInformationScreen from "../screens/PatientInformationScreen";
import ClinicianInformationScreen from "../screens/ClinicianInformationScreen";
import AdminInformationScreen from "../screens/AdminInformationScreen";
import AdminAuditLogScreen from "../screens/AdminAuditLogScreen";

import Logo from "../components/Logo";

import { colors } from "../theme/tokens";
import styles from "./AppNavigator.styles";

const Stack = createNativeStackNavigator();

const navigationTheme = {
  ...DefaultTheme,

  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.surface,
    text: colors.textPrimary,
    border: colors.border,
    notification: colors.accent,
  },
};

/*
 * ---------------------------------------------------------
 * BRAND
 * ---------------------------------------------------------
 */

function BrandBlock({
  patient = false,
}: {
  patient?: boolean;
}) {
  return (
    <View style={styles.brandBlock}>
      <Logo />

      <View style={styles.brandDescriptor}>
        <Text style={styles.brandDescriptorTitle}>
          {patient ? "PATIENT PORTAL" : "CLINICAL SCREENING WORKSPACE"}
        </Text>

        <Text style={styles.brandDescriptorSubtitle}>
          {patient
            ? "Your screening journey"
            : "for diabetic retinopathy"}
        </Text>
      </View>
    </View>
  );
}

/*
 * ---------------------------------------------------------
 * SIDEBAR ITEM
 * ---------------------------------------------------------
 */

function SidebarItem({
  label,
  icon,
  active = false,
  onPress,
}: {
  label: string;
  icon: string;
  active?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.sidebarItem,
        active && styles.sidebarItemActive,
        pressed && styles.sidebarItemPressed,
      ]}
    >
      <View
        style={[
          styles.sidebarIcon,
          active && styles.sidebarIconActive,
        ]}
      >
        <Text
          style={[
            styles.sidebarIconText,
            active && styles.sidebarIconTextActive,
          ]}
        >
          {icon}
        </Text>
      </View>

      <Text
        style={[
          styles.sidebarItemText,
          active && styles.sidebarItemTextActive,
        ]}
      >
        {label}
      </Text>

    </Pressable>
  );
}

/*
 * ---------------------------------------------------------
 * CLINICIAN SIDEBAR
 * ---------------------------------------------------------
 */

function ClinicianSidebar({
  activeSection,
  onHomePress,
  onScreeningPress,
  onHistoryPress,
  onPatientsPress,
  onAuditLogPress,
  onSettingsPress,
  onAboutPress,
  onHelpPress,
  onSignOut,
}: {
  activeSection: "Home" | "Screening" | "History" | "Patients" | "Audit" | "Settings" | "About" | "Help";
  onHomePress: () => void;
  onScreeningPress: () => void;
  onHistoryPress: () => void;
  onPatientsPress: () => void;
  onAuditLogPress: () => void;
  onSettingsPress: () => void;
  onAboutPress: () => void;
  onHelpPress: () => void;
  onSignOut: () => void;
}) {
  return (
    <View style={styles.sidebar}>
      <BrandBlock />

      <View style={styles.sidebarDivider} />

      <View style={styles.navigationSection}>
        <Text style={styles.navigationLabel}>
          WORKSPACE
        </Text>

        <SidebarItem
          label="Home"
          icon="⌂"
          active={activeSection === "Home"}
          onPress={onHomePress}
        />

        <SidebarItem
          label="Screening"
          icon="◎"
          active={activeSection === "Screening"}
          onPress={onScreeningPress}
        />

        <SidebarItem
          label="History"
          icon="◷"
          active={activeSection === "History"}
          onPress={onHistoryPress}
        />
      </View>

      <View style={styles.navigationSection}>
        <Text style={styles.navigationLabel}>
          CLINICAL
        </Text>

        <SidebarItem
          label="Patients"
          icon="♙"
          active={activeSection === "Patients"}
          onPress={onPatientsPress}
        />

        <SidebarItem
          label="Audit log"
          icon="▤"
          active={activeSection === "Audit"}
          onPress={onAuditLogPress}
        />
      </View>

      <View style={styles.navigationSection}>
        <Text style={styles.navigationLabel}>SUPPORT</Text>
        <SidebarItem
          label="About Argus"
          icon="ⓘ"
          active={activeSection === "About"}
          onPress={onAboutPress}
        />
        <SidebarItem
          label="Help"
          icon="?"
          active={activeSection === "Help"}
          onPress={onHelpPress}
        />
      </View>

      <View style={styles.sidebarSpacer} />

      <View style={styles.navigationSection}>
        <Text style={styles.navigationLabel}>
          SYSTEM
        </Text>

        <SidebarItem
          label="Settings"
          icon="⚙"
          active={activeSection === "Settings"}
          onPress={onSettingsPress}
        />
      </View>

      <View style={styles.sidebarDivider} />

      <Pressable
        onPress={onSignOut}
        style={({ pressed }) => [
          styles.signOutButton,
          pressed && styles.signOutButtonPressed,
        ]}
      >
        <View style={styles.signOutIcon}>
          <Text style={styles.signOutIconText}>
            ↪
          </Text>
        </View>

        <Text style={styles.signOutText}>
          Sign out
        </Text>
      </Pressable>
    </View>
  );
}

/*
 * ---------------------------------------------------------
 * PATIENT SIDEBAR
 * ---------------------------------------------------------
 */


function PatientSidebar({
  activeSection,
  onHomePress,
  onHistoryPress,
  onSettingsPress,
  onAboutPress,
  onHelpPress,
  onSignOut,
}: {
  activeSection: "Home" | "History" | "Settings" | "About" | "Help";
  onHomePress: () => void;
  onHistoryPress: () => void;
  onSettingsPress: () => void;
  onAboutPress: () => void;
  onHelpPress: () => void;
  onSignOut: () => void;
}) {

  return (
    <View style={styles.sidebar}>
      <BrandBlock patient />

      <View style={styles.sidebarDivider} />

      <View style={styles.navigationSection}>
        <Text style={styles.navigationLabel}>
          MY PORTAL
        </Text>


        <SidebarItem
          label="Overview"
          icon="⌂"
          active={activeSection === "Home"}
          onPress={onHomePress}
        />



        <SidebarItem
          label="Screening history"
          icon="◷"
          active={activeSection === "History"}
          onPress={onHistoryPress}
        />

        <SidebarItem
          label="Settings"
          icon="⚙"
          active={activeSection === "Settings"}
          onPress={onSettingsPress}
        />

      </View>

      <View style={styles.navigationSection}>
        <Text style={styles.navigationLabel}>
          INFORMATION
        </Text>

        <SidebarItem
          label="About Argus"
          icon="◎"
          active={activeSection === "About"}
          onPress={onAboutPress}
        />

        <SidebarItem
          label="Help"
          icon="?"
          active={activeSection === "Help"}
          onPress={onHelpPress}
        />
      </View>

      <View style={styles.sidebarSpacer} />

      <View style={styles.sidebarDivider} />

      <Pressable
        onPress={onSignOut}
        style={({ pressed }) => [
          styles.signOutButton,
          pressed && styles.signOutButtonPressed,
        ]}
      >
        <View style={styles.signOutIcon}>
          <Text style={styles.signOutIconText}>
            ↪
          </Text>
        </View>

        <Text style={styles.signOutText}>
          Sign out
        </Text>
      </Pressable>
    </View>
  );
}

/*
 * ---------------------------------------------------------
 * TOP BAR
 * ---------------------------------------------------------
 */

function TopBar({
  username,
  role,
  patient = false,
  admin = false,
  activeSection,
}: {
  username: string;
  role: string;
  patient?: boolean;
  admin?: boolean;
  activeSection?: "Home" | "Screening" | "History" | "Patients" | "Audit" | "Clinicians" | "PatientAccounts" | "Overview" | "AdminAudit" | "Settings" | "About" | "Help";

}) {
  const initial =
    username?.charAt(0).toUpperCase() || "U";


  const pageTitle = admin
    ? activeSection === "Settings" ? "Settings"
      : activeSection === "About" ? "About Argus"
        : activeSection === "Help" ? "Help and guidance"
          : activeSection === "PatientAccounts" ? "Patient accounts"
            : activeSection === "AdminAudit" ? "Account activity"
              : activeSection === "Overview" ? "Workspace overview" : "Clinician management"
    : patient
      ? activeSection === "Settings" ? "Settings" : activeSection === "History"
        ? "Screening history"
        : activeSection === "About" ? "About Argus"
          : activeSection === "Help" ? "Help and guidance"
            : "Overview"
      : activeSection === "Screening"
        ? "Retinal screening"
        : activeSection === "History"
          ? "Screening history"
          : activeSection === "Patients"
            ? "Patients"
            : activeSection === "Audit"
              ? "Audit log"
              : activeSection === "Settings"
                ? "Settings"
                : activeSection === "About"
                  ? "About Argus"
                  : activeSection === "Help"
                    ? "Help and guidance"
                    : "Overview";


  return (
    <View style={styles.topBar}>
      <View style={styles.topBarLeft}>
        <Text style={styles.topBarSection}>
          {admin ? "ADMINISTRATION" : patient ? "PATIENT PORTAL" : "CLINICIAN PORTAL"}
        </Text>

        <View style={styles.topBarSeparator} />

        <Text style={styles.topBarPage}>
          {pageTitle}
        </Text>
      </View>

      <View style={styles.topBarRight}>
        <View style={styles.environmentBadge}>
          <View style={styles.environmentDot} />

          <Text style={styles.environmentText}>
            {admin ? "ADMIN MODE" : patient ? "PATIENT MODE" : "CLINICAL MODE"}
          </Text>
        </View>

        <View style={styles.topBarDivider} />

        <View style={styles.userIdentity}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {initial}
            </Text>
          </View>

          <View style={styles.userDetails}>
            <Text
              style={styles.username}
              numberOfLines={1}
            >
              {username}
            </Text>

            <Text style={styles.roleText}>
              {role}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

/*
 * ---------------------------------------------------------
 * CLINICIAN SHELL
 * ---------------------------------------------------------
 */

function ClinicianShell({
  user,
  logout,
}: {
  user: any;
  logout: () => Promise<void>;
}) {
  const [activeSection, setActiveSection] =
    useState<"Home" | "Screening" | "History" | "Patients" | "Audit" | "Settings" | "About" | "Help">("Home");

  // This state is used to pass the selected patient to the ScreeningScreen when navigating from the OverviewScreen. 
  // It allows the clinician to select a patient and then go directly to the screening for that patient.
  const [screeningPatient, setScreeningPatient] =
    useState<PatientOption | null>(null);

  const goHome = () => {
    setActiveSection("Home");
  };

  const goScreening = () => {
    if (user.role === "CLINICIAN") {
      setScreeningPatient(null);
      setActiveSection("Screening");
    }
  };

  const startScreeningForPatient = (patient: PatientOption) => {
    setScreeningPatient(patient);
    setActiveSection("Screening");
  };

  const goHistory = () => {
    setActiveSection("History");
  };

  const goSettings = () => {
    setActiveSection("Settings");
  };

  const goAbout = () => {
    setActiveSection("About");
  };

  const goHelp = () => {
    setActiveSection("Help");
  };

  const goPatients = () => {
    setActiveSection("Patients");
  };

  const goAuditLog = () => {
    setActiveSection("Audit");
  };

  return (
    <View style={styles.appShell}>
      <ClinicianSidebar
        activeSection={activeSection}
        onHomePress={goHome}
        onScreeningPress={goScreening}
        onHistoryPress={goHistory}
        onPatientsPress={goPatients}
        onAuditLogPress={goAuditLog}
        onSettingsPress={goSettings}
        onAboutPress={goAbout}
        onHelpPress={goHelp}
        onSignOut={() => void logout()}
      />

      <View style={styles.mainArea}>
        <TopBar
          username={user.username}
          role={user.role}
          activeSection={activeSection}
        />

        <View style={styles.contentArea}>
          {activeSection === "Screening" && user.role === "CLINICIAN" ? (
            <ScreeningScreen initialPatient={screeningPatient} />
          ) : activeSection === "History" ? (
            <ScreeningHistoryScreen />
          ) : activeSection === "Patients" ? (
            <PatientsScreen onStartScreening={startScreeningForPatient} />
          ) : activeSection === "Audit" ? (
            <AuditLogScreen onOpenHistory={goHistory} />
          ) : activeSection === "Settings" ? (
            <SettingsScreen />
          ) : activeSection === "About" ? (
            <ClinicianInformationScreen page="about" />
          ) : activeSection === "Help" ? (
            <ClinicianInformationScreen page="help" />
          ) : (
            <OverviewScreen
              onOpenScreening={goScreening}
              onOpenHistory={goHistory}
              onOpenPatients={goPatients}
            />
          )}
        </View>
      </View>
    </View>
  );
}

/*
 * ---------------------------------------------------------
 * ADMINISTRATOR SHELL
 * ---------------------------------------------------------
 */

function AdminShell({ user, logout }: { user: any; logout: () => Promise<void> }) {
  const [activeSection, setActiveSection] = useState<"Overview" | "Clinicians" | "PatientAccounts" | "AdminAudit" | "Settings" | "About" | "Help">("Overview");
  return (
    <View style={styles.appShell}>
      <View style={styles.sidebar}>
        <BrandBlock />
        <View style={styles.sidebarDivider} />
        <View style={styles.navigationSection}>
          <Text style={styles.navigationLabel}>ADMINISTRATION</Text>
          <SidebarItem label="Overview" icon="▦" active={activeSection === "Overview"} onPress={() => setActiveSection("Overview")} />
          <SidebarItem label="Clinician accounts" icon="♙" active={activeSection === "Clinicians"} onPress={() => setActiveSection("Clinicians")} />
          <SidebarItem label="Patient accounts" icon="◎" active={activeSection === "PatientAccounts"} onPress={() => setActiveSection("PatientAccounts")} />
          <SidebarItem label="Account activity" icon="▤" active={activeSection === "AdminAudit"} onPress={() => setActiveSection("AdminAudit")} />
        </View>
        <View style={styles.navigationSection}>
          <Text style={styles.navigationLabel}>SUPPORT</Text>
          <SidebarItem label="About Argus" icon="ⓘ" active={activeSection === "About"} onPress={() => setActiveSection("About")} />
          <SidebarItem label="Help" icon="?" active={activeSection === "Help"} onPress={() => setActiveSection("Help")} />
        </View>
        <View style={styles.sidebarSpacer} />
        <View style={styles.navigationSection}>
          <Text style={styles.navigationLabel}>SYSTEM</Text>
          <SidebarItem label="Settings" icon="⚙" active={activeSection === "Settings"} onPress={() => setActiveSection("Settings")} />
        </View>
        <View style={styles.sidebarDivider} />
        <Pressable onPress={() => void logout()} style={styles.signOutButton}>
          <View style={styles.signOutIcon}><Text style={styles.signOutIconText}>↪</Text></View>
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </View>
      <View style={styles.mainArea}>
        <TopBar username={user.username} role={user.role} admin activeSection={activeSection} />
        <View style={styles.contentArea}>
          {activeSection === "Overview" ? <AdminOverviewScreen onOpenClinicians={() => setActiveSection("Clinicians")} onOpenPatients={() => setActiveSection("PatientAccounts")} />
            : activeSection === "Settings" ? <SettingsScreen />
              : activeSection === "About" ? <AdminInformationScreen page="about" />
                : activeSection === "Help" ? <AdminInformationScreen page="help" />
                  : activeSection === "PatientAccounts" ? <PatientAccountsScreen />
                    : activeSection === "AdminAudit" ? <AdminAuditLogScreen />
                      : <AdminScreen />}
        </View>
      </View>
    </View>
  );
}

/*
 * ---------------------------------------------------------
 * PATIENT SHELL
 * ---------------------------------------------------------
 */


function PatientShell({
  user,
  logout,
}: {
  user: any;
  logout: () => Promise<void>;
}) {
  const [activeSection, setActiveSection] =
    useState<"Home" | "History" | "Settings" | "About" | "Help">("Home");

  const goHome = () => {
    setActiveSection("Home");
  };

  const goHistory = () => {
    setActiveSection("History");
  };

  const goSettings = () => {
    setActiveSection("Settings");
  };

  const goAbout = () => {
    setActiveSection("About");
  };

  const goHelp = () => {
    setActiveSection("Help");
  };

  return (
    <View style={styles.appShell}>
      <PatientSidebar
        activeSection={activeSection}
        onHomePress={goHome}
        onHistoryPress={goHistory}
        onSettingsPress={goSettings}
        onAboutPress={goAbout}
        onHelpPress={goHelp}
        onSignOut={() => void logout()}
      />

      <View style={styles.mainArea}>
        <TopBar
          username={user.username}
          role={user.role}
          patient
          activeSection={activeSection}
        />

        <View style={styles.contentArea}>
          {activeSection === "History" ? (
            <ScreeningHistoryScreen />
          ) : activeSection === "Settings" ? (
            <SettingsScreen />
          ) : activeSection === "About" ? (
            <PatientInformationScreen page="about" />
          ) : activeSection === "Help" ? (
            <PatientInformationScreen page="help" />
          ) : (
            <PatientOverviewScreen />
          )}
        </View>
      </View>
    </View>
  );
}


/*
 * ---------------------------------------------------------
 * MAIN NAVIGATOR
 * ---------------------------------------------------------
 */

export default function AppNavigator() {
  const {
    user,
    loading,
    logout,
  } = useAuth();

  if (loading) {
    return null;
  }

  return (
    <NavigationContainer
      theme={navigationTheme}
      documentTitle={{
        formatter: (options) => {
          const screenTitle = options?.title;
          return typeof screenTitle === "string" && screenTitle.trim().length > 0
            ? `${screenTitle} | Argus`
            : "Argus | Retinal Screening";
        },
      }}
    >
      {user ? (
        user.role === "ADMIN" ? (
          <AdminShell
            user={user}
            logout={logout}
          />
        ) : user.role === "PATIENT" ? (
          <PatientShell
            user={user}
            logout={logout}
          />
        ) : (
          <ClinicianShell
            user={user}
            logout={logout}
          />
        )
      ) : (
        <Stack.Navigator
          screenOptions={{
            headerShown: false,

            contentStyle: {
              backgroundColor: colors.background,
            },
          }}
        >
          <Stack.Screen
            name="Login"
            component={LoginScreen}
            options={{ title: "Sign in" }}
          />

          <Stack.Screen
            name="Register"
            component={RegisterScreen}
            options={{ title: "Create account" }}
          />
        </Stack.Navigator>
      )}
    </NavigationContainer>
  );
}
