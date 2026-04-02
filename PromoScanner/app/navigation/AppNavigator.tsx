import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { NavigationContainer } from '@react-navigation/native';
import { RootStackParamList } from './types';

import Login from '../login';
import ForgotPassword from '../screens/forgotPassword';
import Home from '../screens/home';
import NewUser from '../screens/newUser';

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function AppNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="login">
        <Stack.Screen name="login" component={Login} />
        <Stack.Screen name="screens/forgotPassword" component={ForgotPassword} />
        <Stack.Screen name="screens/newUser" component={NewUser} />
        <Stack.Screen name="home" component={Home} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}