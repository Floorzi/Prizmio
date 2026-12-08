// Search sheet: choose a color for a Compare slot.
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ChipGrid from "../src/components/ChipGrid";
import { T } from "../src/components/ui";
import { COLORS, colorsByIds, search } from "../src/data";
import { useStore } from "../src/store";
import { F, PAD, R, S, useT } from "../src/theme";

export default function Pick() {
  const { slot } = useLocalSearchParams();
  const t = useT(), insets = useSafeAreaInsets(), { saved, compare, setCompareAt } = useStore();
  const [q, setQ] = useState(""), dq = useDeferredValue(q);
  // Before you type: your saved colors first, then everything.
  const start = useMemo(() => { const s = colorsByIds(saved), ids = new Set(saved); return [...s, ...COLORS.filter((c) => !ids.has(c.id))]; }, [saved]);
  const data = useMemo(() => (dq.trim() ? search(COLORS, dq) : start).filter((c) => !compare.includes(c.id)), [dq, start, compare]);
  const choose = useCallback((c) => { setCompareAt(Number(slot) || 0, c.id); router.back(); }, [slot, setCompareAt]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: 14 }}>
      <View style={{ paddingHorizontal: PAD, paddingBottom: 10, gap: 10, borderBottomWidth: 1, borderBottomColor: t.line }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
          <T v="title">Add a color</T>
          <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button"><T v="small" w="s" style={{ textDecorationLine: "underline", paddingBottom: 3 }}>Cancel</T></Pressable>
        </View>
        <View style={{ height: 48, borderRadius: R, borderWidth: 1, borderColor: t.ink, backgroundColor: t.panel }}>
          <TextInput value={q} onChangeText={setQ} autoFocus placeholder="Search colors" placeholderTextColor={t.mut} autoCorrect={false} autoCapitalize="none" returnKeyType="search" accessibilityLabel="Search colors by name or number"
            style={{ flex: 1, paddingHorizontal: 14, fontFamily: F.r, fontSize: S.body, color: t.ink, outlineStyle: "none" }} />
        </View>
      </View>
      <ChipGrid data={data} onPressChip={choose} bottom={insets.bottom + 24} empty={<View style={{ padding: PAD, paddingTop: 40 }}><T mut>No match for "{q.trim()}".</T></View>} />
    </View>
  );
}
