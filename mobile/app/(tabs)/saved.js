// Saved: the colors you put a heart on.
import { View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ChipGrid from "../../src/components/ChipGrid";
import { Btn, T } from "../../src/components/ui";
import { colorsByIds } from "../../src/data";
import { useStore } from "../../src/store";
import { PAD, useT } from "../../src/theme";

export default function Saved() {
  const t = useT(), insets = useSafeAreaInsets(), { saved, ready } = useStore();
  const colors = colorsByIds(saved);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: PAD, paddingTop: 10, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: t.line }}>
        <T v="title">Saved</T>
      </View>
      {ready && !colors.length ? (
        <View style={{ padding: PAD, paddingTop: 28, gap: 20 }}>
          <T mut>No saved colors yet.</T>
          <Btn label="Browse colors" onPress={() => router.navigate("/")} />
        </View>
      ) : <ChipGrid data={colors} />}
    </View>
  );
}
