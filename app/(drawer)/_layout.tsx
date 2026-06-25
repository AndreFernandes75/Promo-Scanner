import { Drawer } from "expo-router/drawer";
import CustomDrawerContent from "../components/CustomDrawerContent";

export default function Layout() {
  return (
    <Drawer
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={{
        drawerPosition: "right",
        headerShown: false,
      }}
    >
     
      <Drawer.Screen name="home" />
      <Drawer.Screen name="basketPage" />
      <Drawer.Screen name="profilePage" />

      <Drawer.Screen 
        name="scanProduct" 
        options={{
          swipeEnabled: false,
        }}
      />
    </Drawer>
  );
}