import { Tabs } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { F, S, useT } from "../../src/theme";

const LABELS = { index: "Colors", compare: "Compare", paint: "Paint", saved: "Saved" };

// Words only: the tab bar is type, with a bar over the tab you are on.
function TabBar({ state, navigation }) {
  const t = useT(), insets = useSafeAreaInsets();
  return (
    <View style={{ flexDirection: "row", backgroundColor: t.panel, borderTopWidth: 1, borderTopColor: t.line, paddingBottom: insets.bottom }}>
      {state.routes.map((route, i) => {
        const on = state.index === i;
        const press = () => {
          const e = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!on && !e.defaultPrevented) navigation.navigate(route.name, route.params);
        };
        return (
          <Pressable key={route.key} onPress={press} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={LABELS[route.name]} style={{ flex: 1, height: 58, alignItems: "center", justifyContent: "center" }}>
            <View style={{ position: "absolute", top: -1, left: 14, right: 14, height: 3, backgroundColor: on ? t.ink : "transparent" }} />
            <Text style={{ fontFamily: F.d, fontSize: S.body, letterSpacing: 0.6, textTransform: "uppercase", color: on ? t.ink : t.mut }}>
              {LABELS[route.name]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const t = useT();
  return (
    <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: t.bg } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="compare" />
      <Tabs.Screen name="paint" />
      <Tabs.Screen name="saved" />
    </Tabs>
  );
}
