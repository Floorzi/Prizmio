import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { Archivo_400Regular } from "@expo-google-fonts/archivo/400Regular";
import { Archivo_600SemiBold } from "@expo-google-fonts/archivo/600SemiBold";
import { Archivo_700Bold } from "@expo-google-fonts/archivo/700Bold";
import { ArchivoNarrow_700Bold } from "@expo-google-fonts/archivo-narrow/700Bold";
import { StoreProvider } from "../src/store";
import { useT } from "../src/theme";

export default function Root() {
  const t = useT();
  const [ready] = useFonts({ Archivo_400Regular, Archivo_600SemiBold, Archivo_700Bold, ArchivoNarrow_700Bold });
  if (!ready) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <StatusBar style={t.dark ? "light" : "dark"} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="color/[id]" />
          <Stack.Screen name="photo" />
          <Stack.Screen name="pick" options={{ presentation: "modal" }} />
        </Stack>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
