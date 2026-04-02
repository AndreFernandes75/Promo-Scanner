import React from "react";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { NavigationContainer } from "@react-navigation/native";
import { RootStackParamList } from "./types";

import Login from "../login";
import ForgotPassword from "../screens/forgotPassword";

import NewUser from "../screens/newUser";
import { createDrawerNavigator } from "@react-navigation/drawer";
import CustomDrawerContent from '../components/CustomDrawerContent';
import Home from "../(drawer)/home";

const Stack = createNativeStackNavigator<RootStackParamList>();
const Drawer = createDrawerNavigator();

function AppDrawer() {
  return (
    <Drawer.Navigator
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Drawer.Screen name="Home" component={Home} />
    </Drawer.Navigator>
  );
}

export default function AppNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="login">
        <Stack.Screen name="login" component={Login} />
        <Stack.Screen
          name="screens/forgotPassword"
          component={ForgotPassword}
        />
        <Stack.Screen name="screens/newUser" component={NewUser} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
