// Colors: every paint color, light to dark, with search and two filters.
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ChipGrid from "../../src/components/ChipGrid";
import { Strip, T } from "../../src/components/ui";
import { BRANDS, FAMILIES, filterColors, search } from "../../src/data";
import { F, PAD, R, S, useT } from "../../src/theme";

const BRAND_OPTS = [["all", "All"], ...BRANDS.map((b) => [b.key, b.name])];
const FAMILY_OPTS = [["all", "All"], ...FAMILIES.map((f) => [f, f])];

export default function Colors() {
  const t = useT(), insets = useSafeAreaInsets(), listRef = useRef(null);
  const [q, setQ] = useState(""), [brand, setBrand] = useState("all"), [family, setFamily] = useState("all");
  const dq = useDeferredValue(q);
  const base = useMemo(() => filterColors(brand, family), [brand, family]);
  const data = useMemo(() => (dq.trim() ? search(base, dq) : base), [base, dq]);
  useEffect(() => { listRef.current?.scrollToOffset({ offset: 0, animated: false }); }, [data]);
  const onBrand = useCallback((k) => setBrand(k), []), onFamily = useCallback((k) => setFamily(k), []);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
      <View style={{ paddingTop: 10, paddingBottom: 10, gap: 10, borderBottomWidth: 1, borderBottomColor: t.line }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingHorizontal: PAD }}>
          <T v="title">Colors</T>
          <Pressable onPress={() => router.push("/photo")} hitSlop={10} accessibilityRole="button">
            <T v="small" w="s" style={{ textDecorationLine: "underline", paddingBottom: 3 }}>From a photo</T>
          </Pressable>
        </View>
        <View style={{ marginHorizontal: PAD, height: 48, borderRadius: R, borderWidth: 1, borderColor: t.ink, backgroundColor: t.panel, flexDirection: "row", alignItems: "center" }}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search colors"
            placeholderTextColor={t.mut}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            clearButtonMode="never"
            accessibilityLabel="Search colors by name or number"
            style={{ flex: 1, height: 46, paddingHorizontal: 14, fontFamily: F.r, fontSize: S.body, color: t.ink, outlineStyle: "none" }}
          />
          {q ? <Pressable onPress={() => setQ("")} hitSlop={8} accessibilityRole="button" style={{ paddingHorizontal: 14, height: 46, justifyContent: "center" }}><T v="small" w="s" mut>Clear</T></Pressable> : null}
        </View>
        <Strip options={BRAND_OPTS} value={brand} onChange={onBrand} label="Brand" />
        <Strip options={FAMILY_OPTS} value={family} onChange={onFamily} label="Color family" />
      </View>
      <ChipGrid
        data={data}
        listRef={listRef}
        empty={<View style={{ padding: PAD, paddingTop: 40 }}><T mut>{q.trim() ? `No match for "${q.trim()}".` : "No colors in this filter."}</T></View>}
      />
    </View>
  );
}
