// The Web's ChatHistorySheet (components/chat/ChatHistorySheet.tsx) for wide windows: a
// round history button that slides past conversations in from the left, over the page.
import { useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChatHistoryList } from "./ChatHistoryDrawer";
import { Copy, GlassIconButton } from "./UI";
import { useTheme } from "../lib/theme";

export function ChatHistorySheet({ user }: { user: string }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  return (
    <>
      <GlassIconButton
        icon={{
          ios: "clock.arrow.circlepath",
          android: "history",
          web: "history",
        }}
        label="历史对话"
        onPress={() => setOpen(true)}
      />
      <Modal
        transparent
        animationType="fade"
        visible={open}
        onRequestClose={() => setOpen(false)}
      >
        <View style={{ flex: 1, flexDirection: "row" }}>
          <View
            style={{
              width: 384,
              maxWidth: "85%",
              paddingTop: Math.max(20, insets.top),
              paddingBottom: insets.bottom,
              borderTopRightRadius: 28,
              borderBottomRightRadius: 28,
              borderRightWidth: 1,
              borderColor: t.rim,
              backgroundColor: t.background,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingLeft: 20,
                paddingRight: 16,
                paddingBottom: 8,
              }}
            >
              <Copy size={16} bold>
                历史对话
              </Copy>
              <GlassIconButton
                icon={{ ios: "xmark", android: "close", web: "close" }}
                label="关闭"
                onPress={() => setOpen(false)}
              />
            </View>
            {open && (
              <ChatHistoryList
                compact
                user={user}
                topPadding={4}
                bottomPadding={24}
                onOpen={(id) => {
                  setOpen(false);
                  router.push(`/chat/${encodeURIComponent(id)}`);
                }}
              />
            )}
          </View>
          {/* The dimmed page beside the sheet closes it, as the Web sheet's overlay does. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭"
            onPress={() => setOpen(false)}
            style={{ flex: 1, backgroundColor: t.background, opacity: 0.6 }}
          />
        </View>
      </Modal>
    </>
  );
}
