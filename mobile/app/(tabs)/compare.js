// Compare: two to four colors side by side, in plain words and in numbers.
import { Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ink, fl } from "../../../site/lib/ids.js";
import { verdict, satPct, rgbOf } from "../../../site/lib/words.js";
import Split from "../../src/components/Split";
import { Rule, T } from "../../src/components/ui";
import { colorsByIds } from "../../src/data";
import { MAX_COMPARE, useStore } from "../../src/store";
import { PAD, R, useT } from "../../src/theme";

export default function Compare() {
  const t = useT(), insets = useSafeAreaInsets(), { compare, removeCompare } = useStore();
  const colors = colorsByIds(compare), n = colors.length;
  const add = () => router.push(`/pick?slot=${n}`);
  const rows = [["LRV", (c) => fl(c.lrv)], ["Saturation", (c) => satPct(c.hex) + "%"], ["Hex", (c) => c.hex.toUpperCase()], ["RGB", (c) => rgbOf(c.hex).join(n > 2 ? "\n" : ", ")]];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: insets.top + 10, paddingHorizontal: PAD, paddingBottom: 32, gap: 20 }} showsVerticalScrollIndicator={false}>
      <T v="title">Compare</T>

      {n === 2 ? <Split a={colors[0]} b={colors[1]} /> : null}
      {n > 2 ? <View style={{ flexDirection: "row", height: 320, borderRadius: R, overflow: "hidden" }}>
        {colors.map((c) => (
          <Pressable key={c.id} onPress={() => router.push(`/color/${c.id}`)} accessibilityRole="button" accessibilityLabel={c.n} style={{ flex: 1, backgroundColor: c.hex, padding: 10, justifyContent: "flex-end" }}>
            <T v="small" w="b" color={ink(c.hex)} numberOfLines={2}>{c.n}</T>
            <T v="small" color={ink(c.hex)} numberOfLines={1}>{c.code}</T>
          </Pressable>
        ))}
      </View> : null}

      {n >= 2 ? <View style={{ gap: 8 }}>{colors.slice(1).map((b) => <T key={b.id} w="s">{verdict(colors[0], b)}</T>)}</View> : null}

      <View style={{ backgroundColor: t.panel, borderRadius: R, borderWidth: 1, borderColor: t.line }}>
        {colors.map((c, i) => (
          <View key={c.id}>
            {i ? <Rule /> : null}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 10 }}>
              <Pressable onPress={() => router.push(`/color/${c.id}`)} accessibilityRole="button" accessibilityLabel={c.n} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={{ width: 44, height: 44, borderRadius: R, backgroundColor: c.hex, borderWidth: 1, borderColor: t.line }} />
                <View style={{ flex: 1 }}>
                  <T w="b" numberOfLines={1}>{c.n}</T>
                  <T v="small" mut numberOfLines={1}>{c.brand} · {c.code}</T>
                </View>
              </Pressable>
              <Pressable onPress={() => removeCompare(c.id)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${c.n}`}><T v="small" w="s" mut>Remove</T></Pressable>
            </View>
          </View>
        ))}
        {n < MAX_COMPARE ? (
          <View>
            {n ? <Rule /> : null}
            <Pressable onPress={add} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 10 }}>
              <View style={{ width: 44, height: 44, borderRadius: R, borderWidth: 1, borderColor: t.ink, borderStyle: "dashed" }} />
              <T w="s">Add a color</T>
            </Pressable>
          </View>
        ) : null}
      </View>

      {n >= 2 ? (
        <View style={{ backgroundColor: t.panel, borderRadius: R, borderWidth: 1, borderColor: t.line }}>
          <View style={{ flexDirection: "row", height: 8 }}>
            <View style={{ width: 92 }} />
            {colors.map((c) => <View key={c.id} style={{ flex: 1, backgroundColor: c.hex }} />)}
          </View>
          {rows.map(([k, f], i) => (
            <View key={k}>
              {i ? <Rule /> : null}
              <View style={{ flexDirection: "row", alignItems: "center", minHeight: 48, paddingVertical: 8 }}>
                <T v="small" mut style={{ width: 92, paddingLeft: 12 }}>{k}</T>
                {colors.map((c) => <T key={c.id} v="small" w="s" style={{ flex: 1, paddingRight: 6, fontVariant: ["tabular-nums"] }}>{f(c)}</T>)}
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}
