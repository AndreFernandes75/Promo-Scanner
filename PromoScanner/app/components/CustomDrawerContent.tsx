import React from 'react';
import { COLORS, FONT_SIZE, GLOBAL_STYLES } from "@/styles/styles";
import { DrawerContentScrollView, DrawerItem, DrawerContentComponentProps } from '@react-navigation/drawer';

export default function CustomDrawerContent(props: DrawerContentComponentProps) {
  return (
    <DrawerContentScrollView {...props} style={{ backgroundColor: COLORS.primary, flex: 1 }}>
      <DrawerItem
        label="Home"
        labelStyle={{ color: 'white' }}
        onPress={() => props.navigation.navigate('Home')}
      />
      <DrawerItem
        label="Home"
        labelStyle={{ color: 'white' }}
        onPress={() => props.navigation.navigate('ListOfProducts')}
      />
    </DrawerContentScrollView>
  );
}