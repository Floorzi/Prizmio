// From a photo: choose a photo, tap a spot, see the closest paints.
import { useMemo, useState } from "react";
import { Image, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { ink } from "../../site/lib/ids.js";
import { Back } from "../src/components/Icons";
import { Btn, Press, Rule, T } from "../src/components/ui";
import { nearest } from "../src/data";
import { sampleAt } from "../src/sample";
import { PAD, R, useT } from "../src/theme";

export default function Photo() {
  const t = useT(), insets = useSafeAreaInsets(), { width: W, height: H } = useWindowDimensions();
  const [photo, setPhoto] = useState(null), [pt, setPt] = useState(null), [hex, setHex] = useState(null), [error, setError] = useState(null);
  const matches = useMemo(() => (hex ? nearest(hex, { n: 8 }) : []), [hex]);

  const choose = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    setPhoto({ uri: a.uri, width: a.width, height: a.height }); setPt(null); setHex(null); setError(null);
  };
  // The photo is shown whole, at its own shape, so a tap maps straight onto it.
  const bw = W - PAD * 2, bh = photo ? Math.min(bw * (photo.height / photo.width), H * 0.5) : 0, iw = photo ? Math.min(bw, bh * (photo.width / photo.height)) : 0;
  const tap = async (e) => {
    const { locationX: x, locationY: y } = e.nativeEvent;
    const fx = Math.max(0, Math.min(1, x / iw)), fy = Math.max(0, Math.min(1, y / bh));
    setPt({ x: fx, y: fy }); setError(null);
    try { setHex(await sampleAt(photo.uri, fx, fy, photo.width, photo.height)); }
    catch { setHex(null); setError("Could not read that spot."); }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: PAD, paddingBottom: insets.bottom + 32, gap: 18 }} showsVerticalScrollIndicator={false}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={{ flexDirection: "row", alignItems: "center", gap: 2, height: 44, marginLeft: -6, alignSelf: "flex-start" }}>
        <Back color={t.ink} /><T w="s">Back</T>
      </Pressable>
      <T v="title">From a photo</T>

      {photo ? (
        <Pressable onPress={tap} accessibilityLabel="Photo. Tap a spot to read its color." style={{ width: iw, height: bh, borderRadius: R, overflow: "hidden", backgroundColor: t.soft }}>
          <Image source={{ uri: photo.uri }} style={{ width: iw, height: bh }} resizeMode="cover" />
          {pt ? <View pointerEvents="none" style={{ position: "absolute", left: pt.x * iw - 14, top: pt.y * bh - 14, width: 28, height: 28, borderRadius: R, borderWidth: 2, borderColor: "#ffffff", backgroundColor: hex || "transparent", boxShadow: "0px 0px 0px 1px rgba(0,0,0,0.6)" }} /> : null}
        </Pressable>
      ) : null}
      <Btn outline={!!photo} label={photo ? "Choose another photo" : "Choose a photo"} onPress={choose} />
      {photo && !hex && !error ? <T mut>Tap the photo.</T> : null}
      {error ? <T mut>{error}</T> : null}

      {hex ? (
        <View style={{ gap: 14 }}>
          <View style={{ backgroundColor: hex, borderRadius: R, padding: 14, height: 96, justifyContent: "flex-end" }}>
            <T w="b" color={ink(hex)}>{hex.toUpperCase()}</T>
          </View>
          <T v="title">Closest paints</T>
          <View>
            {matches.map((m, i) => (
              <View key={m.c.id}>
                {i ? <Rule /> : null}
                <Press to={0.985} onPress={() => router.push(`/color/${m.c.id}`)} accessibilityRole="button" accessibilityLabel={`${m.c.n}, ${m.c.brand}, ${m.label}`} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
                  <View style={{ width: 56, height: 56, borderRadius: R, backgroundColor: m.c.hex, borderWidth: 1, borderColor: t.line }} />
                  <View style={{ flex: 1 }}>
                    <T w="b" numberOfLines={1}>{m.c.n}</T>
                    <T v="small" mut numberOfLines={1}>{m.c.brand} · {m.c.code}</T>
                  </View>
                  <T v="small" w="s" style={{ textAlign: "right", maxWidth: 110 }}>{m.label}</T>
                </Press>
              </View>
            ))}
          </View>
          <T v="small" mut>A photo shifts color with its light. Order a sample before you buy paint.</T>
        </View>
      ) : null}
    </ScrollView>
  );
}
