import { StyleSheet, Dimensions } from "react-native";

const screenWidth = Dimensions.get("window").width;
const screenHeight = Dimensions.get("window").height;

export const COLORS = {
  primary: "#6B9435",
  secondary: "#8BC43F",
  white: "#FFFFFF",
  gray: "#888888",
};

export const FONT_SIZE = {
  small: 13,
  medium: 18,
  large: 20,
  xlarge: 24,
};

// Common reusable styles
export const GLOBAL_STYLES = StyleSheet.create({
  container: {
    flex: 1,
  },
  backgroundLoginPage: {
    width: "100%",
    height: "100%",
    position: "absolute",
  },
  bannerLoginPage: {
    width: screenWidth,
    height: screenHeight * 0.22,
  },
  center: {
    justifyContent: "center",
    alignItems: "center",
  },
  containerForm: {
    padding: 20,
    alignItems: "center",
  },
  backgroundFormTextInput: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "white",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#ccc",
    paddingHorizontal: 10,
  },
  textForm: {
    fontSize: FONT_SIZE.medium,
    fontWeight: "bold",
    color: COLORS.white,
  },
  textInputForm: {
    flex: 1,
    height: 50,
  },
  button: {
    backgroundColor: COLORS.secondary,
    height: 50,
    width: "90%",
    marginTop: 70,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  buttonText: {
    color: COLORS.white,
    fontSize: FONT_SIZE.medium,
    fontWeight: "bold",
  },
  poweredByView: {
    width: "90%",
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    bottom: screenHeight * -0.09,
    right: screenWidth * -0.05,
  },
  poweredByText: {
    color: COLORS.white,
    fontSize: FONT_SIZE.small,
    fontWeight: "bold",
    marginRight: 5,
    marginTop: 5,
  },
  poweredByLogo: {
    alignSelf: "center",
    width: 30,
    height: 30,
  },
});
