import { Redirect } from "expo-router";

export default function RootLayout() {
  const isLoggedIn = false; // replace with auth logic

  if (!isLoggedIn) {
    return <Redirect href="/login" />;
  }

  return <Redirect href="/(drawer)/home" />;
}
