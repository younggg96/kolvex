// The stock page's pinned glass Back, for a Page's `floatingHeader`. Pages that use it hide the
// native bar (`<Stack.Screen options={{ headerShown: false }} />`), so pushed pages share one
// back style and the dark backdrop runs to the top without a seam under an opaque bar.
import { View } from "react-native";
import { router } from "expo-router";
import { GlassIconButton, phone } from "./UI";

export function BackHeader({ label = "返回" }: { label?: string }) {
  return (
    <View style={{ minHeight: phone(48), justifyContent: "center" }}>
      <GlassIconButton
        icon={{
          ios: "chevron.left",
          android: "chevron_left",
          web: "chevron_left",
        }}
        label={label}
        onPress={() =>
          router.canGoBack() ? router.back() : router.navigate("/")
        }
      />
    </View>
  );
}
