import Constants from "expo-constants";
import * as Device from "expo-device";
import * as ImagePicker from "expo-image-picker";
import * as Notifications from "expo-notifications";
import { useEffect, useRef, useState } from "react";
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { io, Socket } from "socket.io-client";
import PongGame from "../components/PongGame";

const SERVER_URL = "https://dinosaurstalk.onrender.com";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

type Message = {
  id: string;
  sender: "admin" | "player";
  type: "text" | "image";
  text: string;
  imageUrl: string | null;
  createdAt: number;
};

type ConversationSummary = {
  conversationId: string;
  nickname: string;
  lastMessageText: string;
  lastMessageAt: number;
};

async function registerForPushNotifications(): Promise<string | null> {
  if (!Device.isDevice) return null;

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== "granted") return null;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
  return tokenData.data;
}

export default function AdminScreen() {
  const insets = useSafeAreaInsets();
  const [connected, setConnected] = useState(false);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState("");
  const [showGame, setShowGame] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const socket = io(SERVER_URL, { transports: ["websocket"] });
    socketRef.current = socket;

    socket.on("connect", async () => {
      setConnected(true);
      socket.emit("identify", { deviceId: "ADMIN" });
      socket.emit("admin:list_conversations");

      try {
        const pushToken = await registerForPushNotifications();
        if (pushToken) {
          socket.emit("register_push_token", { deviceId: "ADMIN", pushToken });
        }
      } catch (err) {
        console.log("푸시 알림 등록 건너뜀", err);
      }
    });

    socket.on("admin:conversations", (list: ConversationSummary[]) => {
      setConversations(list);
    });

    socket.on("chat:history", ({ messages: history }) => {
      setMessages(history);
    });

    socket.on("chat:message", () => {
      socket.emit("admin:list_conversations");
    });

    socket.on("disconnect", () => setConnected(false));

    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const handler = ({
      conversationId,
      message,
    }: {
      conversationId: string;
      message: Message;
    }) => {
      if (conversationId === selectedConvId) {
        setMessages((prev) => [...prev, message]);
      }
    };

    socket.on("chat:message", handler);
    return () => {
      socket.off("chat:message", handler);
    };
  }, [selectedConvId]);

  const openConversation = (conversationId: string) => {
    setSelectedConvId(conversationId);
    setMessages([]);
    socketRef.current?.emit("admin:open_conversation", { conversationId });
  };

  const handleSend = () => {
    if (!inputText.trim() || !selectedConvId || !socketRef.current) return;
    socketRef.current.emit("chat:send", {
      conversationId: selectedConvId,
      text: inputText.trim(),
    });
    setInputText("");
  };

  const handlePickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (result.canceled || !selectedConvId || !socketRef.current) return;

    setUploading(true);
    try {
      const asset = result.assets[0];
      const formData = new FormData();

      if (Platform.OS === "web") {
        const response = await fetch(asset.uri);
        const blob = await response.blob();
        formData.append("file", blob, asset.fileName || "photo.jpg");
      } else {
        formData.append("file", {
          uri: asset.uri,
          name: asset.fileName || `photo_${Date.now()}.jpg`,
          type: asset.mimeType || "image/jpeg",
        } as any);
      }

      const uploadRes = await fetch(`${SERVER_URL}/upload`, {
        method: "POST",
        body: formData,
      });
      const data = await uploadRes.json();

      socketRef.current.emit("chat:send", {
        conversationId: selectedConvId,
        imageUrl: data.url,
      });
    } catch (err) {
      console.error("이미지 업로드 실패", err);
    } finally {
      setUploading(false);
    }
  };

  if (showGame && socketRef.current) {
    return (
      <PongGame
        socket={socketRef.current}
        role="admin"
        onClose={() => setShowGame(false)}
      />
    );
  }

  if (!selectedConvId) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          <Text style={styles.headerTitle}>대화 목록</Text>
          <Text style={styles.headerSub}>
            {connected ? "연결됨" : "연결 중..."}
          </Text>
        </View>
        <FlatList
          data={conversations}
          keyExtractor={(item) => item.conversationId}
          renderItem={({ item }) => (
            <Pressable
              style={styles.convRow}
              onPress={() => openConversation(item.conversationId)}
            >
              <Text style={styles.convName}>{item.nickname}</Text>
              <Text style={styles.convLast} numberOfLines={1}>
                {item.lastMessageText || "(대화 없음)"}
              </Text>
            </Pressable>
          )}
          ListEmptyComponent={
            <Text style={styles.emptyText}>아직 대화한 유저가 없어요</Text>
          }
        />
        <Pressable
          style={[
            styles.refreshButton,
            { marginBottom: Math.max(16, insets.bottom) },
          ]}
          onPress={() => socketRef.current?.emit("admin:list_conversations")}
        >
          <Text style={styles.refreshButtonText}>새로고침</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={() => setSelectedConvId(null)}>
          <Text style={styles.backButton}>{"< 목록으로"}</Text>
        </Pressable>
        <Pressable style={styles.gameButton} onPress={() => setShowGame(true)}>
          <Text style={styles.gameButtonText}>🏓 퐁게임</Text>
        </Pressable>
      </View>

      <FlatList
        style={styles.list}
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View
            style={[
              styles.bubble,
              item.sender === "admin" ? styles.bubbleMine : styles.bubbleTheirs,
              item.type === "image" && styles.bubbleImage,
            ]}
          >
            {item.type === "image" && item.imageUrl ? (
              <Pressable onPress={() => setPreviewUrl(item.imageUrl)}>
                <Image
                  source={{ uri: `${SERVER_URL}${item.imageUrl}` }}
                  style={styles.messageImage}
                  resizeMode="cover"
                />
              </Pressable>
            ) : (
              <Text style={styles.bubbleText}>{item.text}</Text>
            )}
          </View>
        )}
      />

      <View
        style={[
          styles.inputRow,
          { paddingBottom: Math.max(12, insets.bottom) },
        ]}
      >
        <Pressable
          style={styles.attachButton}
          onPress={handlePickImage}
          disabled={uploading}
        >
          <Text style={styles.attachButtonText}>{uploading ? "⏳" : "📷"}</Text>
        </Pressable>
        <TextInput
          style={styles.input}
          value={inputText}
          onChangeText={setInputText}
          placeholder="답장 입력..."
          onSubmitEditing={handleSend}
        />
        <Pressable style={styles.sendButton} onPress={handleSend}>
          <Text style={styles.sendButtonText}>전송</Text>
        </Pressable>
      </View>

      <Modal
        visible={!!previewUrl}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewUrl(null)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setPreviewUrl(null)}
        >
          {previewUrl && (
            <Image
              source={{ uri: `${SERVER_URL}${previewUrl}` }}
              style={styles.fullImage}
              resizeMode="contain"
            />
          )}
          <Pressable
            style={styles.closeButton}
            onPress={() => setPreviewUrl(null)}
          >
            <Text style={styles.closeButtonText}>✕</Text>
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F9FAFB" },
  header: {
    paddingBottom: 12,
    paddingHorizontal: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  headerTitle: { fontSize: 18, fontWeight: "700", color: "#111827" },
  headerSub: { fontSize: 12, color: "#6B7280", marginTop: 2 },
  backButton: { fontSize: 15, color: "#4F46E5", fontWeight: "600" },
  gameButton: {
    backgroundColor: "#EEF2FF",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  gameButtonText: { color: "#4F46E5", fontWeight: "700", fontSize: 13 },
  convRow: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  convName: { fontSize: 16, fontWeight: "600", color: "#111827" },
  convLast: { fontSize: 13, color: "#6B7280", marginTop: 2 },
  emptyText: { textAlign: "center", color: "#9CA3AF", marginTop: 40 },
  refreshButton: {
    marginHorizontal: 16,
    marginTop: 16,
    backgroundColor: "#4F46E5",
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
  },
  refreshButtonText: { color: "#FFFFFF", fontWeight: "700" },
  list: { flex: 1, paddingHorizontal: 12, paddingTop: 12 },
  bubble: {
    maxWidth: "75%",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    marginBottom: 8,
  },
  bubbleImage: { padding: 4 },
  bubbleMine: { alignSelf: "flex-end", backgroundColor: "#4F46E5" },
  bubbleTheirs: { alignSelf: "flex-start", backgroundColor: "#E5E7EB" },
  bubbleText: { color: "#111827", fontSize: 15 },
  messageImage: { width: 200, height: 200, borderRadius: 12 },
  inputRow: {
    flexDirection: "row",
    paddingTop: 12,
    paddingHorizontal: 12,
    gap: 8,
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
  },
  attachButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },
  attachButtonText: { fontSize: 18 },
  input: {
    flex: 1,
    backgroundColor: "#F3F4F6",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
  },
  sendButton: {
    backgroundColor: "#4F46E5",
    borderRadius: 999,
    paddingHorizontal: 20,
    justifyContent: "center",
  },
  sendButtonText: { color: "#FFFFFF", fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.9)",
    alignItems: "center",
    justifyContent: "center",
  },
  fullImage: { width: "100%", height: "80%" },
  closeButton: {
    position: "absolute",
    top: 50,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeButtonText: { color: "#FFFFFF", fontSize: 20, fontWeight: "700" },
});
