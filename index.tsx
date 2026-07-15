import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useRef, useState } from "react";
import {
    FlatList,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { io, Socket } from "socket.io-client";
import PongGame from "../components/PongGame";

const SERVER_URL = "https://dinosaurstalk.onrender.com";

type Message = {
  id: string;
  sender: "admin" | "player";
  text: string;
  createdAt: number;
};

export default function ChatScreen() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [showGame, setShowGame] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function setup() {
      let deviceId = await AsyncStorage.getItem("deviceId");

      const socket = io(SERVER_URL, { transports: ["websocket"] });
      socketRef.current = socket;

      socket.on("connect", () => {
        if (!isMounted) return;
        setConnected(true);
        socket.emit("identify", { deviceId });
      });

      socket.on("identified", async (data) => {
        if (!isMounted) return;
        await AsyncStorage.setItem("deviceId", data.deviceId);
        setConversationId(data.conversationId);
      });

      socket.on("chat:history", ({ messages: history }) => {
        if (!isMounted) return;
        setMessages(history);
      });

      socket.on("chat:message", ({ message }) => {
        if (!isMounted) return;
        setMessages((prev) => [...prev, message]);
      });

      socket.on("disconnect", () => {
        if (!isMounted) return;
        setConnected(false);
      });
    }

    setup();

    return () => {
      isMounted = false;
      socketRef.current?.disconnect();
    };
  }, []);

  const handleSend = () => {
    if (!inputText.trim() || !conversationId || !socketRef.current) return;
    socketRef.current.emit("chat:send", {
      conversationId,
      text: inputText.trim(),
    });
    setInputText("");
  };

  if (showGame && socketRef.current) {
    return (
      <PongGame
        socket={socketRef.current}
        role="player"
        onClose={() => setShowGame(false)}
      />
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.header}>
        <Text style={styles.headerText}>
          {connected ? "연결됨" : "연결 중..."}
        </Text>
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
              item.sender === "player"
                ? styles.bubbleMine
                : styles.bubbleTheirs,
            ]}
          >
            <Text style={styles.bubbleText}>{item.text}</Text>
          </View>
        )}
      />

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={inputText}
          onChangeText={setInputText}
          placeholder="메시지 입력..."
          onSubmitEditing={handleSend}
        />
        <Pressable style={styles.sendButton} onPress={handleSend}>
          <Text style={styles.sendButtonText}>전송</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F9FAFB" },
  header: {
    paddingTop: 50,
    paddingBottom: 12,
    paddingHorizontal: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  headerText: { fontSize: 14, color: "#6B7280" },
  gameButton: {
    backgroundColor: "#EEF2FF",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  gameButtonText: { color: "#4F46E5", fontWeight: "700", fontSize: 13 },
  list: { flex: 1, paddingHorizontal: 12, paddingTop: 12 },
  bubble: {
    maxWidth: "75%",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    marginBottom: 8,
  },
  bubbleMine: { alignSelf: "flex-end", backgroundColor: "#4F46E5" },
  bubbleTheirs: { alignSelf: "flex-start", backgroundColor: "#E5E7EB" },
  bubbleText: { color: "#111827", fontSize: 15 },
  inputRow: {
    flexDirection: "row",
    padding: 12,
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E5E7EB",
  },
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
});
