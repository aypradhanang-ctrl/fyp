import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { LineChart } from "react-native-chart-kit";
import {
  RTCPeerConnection,
  RTCSessionDescription,
} from "react-native-webrtc";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import CameraView from "./components/CameraView";
import FeedingControl from "./components/FeedingControl";
import FishCompatibility from "./components/FishCompatibility";
import SensorCard from "./components/SensorCard";
import fishData from "./fish_compatibility_corrected.json";
import { supabase } from "./lib/supabase";

const CAMERA_TOKEN = process.env.EXPO_PUBLIC_CAMERA_TOKEN || "";

const formatSensorReading = (row) => {
  const ph = Number(row?.ph);
  const temperature = Number(row?.temperature);
  const lightIntensity = Number(row?.light_intensity);

  if (
    !row ||
    Number.isNaN(ph) ||
    Number.isNaN(temperature) ||
    Number.isNaN(lightIntensity)
  ) {
    return null;
  }

  return {
    pH: ph.toFixed(1),
    temperature: temperature.toFixed(1),
    lightIntensity: Math.floor(lightIntensity).toString(),
    pHValue: ph,
    temperatureValue: temperature,
    lightIntensityValue: lightIntensity,
    lastUpdated: row.created_at
      ? new Date(row.created_at).toLocaleTimeString()
      : new Date().toLocaleTimeString(),
    recordedAt: row.created_at || new Date().toISOString(),
  };
};

const getLatestValidSensorReading = (rows = []) => {
  for (const row of rows) {
    const formatted = formatSensorReading(row);
    if (formatted) {
      return formatted;
    }
  }

  return null;
};

const SENSOR_REFRESH_MS = 3000;
const HISTORY_LIMIT = 20;
const chartWidth = Dimensions.get("window").width - 84;
const ADMIN_USERS = [
  {
    id: "USR-001",
    name: "Ayush Pradhanang",
    email: "baka20261@gmail.com",
    role: "Primary User",
    deviceIds: ["AQ-001"],
  },
  {
    id: "USR-002",
    name: "Sujan Karki",
    email: "sujan.demo@iams.app",
    role: "Family Viewer",
    deviceIds: ["AQ-002"],
  },
  {
    id: "USR-003",
    name: "Anisha Sharma",
    email: "anisha.demo@iams.app",
    role: "Care Assistant",
    deviceIds: ["AQ-003"],
  },
];

const ADMIN_DEVICES = [
  {
    id: "AQ-001",
    name: "Main Lobby Aquarium",
    owner: "Ayush Pradhanang",
    status: "Online",
    location: "Kathmandu Lab",
    camera: "Connected",
    lastSync: "11:35 AM",
  },
  {
    id: "AQ-002",
    name: "Betta Care Tank",
    owner: "Sujan Karki",
    status: "Warning",
    location: "Remote Demo Site",
    camera: "Offline",
    lastSync: "11:12 AM",
  },
  {
    id: "AQ-003",
    name: "Community Tank",
    owner: "Anisha Sharma",
    status: "Online",
    location: "Research Corner",
    camera: "Connected",
    lastSync: "11:28 AM",
  },
];

const getMetricStatus = (value, min, max) => {
  const numericValue = Number(value);
  if (Number.isNaN(numericValue)) {
    return "No data";
  }
  return numericValue >= min && numericValue <= max ? "Normal" : "Warning";
};

const LoginScreen = ({ onLogin }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authRole, setAuthRole] = useState("user");

  useEffect(() => {
    if (authRole === "admin" && isRegisterMode) {
      setIsRegisterMode(false);
    }
  }, [authRole, isRegisterMode]);

  const handleSubmit = async () => {
    if (!email.trim() || !password.trim()) {
      setAuthError("Please enter both email and password.");
      return;
    }

    setIsSubmitting(true);
    setAuthError("");

    try {
      if (isRegisterMode) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });

        if (error) {
          throw error;
        }

        if (!data.session) {
          Alert.alert(
            "Check your email",
            "Supabase may require email confirmation before you can log in."
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) {
          throw error;
        }
      }

      onLogin?.(authRole);
    } catch (error) {
      setAuthError(error.message || "Authentication failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={styles.authScreen}>
      <View style={styles.authCard}>
        <View style={styles.authHero}>
          <View style={styles.authLogoBadge}>
            <MaterialCommunityIcons name="fishbowl" size={30} color="#0f7ea5" />
          </View>
          <Text style={styles.authEyebrow}>Smart Aquarium Control</Text>
        </View>

        <Text style={styles.authTitle}>IAMS</Text>
        <View style={styles.authRoleTabs}>
          <TouchableOpacity
            style={[
              styles.authRoleTab,
              authRole === "user" && styles.authRoleTabActive,
            ]}
            onPress={() => setAuthRole("user")}
          >
            <MaterialCommunityIcons
              name="account-outline"
              size={15}
              color={authRole === "user" ? "#1b6b8f" : "#6f8796"}
            />
            <Text
              style={[
                styles.authRoleTabText,
                authRole === "user" && styles.authRoleTabTextActive,
              ]}
            >
              User Login
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.authRoleTab,
              authRole === "admin" && styles.authRoleTabActive,
            ]}
            onPress={() => setAuthRole("admin")}
          >
            <MaterialCommunityIcons
              name="shield-account-outline"
              size={15}
              color={authRole === "admin" ? "#1b6b8f" : "#6f8796"}
            />
            <Text
              style={[
                styles.authRoleTabText,
                authRole === "admin" && styles.authRoleTabTextActive,
              ]}
            >
              Admin Login
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.authSubtitle}>
          {isRegisterMode
            ? "Create your account to monitor aquarium health, feeding, and camera access."
            : authRole === "admin"
              ? "Sign in as an administrator to review users, devices, alerts, and future multi-aquarium controls."
              : "Sign in to open your intelligent aquarium dashboard and live device controls."}
        </Text>

        <View style={styles.authHighlights}>
          <View style={styles.authHighlightPill}>
            <MaterialCommunityIcons name="chart-line" size={14} color="#1b6b8f" />
            <Text style={styles.authHighlightText}>Live sensor data</Text>
          </View>
          <View style={styles.authHighlightPill}>
            <MaterialCommunityIcons name="food-drumstick" size={14} color="#1b6b8f" />
            <Text style={styles.authHighlightText}>Remote feeding</Text>
          </View>
          <View style={styles.authHighlightPill}>
            <MaterialCommunityIcons name="camera-wireless" size={14} color="#1b6b8f" />
            <Text style={styles.authHighlightText}>Camera control</Text>
          </View>
        </View>

        {authError ? <Text style={styles.errorText}>{authError}</Text> : null}

        <TextInput
          style={styles.authInput}
          value={email}
          onChangeText={setEmail}
          placeholder="Email"
          placeholderTextColor="#7a95a6"
          autoCapitalize="none"
          keyboardType="email-address"
        />

        <TextInput
          style={styles.authInput}
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          placeholderTextColor="#7a95a6"
          secureTextEntry
        />

        <TouchableOpacity
          style={[styles.authButton, isSubmitting && styles.disabledButton]}
          onPress={handleSubmit}
          disabled={isSubmitting}
        >
          <Text style={styles.authButtonText}>
            {isSubmitting
              ? "Please wait..."
              : isRegisterMode
                ? "Create Account"
                : "Login"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.authToggle}
          onPress={() => setIsRegisterMode((current) => !current)}
          disabled={authRole === "admin"}
        >
          <Text style={styles.authToggleText}>
            {authRole === "admin"
              ? "Admin registration is disabled in this prototype"
              : isRegisterMode
              ? "Already have an account? Login"
              : "Need an account? Register"}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const DashboardScreen = ({ onLogout, session, initialScreen = "dashboard" }) => {
  const [sensorData, setSensorData] = useState({
    pH: "--",
    temperature: "--",
    lightIntensity: "--",
    lastUpdated: "Not updated yet",
  });
  const [thresholds, setThresholds] = useState({
    pHMin: "6.5",
    pHMax: "8.5",
    temperatureMin: "18",
    temperatureMax: "30",
    lightMin: "300",
    lightMax: "800",
  });
  const [customCycles, setCustomCycles] = useState("3");
  const [isFeeding, setIsFeeding] = useState(false);
  const [stream, setStream] = useState(null);
  const [rpiIP, setRpiIP] = useState("172.20.10.6");
  const [syncError, setSyncError] = useState("");
  const [sensorHistory, setSensorHistory] = useState([]);
  const [selectedTrend, setSelectedTrend] = useState("pH");
  const [notifications, setNotifications] = useState([]);
  const [activeScreen, setActiveScreen] = useState(initialScreen);
  const [savedThresholds, setSavedThresholds] = useState({
    pHMin: "6.5",
    pHMax: "8.5",
    temperatureMin: "18",
    temperatureMax: "30",
    lightMin: "300",
    lightMax: "800",
  });
  const [thresholdSaveMessage, setThresholdSaveMessage] = useState("");
  const pc = useRef(null);
  const activeAlertKeysRef = useRef(new Set());

  const getRpiServer = () => `http://${rpiIP}:5000`;
  const [selectedFish, setSelectedFish] = useState("");

  useEffect(() => {
    setActiveScreen(initialScreen);
  }, [initialScreen]);

  const fishList = Object.keys(fishData);
  const compatibleFish = selectedFish ? fishData[selectedFish] : [];
  const activeDeviceCount = ADMIN_DEVICES.filter(
    (device) => device.status === "Online"
  ).length;
  const offlineDeviceCount = ADMIN_DEVICES.filter(
    (device) => device.camera === "Offline"
  ).length;
  const totalAssignments = ADMIN_USERS.reduce(
    (count, user) => count + user.deviceIds.length,
    0
  );
  const trendTabs = [
    {
      key: "pH",
      label: "pH",
      chartKey: "pHValue",
      unit: "",
      accent: "#4CAF50",
    },
    {
      key: "temperature",
      label: "Temperature",
      chartKey: "temperatureValue",
      unit: "°C",
      accent: "#2196F3",
    },
    {
      key: "light",
      label: "Light",
      chartKey: "lightIntensityValue",
      unit: " lux",
      accent: "#FFC107",
    },
  ];
  const activeTrend =
    trendTabs.find((tab) => tab.key === selectedTrend) || trendTabs[0];

  const parsedThresholds = {
    pHMin: Number(savedThresholds.pHMin),
    pHMax: Number(savedThresholds.pHMax),
    temperatureMin: Number(savedThresholds.temperatureMin),
    temperatureMax: Number(savedThresholds.temperatureMax),
    lightMin: Number(savedThresholds.lightMin),
    lightMax: Number(savedThresholds.lightMax),
  };

  const updateThreshold = (key, value) => {
    const sanitized = value.replace(/[^0-9.]/g, "");
    setThresholdSaveMessage("");
    setThresholds((current) => ({
      ...current,
      [key]: sanitized,
    }));
  };

  const handleSaveThresholds = () => {
    setSavedThresholds(thresholds);
    setThresholdSaveMessage("Threshold settings saved.");
    Alert.alert("Thresholds Saved", "Your threshold settings were saved.");
  };

  const currentPH = Number(sensorData.pH);
  const currentTemperature = Number(sensorData.temperature);
  const currentLight = Number(sensorData.lightIntensity);
  const addNotification = (
    title,
    message,
    tone = "warning",
    category = "system",
    key = null
  ) => {
    const stampedAt = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    setNotifications((current) => [
      {
        id: `${title}-${Date.now()}`,
        title,
        message,
        tone,
        category,
        alertKey: key,
        stampedAt,
      },
      ...current,
    ].slice(0, 8));
  };

  const liveAlerts = useMemo(() => {
    const nextAlerts = [];

    if (
      !Number.isNaN(currentPH) &&
      (currentPH < parsedThresholds.pHMin || currentPH > parsedThresholds.pHMax)
    ) {
      nextAlerts.push({
        key: "ph",
        title: "pH Alert",
        message: `Current pH ${sensorData.pH} is outside ${savedThresholds.pHMin}-${savedThresholds.pHMax}.`,
        tone: "warning",
      });
    }

    if (
      !Number.isNaN(currentTemperature) &&
      (currentTemperature < parsedThresholds.temperatureMin ||
        currentTemperature > parsedThresholds.temperatureMax)
    ) {
      nextAlerts.push({
        key: "temperature",
        title: "Temperature Alert",
        message: `Current temperature ${sensorData.temperature}°C is outside ${savedThresholds.temperatureMin}-${savedThresholds.temperatureMax}°C.`,
        tone: "warning",
      });
    }

    if (
      !Number.isNaN(currentLight) &&
      (currentLight < parsedThresholds.lightMin ||
        currentLight > parsedThresholds.lightMax)
    ) {
      nextAlerts.push({
        key: "light",
        title: "Light Alert",
        message: `Current light ${sensorData.lightIntensity} lux is outside ${savedThresholds.lightMin}-${savedThresholds.lightMax} lux.`,
        tone: "warning",
      });
    }

    return nextAlerts;
  }, [
    currentPH,
    currentTemperature,
    currentLight,
    parsedThresholds.pHMin,
    parsedThresholds.pHMax,
    parsedThresholds.temperatureMin,
    parsedThresholds.temperatureMax,
    parsedThresholds.lightMin,
    parsedThresholds.lightMax,
    savedThresholds.pHMin,
    savedThresholds.pHMax,
    savedThresholds.temperatureMin,
    savedThresholds.temperatureMax,
    savedThresholds.lightMin,
    savedThresholds.lightMax,
    sensorData.pH,
    sensorData.temperature,
    sensorData.lightIntensity,
  ]);

  const chartConfig = {
    backgroundGradientFrom: "#f8fcff",
    backgroundGradientTo: "#f8fcff",
    decimalPlaces: 1,
    color: (opacity = 1) => `rgba(27, 107, 143, ${opacity})`,
    labelColor: (opacity = 1) => `rgba(91, 113, 129, ${opacity})`,
    fillShadowGradientFrom: "#7fd6f7",
    fillShadowGradientTo: "#7fd6f7",
    fillShadowGradientOpacity: 0.18,
    propsForDots: {
      r: "3",
      strokeWidth: "2",
      stroke: "#1b6b8f",
    },
    propsForBackgroundLines: {
      stroke: "#d9e8f2",
      strokeDasharray: "",
    },
  };

  const buildChartData = (key) => {
    const historyPoints = sensorHistory.map((item) => Number(item[key]) || 0);
    const labels = sensorHistory.map((item, index) =>
      index % 4 === 0
        ? new Date(item.recordedAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })
        : ""
    );

    return {
      labels: labels.length ? labels : [""],
      datasets: [
        {
          data: historyPoints.length ? historyPoints : [0],
          strokeWidth: 2,
        },
      ],
    };
  };

  useEffect(() => {
    const fetchLatestSensorData = async () => {
      const { data: sensorRows, error: sensorError } = await supabase
        .from("sensor_data")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(20);

      if (sensorError) {
        setSyncError("Unable to load the latest sensor reading.");
      } else if (sensorRows?.length > 0) {
        const formattedHistory = sensorRows
          .map(formatSensorReading)
          .filter(Boolean)
          .reverse();
        const formatted = getLatestValidSensorReading(sensorRows);
        setSensorHistory(formattedHistory);
        if (formatted) {
          setSensorData(formatted);
          setSyncError("");
        } else {
          setSyncError("Latest sensor reading is incomplete.");
        }
      }
    };

    fetchLatestSensorData();

    const sensorSubscription = supabase
      .channel("sensor-data")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "sensor_data" },
        (payload) => {
          const formatted = formatSensorReading(payload.new);
          if (formatted) {
            setSensorData(formatted);
            setSensorHistory((previous) =>
              [...previous, formatted].slice(-HISTORY_LIMIT)
            );
            setSyncError("");
          } else {
            setSyncError("Received an invalid sensor update.");
          }
        }
      )
      .subscribe();

    const pollingInterval = setInterval(() => {
      fetchLatestSensorData();
    }, SENSOR_REFRESH_MS);

    return () => {
      clearInterval(pollingInterval);
      supabase.removeChannel(sensorSubscription);
      if (pc.current) {
        pc.current.close();
        pc.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const nextKeys = new Set(liveAlerts.map((alertItem) => alertItem.key));

    liveAlerts.forEach((alertItem) => {
      if (!activeAlertKeysRef.current.has(alertItem.key)) {
        addNotification(
          alertItem.title,
          alertItem.message,
          alertItem.tone,
          "sensor",
          alertItem.key
        );
      }
    });

    setNotifications((current) =>
      current.filter(
        (item) =>
          item.category !== "sensor" ||
          (item.alertKey && nextKeys.has(item.alertKey))
      )
    );

    activeAlertKeysRef.current = nextKeys;
  }, [liveAlerts]);

  const buildFeedPayload = () => {
    const cycles = parseInt(customCycles, 10);
    if (Number.isNaN(cycles) || cycles < 1 || cycles > 20) {
      return { error: "Feeding cycles must be between 1 and 20." };
    }

    return {
      payload: {
        command: "feed",
        cycles,
        processed: false,
      },
    };
  };

  const triggerFeeding = async () => {
    const { payload, error: payloadError } = buildFeedPayload();
    if (payloadError) {
      Alert.alert("Invalid feeding setup", payloadError);
      return;
    }

    setIsFeeding(true);
    try {
      const { error } = await supabase.from("servo_commands").insert([payload]);
      if (error) {
        throw error;
      }

      Alert.alert(
        "Feed queued",
        `${payload.cycles} feed cycles sent to the aquarium controller.`
      );
    } catch (error) {
      console.error(error);
      addNotification(
        "Feeder Command Failed",
        "The feed request could not be delivered to the aquarium controller.",
        "error",
        "feeder"
      );
      Alert.alert("Error", "Failed to start feeding");
    } finally {
      setIsFeeding(false);
    }
  };

  const connectToCamera = async () => {
    try {
      if (pc.current) {
        pc.current.close();
        pc.current = null;
        setStream(null);
      }

      const connection = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      });
      pc.current = connection;

      connection.onicecandidate = (event) => {
        if (event.candidate) {
          console.log("ICE Candidate:", event.candidate);
        }
      };

      connection.ontrack = (event) => {
        console.log("Received track:", event.track.kind);
        setStream(event.streams[0]);
      };

      connection.onconnectionstatechange = () => {
        console.log("Connection state:", connection.connectionState);
      };

      const offer = await connection.createOffer({
        offerToReceiveAudio: false,
        offerToReceiveVideo: true,
      });
      await connection.setLocalDescription(offer);

      const res = await fetch(`${getRpiServer()}/video_feed`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(CAMERA_TOKEN
            ? { Authorization: `Bearer ${CAMERA_TOKEN}` }
            : {}),
        },
        body: JSON.stringify({
          sdp: connection.localDescription.sdp,
          type: connection.localDescription.type,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to fetch answer");
      }

      const answer = await res.json();
      if (!answer.sdp || !answer.type) {
        throw new Error("Invalid answer from server");
      }

      await connection.setRemoteDescription(new RTCSessionDescription(answer));
    } catch (error) {
      console.error("WebRTC Error:", error);
      if (pc.current) {
        pc.current.close();
        pc.current = null;
      }
      setStream(null);
      Alert.alert(
        "Connection Error",
        "Failed to connect to camera: " + error.message
      );
    }
  };

  const disconnectCamera = () => {
    if (pc.current) {
      pc.current.close();
      pc.current = null;
    }
    setStream(null);
  };

  const runCalibrationPlaceholder = (actionLabel) => {
    Alert.alert(
      "Calibration Placeholder",
      `${actionLabel} can be wired to the Raspberry Pi calibration flow later.`
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.topBar}>
        <View style={styles.headerRow}>
          <View style={styles.headerIconShell}>
            <MaterialCommunityIcons name="fish" size={24} color="#2f8bcc" />
          </View>
          <View style={styles.headerTextBlock}>
            <Text style={styles.header}>IAMS</Text>
            <Text style={styles.sessionText}>
              {session?.user?.email || "authenticated user"}
            </Text>
          </View>
        </View>
        <TouchableOpacity
          style={styles.signOutButton}
          onPress={() =>
            setActiveScreen((current) =>
              current === "dashboard" ? "settings" : "dashboard"
            )
          }
        >
          <Text style={styles.signOutButtonText}>
            {activeScreen === "dashboard" ? "Settings" : "Dashboard"}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.screenTabsRow}>
        <TouchableOpacity
          style={[
            styles.screenTabButton,
            activeScreen === "dashboard" && styles.screenTabButtonActive,
          ]}
          onPress={() => setActiveScreen("dashboard")}
        >
          <MaterialCommunityIcons
            name="view-dashboard-outline"
            size={16}
            color={activeScreen === "dashboard" ? "#1b6b8f" : "#6f8796"}
          />
          <Text
            style={[
              styles.screenTabText,
              activeScreen === "dashboard" && styles.screenTabTextActive,
            ]}
          >
            Dashboard
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.screenTabButton,
            activeScreen === "settings" && styles.screenTabButtonActive,
          ]}
          onPress={() => setActiveScreen("settings")}
        >
          <MaterialCommunityIcons
            name="cog-outline"
            size={16}
            color={activeScreen === "settings" ? "#1b6b8f" : "#6f8796"}
          />
          <Text
            style={[
              styles.screenTabText,
              activeScreen === "settings" && styles.screenTabTextActive,
            ]}
          >
            Settings
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.screenTabButton,
            activeScreen === "admin" && styles.screenTabButtonActive,
          ]}
          onPress={() => setActiveScreen("admin")}
        >
          <MaterialCommunityIcons
            name="shield-account-outline"
            size={16}
            color={activeScreen === "admin" ? "#1b6b8f" : "#6f8796"}
          />
          <Text
            style={[
              styles.screenTabText,
              activeScreen === "admin" && styles.screenTabTextActive,
            ]}
          >
            Admin
          </Text>
        </TouchableOpacity>
      </View>

      {activeScreen === "dashboard" ? (
        <>
          {syncError ? <Text style={styles.errorText}>{syncError}</Text> : null}

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <MaterialCommunityIcons
                name="chart-line"
                size={28}
                color="#1b6b8f"
              />
              <Text style={styles.sectionTitle}>Aquarium Monitor</Text>
            </View>

            <Text style={styles.sectionDescription}>
              Live pH, temperature, and light readings from your aquarium.
            </Text>

            <View style={styles.sensorGrid}>
              <SensorCard
                icon="cup-water"
                color="#4CAF50"
                label="pH Level"
                value={sensorData.pH}
                status={getMetricStatus(
                  sensorData.pH,
                  parsedThresholds.pHMin,
                  parsedThresholds.pHMax
                )}
                styles={styles}
              />

              <SensorCard
                icon="thermometer"
                color="#2196F3"
                label="Temperature"
                value={`${sensorData.temperature}°C`}
                status={getMetricStatus(
                  sensorData.temperature,
                  parsedThresholds.temperatureMin,
                  parsedThresholds.temperatureMax
                )}
                styles={styles}
              />

              <SensorCard
                icon="white-balance-sunny"
                color="#FFC107"
                label="Light Intensity"
                value={`${sensorData.lightIntensity} lux`}
                status={getMetricStatus(
                  sensorData.lightIntensity,
                  parsedThresholds.lightMin,
                  parsedThresholds.lightMax
                )}
                styles={styles}
                wide
              />
            </View>

            <View style={styles.notificationsSection}>
              <View style={styles.alertsHeaderRow}>
                <Text style={styles.historyTitle}>Alerts</Text>
                <Text style={styles.alertCountBadge}>
                  {liveAlerts.length
                    ? `${liveAlerts.length} active`
                    : notifications.length
                      ? `${notifications.length} recent`
                      : "All clear"}
                </Text>
              </View>

              <View style={styles.notificationsCard}>
                {notifications.length ? (
                  notifications.map((item, index) => (
                    <View
                      key={item.id}
                      style={[
                        styles.notificationRow,
                        index === notifications.length - 1 &&
                          styles.notificationRowLast,
                      ]}
                    >
                      <View
                        style={[
                          styles.notificationIconShell,
                          item.tone === "error"
                            ? styles.notificationIconShellError
                            : null,
                        ]}
                      >
                        <MaterialCommunityIcons
                          name={
                            item.tone === "error"
                              ? "close-circle"
                              : "bell-alert"
                          }
                          size={18}
                          color={item.tone === "error" ? "#b3261e" : "#c47b00"}
                        />
                      </View>
                      <View style={styles.notificationTextBlock}>
                        <View style={styles.notificationTitleRow}>
                          <Text style={styles.notificationTitle}>
                            {item.title}
                          </Text>
                          <Text style={styles.notificationTime}>
                            {item.stampedAt}
                          </Text>
                        </View>
                        <Text style={styles.notificationMessage}>
                          {item.message}
                        </Text>
                      </View>
                    </View>
                  ))
                ) : liveAlerts.length ? (
                  liveAlerts.map((alertItem, index) => (
                    <View
                      key={alertItem.key}
                      style={[
                        styles.notificationRow,
                        index === liveAlerts.length - 1 &&
                          styles.notificationRowLast,
                      ]}
                    >
                      <View style={styles.notificationIconShell}>
                        <MaterialCommunityIcons
                          name="alert-circle"
                          size={18}
                          color="#c47b00"
                        />
                      </View>
                      <View style={styles.notificationTextBlock}>
                        <View style={styles.notificationTitleRow}>
                          <Text style={styles.notificationTitle}>
                            {alertItem.title}
                          </Text>
                          <Text style={styles.notificationTime}>Live</Text>
                        </View>
                        <Text style={styles.notificationMessage}>
                          {alertItem.message}
                        </Text>
                      </View>
                    </View>
                  ))
                ) : (
                  <Text style={styles.emptyStateText}>
                    Alerts will appear here when a sensor issue or feeder
                    failure is detected.
                  </Text>
                )}
              </View>
            </View>

            <View style={styles.historySection}>
              <Text style={styles.historyTitle}>Recent Trends</Text>
              <Text style={styles.historySubtitle}>
                Last {sensorHistory.length || HISTORY_LIMIT} sensor updates from
                the aquarium.
              </Text>

              <View style={styles.trendTabsRow}>
                {trendTabs.map((tab) => {
                  const isActive = tab.key === activeTrend.key;
                  return (
                    <TouchableOpacity
                      key={tab.key}
                      style={[
                        styles.trendTab,
                        isActive && styles.trendTabActive,
                        isActive && { borderColor: tab.accent },
                      ]}
                      onPress={() => setSelectedTrend(tab.key)}
                    >
                      <Text
                        style={[
                          styles.trendTabText,
                          isActive && styles.trendTabTextActive,
                        ]}
                      >
                        {tab.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.chartCard}>
                <View style={styles.chartHeaderRow}>
                  <Text style={styles.chartTitle}>
                    {activeTrend.label} History
                  </Text>
                  <Text style={styles.chartMetaText}>
                    {sensorHistory.length
                      ? `${sensorHistory.length} points`
                      : "No data"}
                  </Text>
                </View>
                <LineChart
                  data={buildChartData(activeTrend.chartKey)}
                  width={chartWidth}
                  height={210}
                  chartConfig={{
                    ...chartConfig,
                    color: (opacity = 1) =>
                      activeTrend.key === "light"
                        ? `rgba(194, 143, 0, ${opacity})`
                        : `${chartConfig.color(opacity)}`,
                    fillShadowGradientFrom: activeTrend.accent,
                    fillShadowGradientTo: activeTrend.accent,
                  }}
                  bezier
                  withInnerLines
                  withOuterLines={false}
                  fromZero={activeTrend.key === "light"}
                  style={styles.chart}
                />
              </View>

              <View style={styles.recentReadingsCard}>
                <Text style={styles.chartTitle}>Recent Readings</Text>
                {sensorHistory.length ? (
                  sensorHistory
                    .slice(-5)
                    .reverse()
                    .map((reading) => (
                      <View
                        key={reading.recordedAt}
                        style={styles.recentReadingRow}
                      >
                        <Text style={styles.recentReadingTime}>
                          {new Date(reading.recordedAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </Text>
                        <Text style={styles.recentReadingValue}>
                          pH {reading.pH} | {reading.temperature}°C |{" "}
                          {reading.lightIntensity} lux
                        </Text>
                      </View>
                    ))
                ) : (
                  <Text style={styles.emptyStateText}>
                    Waiting for enough sensor history to draw the trend.
                  </Text>
                )}
              </View>
            </View>
          </View>
          <FeedingControl
            customCycles={customCycles}
            setCustomCycles={setCustomCycles}
            isFeeding={isFeeding}
            triggerFeeding={triggerFeeding}
            styles={styles}
          />

          <Text style={styles.updateText}>
            Last updated: {sensorData.lastUpdated}
          </Text>

          <CameraView
            stream={stream}
            connectToCamera={connectToCamera}
            disconnectCamera={disconnectCamera}
            styles={styles}
          />

          <FishCompatibility
            fishList={fishList}
            selectedFish={selectedFish}
            setSelectedFish={setSelectedFish}
            compatibleFish={compatibleFish}
            styles={styles}
          />
        </>
      ) : activeScreen === "settings" ? (
        <>
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <MaterialCommunityIcons
                name="account-circle-outline"
                size={28}
                color="#1b6b8f"
              />
              <Text style={styles.sectionTitle}>Account</Text>
            </View>
            <Text style={styles.sectionDescription}>
              Profile details for the signed-in aquarium operator.
            </Text>
            <View style={styles.settingsInfoCard}>
              <Text style={styles.settingsInfoLabel}>Signed in as</Text>
              <Text style={styles.settingsInfoValue}>
                {session?.user?.email || "authenticated user"}
              </Text>
            </View>
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <MaterialCommunityIcons
                name="raspberry-pi"
                size={28}
                color="#1b6b8f"
              />
              <Text style={styles.sectionTitle}>Device</Text>
            </View>
            <Text style={styles.sectionDescription}>
              Configure how the app connects to the aquarium controller and
              camera service.
            </Text>
            <View style={styles.settingsInfoCard}>
              <Text style={styles.ipInputLabel}>Pi IP Address</Text>
              <TextInput
                style={styles.ipAddressInput}
                value={rpiIP}
                onChangeText={setRpiIP}
                placeholder="e.g. 192.168.1.100"
                placeholderTextColor="#7a95a6"
                keyboardType="numeric"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Text style={styles.settingsHelpText}>
                This IP is used for the Raspberry Pi camera connection.
              </Text>
            </View>
            <View style={styles.settingsInfoRow}>
              <View style={styles.settingsStatusBadge}>
                <MaterialCommunityIcons
                  name={stream ? "camera-wireless" : "camera-off-outline"}
                  size={16}
                  color={stream ? "#2b9348" : "#7b909d"}
                />
                <Text style={styles.settingsStatusText}>
                  {stream ? "Camera connected" : "Camera offline"}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <MaterialCommunityIcons
                name="tune-vertical"
                size={28}
                color="#1b6b8f"
              />
              <Text style={styles.sectionTitle}>Thresholds</Text>
            </View>
            <Text style={styles.sectionDescription}>
              Adjust the acceptable ranges used for live warnings and alerts.
            </Text>

            <View style={styles.thresholdCard}>
              <View style={styles.thresholdRow}>
                <Text style={styles.thresholdLabel}>pH Range</Text>
                <View style={styles.thresholdInputs}>
                  <TextInput
                    style={styles.thresholdInput}
                    value={thresholds.pHMin}
                    onChangeText={(value) => updateThreshold("pHMin", value)}
                    keyboardType="decimal-pad"
                    placeholder="Min"
                    placeholderTextColor="#7a95a6"
                  />
                  <Text style={styles.thresholdDivider}>to</Text>
                  <TextInput
                    style={styles.thresholdInput}
                    value={thresholds.pHMax}
                    onChangeText={(value) => updateThreshold("pHMax", value)}
                    keyboardType="decimal-pad"
                    placeholder="Max"
                    placeholderTextColor="#7a95a6"
                  />
                </View>
              </View>

              <View style={styles.thresholdRow}>
                <Text style={styles.thresholdLabel}>Temperature (°C)</Text>
                <View style={styles.thresholdInputs}>
                  <TextInput
                    style={styles.thresholdInput}
                    value={thresholds.temperatureMin}
                    onChangeText={(value) =>
                      updateThreshold("temperatureMin", value)
                    }
                    keyboardType="decimal-pad"
                    placeholder="Min"
                    placeholderTextColor="#7a95a6"
                  />
                  <Text style={styles.thresholdDivider}>to</Text>
                  <TextInput
                    style={styles.thresholdInput}
                    value={thresholds.temperatureMax}
                    onChangeText={(value) =>
                      updateThreshold("temperatureMax", value)
                    }
                    keyboardType="decimal-pad"
                    placeholder="Max"
                    placeholderTextColor="#7a95a6"
                  />
                </View>
              </View>

              <View style={styles.thresholdRow}>
                <Text style={styles.thresholdLabel}>Light (lux)</Text>
                <View style={styles.thresholdInputs}>
                  <TextInput
                    style={styles.thresholdInput}
                    value={thresholds.lightMin}
                    onChangeText={(value) => updateThreshold("lightMin", value)}
                    keyboardType="decimal-pad"
                    placeholder="Min"
                    placeholderTextColor="#7a95a6"
                  />
                  <Text style={styles.thresholdDivider}>to</Text>
                  <TextInput
                    style={styles.thresholdInput}
                    value={thresholds.lightMax}
                    onChangeText={(value) => updateThreshold("lightMax", value)}
                    keyboardType="decimal-pad"
                    placeholder="Max"
                    placeholderTextColor="#7a95a6"
                  />
                </View>
              </View>

              {thresholdSaveMessage ? (
                <Text style={styles.thresholdSaveMessage}>
                  {thresholdSaveMessage}
                </Text>
              ) : null}

              <TouchableOpacity
                style={styles.thresholdSaveButton}
                onPress={handleSaveThresholds}
              >
                <Text style={styles.thresholdSaveButtonText}>
                  Save Thresholds
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <MaterialCommunityIcons
                name="flask-outline"
                size={28}
                color="#1b6b8f"
              />
              <Text style={styles.sectionTitle}>Calibration</Text>
            </View>
            <Text style={styles.sectionDescription}>
              Prepare future pH calibration tools and maintenance workflows for
              the aquarium controller.
            </Text>
            <View style={styles.settingsInfoCard}>
              <Text style={styles.settingsInfoLabel}>pH Sensor Calibration</Text>
              <Text style={styles.settingsHelpText}>
                Use these demo actions to show how calibration controls can be
                added later for the Raspberry Pi device.
              </Text>
              <TouchableOpacity
                style={styles.secondaryActionButton}
                onPress={() =>
                  runCalibrationPlaceholder("Start pH calibration")
                }
              >
                <Text style={styles.secondaryActionText}>
                  Start pH Calibration
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.secondaryActionButton}
                onPress={() =>
                  runCalibrationPlaceholder("Reset pH calibration")
                }
              >
                <Text style={styles.secondaryActionText}>
                  Reset Calibration
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <MaterialCommunityIcons
                name="logout"
                size={28}
                color="#b3261e"
              />
              <Text style={styles.sectionTitle}>Sign Out</Text>
            </View>
            <Text style={styles.sectionDescription}>
              End the current session and return to the login screen.
            </Text>
            <TouchableOpacity
              style={styles.settingsSignOutButton}
              onPress={onLogout}
            >
              <Text style={styles.settingsSignOutText}>Sign Out</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <>
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <MaterialCommunityIcons
                name="shield-account"
                size={28}
                color="#1b6b8f"
              />
              <Text style={styles.sectionTitle}>Admin Overview</Text>
            </View>
            <Text style={styles.sectionDescription}>
              Future-ready control panel for managing multiple users, devices,
              and assignments under one IAMS administrator.
            </Text>

            <View style={styles.adminSummaryGrid}>
              <View style={styles.adminSummaryCard}>
                <Text style={styles.adminSummaryValue}>{ADMIN_USERS.length}</Text>
                <Text style={styles.adminSummaryLabel}>Users</Text>
              </View>
              <View style={styles.adminSummaryCard}>
                <Text style={styles.adminSummaryValue}>
                  {ADMIN_DEVICES.length}
                </Text>
                <Text style={styles.adminSummaryLabel}>Devices</Text>
              </View>
              <View style={styles.adminSummaryCard}>
                <Text style={styles.adminSummaryValue}>{activeDeviceCount}</Text>
                <Text style={styles.adminSummaryLabel}>Online</Text>
              </View>
              <View style={styles.adminSummaryCard}>
                <Text style={styles.adminSummaryValue}>{totalAssignments}</Text>
                <Text style={styles.adminSummaryLabel}>Assignments</Text>
              </View>
            </View>
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <MaterialCommunityIcons
                name="account-multiple-outline"
                size={28}
                color="#1b6b8f"
              />
              <Text style={styles.sectionTitle}>Managed Users</Text>
            </View>
            <Text style={styles.sectionDescription}>
              Prototype user list showing how one administrator could supervise
              multiple aquarium accounts.
            </Text>

            {ADMIN_USERS.map((user) => (
              <View key={user.id} style={styles.adminListCard}>
                <View style={styles.adminListHeader}>
                  <View style={styles.adminAvatarShell}>
                    <MaterialCommunityIcons
                      name="account"
                      size={18}
                      color="#1b6b8f"
                    />
                  </View>
                  <View style={styles.adminListTextBlock}>
                    <Text style={styles.adminListTitle}>{user.name}</Text>
                    <Text style={styles.adminListSubtitle}>{user.email}</Text>
                  </View>
                  <View style={styles.adminRoleBadge}>
                    <Text style={styles.adminRoleBadgeText}>{user.role}</Text>
                  </View>
                </View>
                <Text style={styles.adminMetaText}>
                  User ID: {user.id} • Assigned devices: {user.deviceIds.join(", ")}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <MaterialCommunityIcons
                name="server-network"
                size={28}
                color="#1b6b8f"
              />
              <Text style={styles.sectionTitle}>Registered Devices</Text>
            </View>
            <Text style={styles.sectionDescription}>
              Each aquarium can be registered as its own device with health,
              camera, and ownership metadata.
            </Text>

            {ADMIN_DEVICES.map((device) => (
              <View key={device.id} style={styles.adminListCard}>
                <View style={styles.adminListHeader}>
                  <View style={styles.adminAvatarShell}>
                    <MaterialCommunityIcons
                      name="fishbowl"
                      size={18}
                      color="#1b6b8f"
                    />
                  </View>
                  <View style={styles.adminListTextBlock}>
                    <Text style={styles.adminListTitle}>{device.name}</Text>
                    <Text style={styles.adminListSubtitle}>
                      {device.id} • {device.location}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.adminRoleBadge,
                      device.status !== "Online" && styles.adminRoleBadgeWarning,
                    ]}
                  >
                    <Text
                      style={[
                        styles.adminRoleBadgeText,
                        device.status !== "Online" &&
                          styles.adminRoleBadgeWarningText,
                      ]}
                    >
                      {device.status}
                    </Text>
                  </View>
                </View>
                <Text style={styles.adminMetaText}>
                  Owner: {device.owner} • Camera: {device.camera} • Last sync:{" "}
                  {device.lastSync}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <MaterialCommunityIcons
                name="link-variant"
                size={28}
                color="#1b6b8f"
              />
              <Text style={styles.sectionTitle}>Admin Actions</Text>
            </View>
            <Text style={styles.sectionDescription}>
              Demo-only controls for the future multi-user management workflow.
            </Text>

            <View style={styles.adminActionStack}>
              <TouchableOpacity
                style={styles.secondaryActionButton}
                onPress={() =>
                  Alert.alert(
                    "Prototype Action",
                    "This can open a user-to-device assignment flow in the full admin version."
                  )
                }
              >
                <Text style={styles.secondaryActionText}>
                  Assign Device to User
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.secondaryActionButton}
                onPress={() =>
                  Alert.alert(
                    "Prototype Action",
                    `Admin can currently review ${offlineDeviceCount} device(s) needing attention.`
                  )
                }
              >
                <Text style={styles.secondaryActionText}>
                  Review Attention Needed
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </>
      )}
    </ScrollView>
  );
};

const App = () => {
  const [session, setSession] = useState(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [preferredScreen, setPreferredScreen] = useState("dashboard");

  useEffect(() => {
    let isMounted = true;

    const bootstrap = async () => {
      const {
        data: { session: initialSession },
      } = await supabase.auth.getSession();

      if (isMounted) {
        setSession(initialSession);
        setIsBootstrapping(false);
      }
    };

    bootstrap();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (isMounted) {
        setSession(nextSession);
        setIsBootstrapping(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      Alert.alert("Logout failed", error.message);
    } else {
      setPreferredScreen("dashboard");
    }
  };

  if (isBootstrapping) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color="#1b3a4b" />
        <Text style={styles.loadingText}>Loading IAMS access...</Text>
      </View>
    );
  }

  if (!session) {
    return (
      <LoginScreen
        onLogin={(role) => {
          setPreferredScreen(role === "admin" ? "admin" : "dashboard");
        }}
      />
    );
  }

  return (
    <DashboardScreen
      onLogout={handleLogout}
      session={session}
      initialScreen={preferredScreen}
    />
  );
};

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#eaf3f9",
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    color: "#1b3a4b",
    fontSize: 16,
  },
  authScreen: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#d6e8f4",
  },
  authCard: {
    backgroundColor: "#fff",
    borderRadius: 28,
    padding: 26,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
    borderWidth: 1,
    borderColor: "#edf5fa",
  },
  authHero: {
    alignItems: "center",
    marginBottom: 10,
  },
  authLogoBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#e7f7fb",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#bfe5ef",
    marginBottom: 12,
  },
  authEyebrow: {
    fontSize: 12,
    fontWeight: "700",
    color: "#0f7ea5",
    letterSpacing: 1.1,
    textTransform: "uppercase",
  },
  authTitle: {
    fontSize: 34,
    fontWeight: "800",
    color: "#16364a",
    marginBottom: 10,
    textAlign: "center",
  },
  authRoleTabs: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  authRoleTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#eef7fb",
    borderRadius: 999,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#d7eaf3",
  },
  authRoleTabActive: {
    backgroundColor: "#ffffff",
    borderColor: "#bfe0ef",
  },
  authRoleTabText: {
    color: "#6f8796",
    fontSize: 13,
    fontWeight: "700",
  },
  authRoleTabTextActive: {
    color: "#1b6b8f",
  },
  authSubtitle: {
    fontSize: 15,
    color: "#4d6574",
    marginBottom: 18,
    textAlign: "center",
    lineHeight: 22,
  },
  authHighlights: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
    marginBottom: 18,
  },
  authHighlightPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#eef7fb",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "#d7eaf3",
  },
  authHighlightText: {
    color: "#32566a",
    fontSize: 12,
    fontWeight: "600",
  },
  authInput: {
    backgroundColor: "#f7fbfd",
    borderWidth: 1,
    borderColor: "#d0dde6",
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    marginBottom: 14,
    color: "#1f3b4d",
  },
  authButton: {
    backgroundColor: "#1b6b8f",
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: "center",
    marginTop: 8,
    shadowColor: "#1b6b8f",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  authButtonText: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "700",
  },
  authToggle: {
    marginTop: 18,
    alignItems: "center",
  },
  authToggleText: {
    color: "#1b6b8f",
    fontSize: 14,
    fontWeight: "600",
  },
  container: {
    padding: 14,
    paddingTop: 18,
    paddingBottom: 60,
    backgroundColor: "#e9f2f9",
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 14,
    backgroundColor: "#f8fcff",
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderWidth: 1,
    borderColor: "#d8e8f2",
    shadowColor: "#7ea2b6",
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    flex: 1,
    paddingRight: 12,
  },
  headerIconShell: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e8f6fc",
    borderWidth: 1,
    borderColor: "#cde8f5",
  },
  headerTextBlock: {
    flex: 1,
  },
  header: {
    fontSize: 28,
    fontWeight: "800",
    color: "#21485c",
    lineHeight: 32,
  },
  signOutButton: {
    backgroundColor: "#e7f2f8",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#d1e5f1",
  },
  signOutButtonText: {
    color: "#426173",
    fontSize: 13,
    fontWeight: "700",
  },
  sessionText: {
    color: "#6e8797",
    marginTop: 6,
    fontSize: 13,
  },
  screenTabsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16,
  },
  screenTabButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#eef6fb",
    borderRadius: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: "#d7e8f2",
  },
  screenTabButtonActive: {
    backgroundColor: "#ffffff",
    borderColor: "#bfe0ef",
  },
  screenTabText: {
    color: "#6f8796",
    fontSize: 14,
    fontWeight: "700",
  },
  screenTabTextActive: {
    color: "#1b6b8f",
  },
  errorText: {
    backgroundColor: "#fdecea",
    color: "#b3261e",
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  sensorGrid: {
    marginTop: 6,
  },
  alertsSection: {
    marginTop: 8,
    marginBottom: 8,
  },
  alertsHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  alertCountBadge: {
    fontSize: 12,
    fontWeight: "700",
    color: "#5d7687",
    backgroundColor: "#eef6fb",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "#d7e8f2",
    overflow: "hidden",
  },
  alertCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#fff9ec",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#f5ddb0",
    marginBottom: 10,
  },
  alertIconShell: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#fff1cc",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  alertTextBlock: {
    flex: 1,
  },
  alertTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#8c5c00",
    marginBottom: 4,
  },
  alertMessage: {
    fontSize: 13,
    color: "#6e5a2c",
    lineHeight: 18,
  },
  alertSuccessCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#edf9f0",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#cfe9d6",
  },
  alertSuccessText: {
    flex: 1,
    fontSize: 13,
    color: "#346147",
    lineHeight: 18,
    fontWeight: "600",
  },
  notificationsSection: {
    marginTop: 4,
    marginBottom: 8,
  },
  notificationsCard: {
    backgroundColor: "#f7fbfd",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#dce9f3",
  },
  notificationRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e5eef4",
  },
  notificationRowLast: {
    paddingBottom: 0,
    marginBottom: 0,
    borderBottomWidth: 0,
  },
  notificationIconShell: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#fff1cc",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  notificationIconShellError: {
    backgroundColor: "#fdecea",
  },
  notificationTextBlock: {
    flex: 1,
  },
  notificationTitleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    marginBottom: 4,
  },
  notificationTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
    color: "#244659",
  },
  notificationTime: {
    fontSize: 11,
    color: "#7890a0",
    fontWeight: "600",
  },
  notificationMessage: {
    fontSize: 13,
    color: "#5c7282",
    lineHeight: 18,
  },
  thresholdSection: {
    marginTop: 4,
    marginBottom: 8,
  },
  thresholdCard: {
    backgroundColor: "#f7fbfd",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#dce9f3",
  },
  thresholdRow: {
    marginBottom: 14,
  },
  thresholdLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: "#244659",
    marginBottom: 8,
  },
  thresholdInputs: {
    flexDirection: "row",
    alignItems: "center",
  },
  thresholdInput: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d0dde6",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#1f3b4d",
  },
  thresholdDivider: {
    marginHorizontal: 10,
    color: "#6d8291",
    fontSize: 13,
    fontWeight: "700",
  },
  thresholdSaveMessage: {
    color: "#2b7a4b",
    fontSize: 13,
    fontWeight: "600",
    marginTop: 4,
    marginBottom: 10,
  },
  thresholdSaveButton: {
    backgroundColor: "#1b6b8f",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 13,
    marginTop: 2,
  },
  thresholdSaveButtonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
  },
  settingsInfoCard: {
    backgroundColor: "#f7fbfd",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#dce9f3",
  },
  settingsInfoRow: {
    marginTop: 12,
  },
  settingsInfoLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#5a7485",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  settingsInfoValue: {
    fontSize: 18,
    fontWeight: "700",
    color: "#244659",
  },
  settingsHelpText: {
    fontSize: 13,
    color: "#6d8291",
    lineHeight: 18,
    marginTop: 4,
  },
  settingsStatusBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 8,
    backgroundColor: "#eef6fb",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#d7e8f2",
  },
  settingsStatusText: {
    color: "#486679",
    fontSize: 13,
    fontWeight: "700",
  },
  settingsSignOutButton: {
    backgroundColor: "#b3261e",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    marginTop: 6,
  },
  settingsSignOutText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  adminSummaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 6,
  },
  adminSummaryCard: {
    width: "47%",
    backgroundColor: "#f7fbfd",
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#dce9f3",
  },
  adminSummaryValue: {
    fontSize: 26,
    fontWeight: "800",
    color: "#1b6b8f",
    marginBottom: 6,
  },
  adminSummaryLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#5a7485",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  adminListCard: {
    backgroundColor: "#f7fbfd",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#dce9f3",
    marginTop: 10,
  },
  adminListHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  adminAvatarShell: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#e8f6fc",
    borderWidth: 1,
    borderColor: "#cde8f5",
  },
  adminListTextBlock: {
    flex: 1,
  },
  adminListTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#244659",
    marginBottom: 2,
  },
  adminListSubtitle: {
    fontSize: 12,
    color: "#6d8291",
    lineHeight: 17,
  },
  adminRoleBadge: {
    backgroundColor: "#e9f6ee",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "#cfe9d6",
  },
  adminRoleBadgeWarning: {
    backgroundColor: "#fff4de",
    borderColor: "#f1d08c",
  },
  adminRoleBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#2b7a4b",
  },
  adminRoleBadgeWarningText: {
    color: "#9b6a00",
  },
  adminMetaText: {
    marginTop: 10,
    fontSize: 13,
    color: "#5c7282",
    lineHeight: 18,
  },
  adminActionStack: {
    gap: 10,
    marginTop: 6,
  },
  historySection: {
    marginTop: 8,
  },
  historyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#1d3d52",
    marginBottom: 4,
  },
  historySubtitle: {
    fontSize: 13,
    color: "#6d8291",
    lineHeight: 18,
    marginBottom: 12,
  },
  trendTabsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 12,
  },
  trendTab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eef6fb",
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#d6e7f1",
  },
  trendTabActive: {
    backgroundColor: "#ffffff",
  },
  trendTabText: {
    color: "#587181",
    fontSize: 13,
    fontWeight: "700",
  },
  trendTabTextActive: {
    color: "#1d3d52",
  },
  chartCard: {
    backgroundColor: "#f7fbfd",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#dce9f3",
  },
  chartHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 2,
  },
  chartTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#244659",
    marginBottom: 8,
    marginLeft: 4,
  },
  chartMetaText: {
    fontSize: 12,
    color: "#7390a1",
    fontWeight: "600",
    marginRight: 4,
  },
  chart: {
    borderRadius: 12,
  },
  recentReadingsCard: {
    backgroundColor: "#f7fbfd",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#dce9f3",
  },
  recentReadingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "#e5eef4",
  },
  recentReadingTime: {
    color: "#5b7181",
    fontSize: 13,
    width: 58,
  },
  recentReadingValue: {
    flex: 1,
    color: "#244659",
    fontSize: 13,
    fontWeight: "500",
    textAlign: "right",
  },
  card: {
    flexDirection: "column",
    backgroundColor: "#fff",
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 12,
    marginBottom: 12,
    width: "100%",
    shadowColor: "#8aa5b8",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 2,
  },
  cardWide: {
    width: "100%",
  },
  cardIconShell: {
    display: "none",
  },
  cardContent: {
    flex: 1,
  },
  label: {
    fontSize: 14,
    color: "#4d5f6d",
    marginBottom: 2,
  },
  value: {
    fontSize: 22,
    fontWeight: "700",
    color: "#243642",
    marginBottom: 2,
  },
  status: {
    fontSize: 12,
    fontWeight: "400",
  },
  statusNormal: {
    color: "#677983",
  },
  statusWarning: {
    color: "#677983",
  },
  feedSection: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 14,
    marginTop: 6,
    marginBottom: 8,
  },
  feedInfoCard: {
    padding: 0,
    marginTop: 0,
  },
  feedInfoTitle: {
    color: "#4d5f6d",
    fontSize: 14,
    fontWeight: "400",
  },
  feedInfoDescription: {
    display: "none",
  },
  feedInfoMeta: {
    display: "none",
  },
  inputSection: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 8,
    paddingHorizontal: 4,
    paddingTop: 0,
    paddingBottom: 8,
    marginTop: 0,
  },
  inputLabel: {
    fontSize: 16,
    color: "#333",
    marginRight: 10,
  },
  input: {
    flex: 1,
    borderBottomWidth: 1,
    borderColor: "#d4dee6",
    fontSize: 16,
    padding: 6,
    color: "#243642",
  },
  feedActionRow: {
    flexDirection: "row",
    alignItems: "stretch",
    marginTop: 14,
    gap: 12,
  },
  primaryActionButton: {
    backgroundColor: "#45b34a",
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginTop: 10,
  },
  primaryActionText: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "700",
  },
  scheduleBox: {
    width: 130,
    backgroundColor: "#f4f8fb",
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: "#d7e3ea",
  },
  scheduleLabel: {
    color: "#587181",
    fontSize: 12,
    marginBottom: 6,
  },
  scheduleInput: {
    fontSize: 22,
    fontWeight: "700",
    color: "#16364a",
    paddingVertical: 0,
  },
  scheduleSuffix: {
    color: "#587181",
    fontSize: 12,
    marginTop: 4,
  },
  secondaryActionButton: {
    backgroundColor: "#eef6fb",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 12,
  },
  secondaryActionText: {
    color: "#1b6b8f",
    fontSize: 16,
    fontWeight: "700",
  },
  disabledButton: {
    opacity: 0.6,
  },
  feedSummaryRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
  },
  summaryTile: {
    flex: 1,
    backgroundColor: "#f7fbfd",
    borderRadius: 12,
    padding: 14,
  },
  summaryTileLabel: {
    color: "#587181",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  summaryTileValue: {
    color: "#16364a",
    fontSize: 20,
    fontWeight: "700",
    marginTop: 6,
  },
  logCard: {
    backgroundColor: "#f7fbfd",
    borderRadius: 12,
    padding: 14,
    marginTop: 10,
  },
  logRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  logTitle: {
    flex: 1,
    color: "#16364a",
    fontSize: 16,
    fontWeight: "700",
  },
  logMeta: {
    color: "#587181",
    marginTop: 6,
    lineHeight: 18,
  },
  pendingBadge: {
    backgroundColor: "#fff3cd",
    color: "#8a6d1f",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: "hidden",
    fontSize: 12,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  historyBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: "hidden",
    fontSize: 12,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  historyBadgeSuccess: {
    backgroundColor: "#dff4e4",
    color: "#1f6b35",
  },
  historyBadgeFailed: {
    backgroundColor: "#fdecea",
    color: "#b3261e",
  },
  emptyStateText: {
    color: "#6b8190",
    fontStyle: "italic",
    marginTop: 4,
  },
  updateText: {
    textAlign: "center",
    marginTop: 4,
    marginBottom: 12,
    color: "#7b909d",
    fontSize: 12,
  },
  cameraContainer: {
    marginTop: 10,
    height: 170,
    backgroundColor: "#000",
    borderRadius: 8,
    overflow: "hidden",
    justifyContent: "center",
  },
  cameraSection: {
    marginTop: 0,
  },
  cameraEmptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 0,
  },
  cameraEmptyTitle: {
    display: "none",
  },
  cameraEmptyText: {
    display: "none",
  },
  cameraButton: {
    backgroundColor: "#2f95e8",
    alignSelf: "stretch",
    alignItems: "center",
    paddingVertical: 9,
    borderRadius: 10,
  },
  cameraButtonText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  cameraButtonDanger: {
    backgroundColor: "#d84848",
  },
  cameraControlRow: {
    marginTop: 12,
  },
  sectionCard: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1d3d52",
  },
  sectionDescription: {
    fontSize: 14,
    color: "#6d8291",
    marginBottom: 12,
    lineHeight: 20,
  },
  video: {
    width: "100%",
    height: "100%",
  },
  picker: {
    backgroundColor: "#fff",
    borderRadius: 10,
    color: "#4d5f6d",
    marginTop: 0,
    marginBottom: 0,
  },
  resultContainer: {
    marginTop: 12,
    backgroundColor: "#f4f9fc",
    borderRadius: 12,
    padding: 14,
  },
  chipGroup: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  compatibilityChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: "#d7eaf3",
  },
  compatibilityChipDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#1b6b8f",
    marginRight: 8,
  },
  compatibilityChipText: {
    color: "#355468",
    fontSize: 14,
    fontWeight: "600",
  },
  dataSectionHeader: {
    marginBottom: 12,
  },
  dataSectionTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: "#1d3d52",
    marginBottom: 4,
  },
  dataSectionSubtitle: {
    fontSize: 14,
    color: "#6d8291",
    lineHeight: 20,
  },
  resultTitle: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 10,
  },
  listItem: {
    fontSize: 16,
    marginVertical: 2,
  },
  noCompatibility: {
    fontStyle: "italic",
    color: "gray",
  },
  ipInputCard: {
    backgroundColor: "#fff",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 12,
    marginBottom: 10,
  },
  ipInputLabel: {
    color: "#576b79",
    fontSize: 14,
    marginBottom: 4,
  },
  ipAddressInput: {
    color: "#243642",
    fontSize: 16,
    borderBottomWidth: 1,
    borderColor: "#d4dee6",
    paddingHorizontal: 0,
    paddingVertical: 4,
  },
  ipAddressText: {
    color: "#576b79",
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
  },
  hiddenIpInput: {
    display: "none",
  },
});

export default App;
