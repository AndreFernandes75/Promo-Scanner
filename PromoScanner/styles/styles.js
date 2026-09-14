import { StyleSheet, Dimensions } from "react-native";

const screenWidth = Dimensions.get("window").width;
const screenHeight = Dimensions.get("window").height;

export const COLORS = {
  primary: "#6B9435",
  secondary: "#8BC43F",
  darkPrimary: "#253D06",
  black: "#000000",
  white: "#FFFFFF",
  gray: "#888888",
};

export const FONT_SIZE = {
  small: 13,
  medium: 18,
  large: 20,
  xlarge: 24,
  xxlarge: 28,
  xxxlarge: 35,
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
    height: 50,
  },
  textForm: {
    fontSize: FONT_SIZE.small,
    fontWeight: "bold",
    color: COLORS.white,
  },
  textInputForm: {
    flex: 1,
    height: "100%",
    color: COLORS.black,
    paddingVertical: 0,
  },
  button: {
    backgroundColor: COLORS.secondary,
    height: 60,
    width: "90%",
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
    marginBottom: 35,
    marginLeft: 10,
  },
  poweredByText: {
    color: COLORS.white,
    fontSize: FONT_SIZE.small,
    fontWeight: "bold",
    marginRight: 5,
    
  },
  poweredByLogo: {
    alignSelf: "center",
    width: 90,
    height: 80,
  },
  navbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 60,
    paddingHorizontal: 10,
    backgroundColor: COLORS.primary,
  },
  menuIcon: {
    width: 50,
    justifyContent: "center",
    alignItems: "flex-start",
  },
  logoNavbarContainer: {
    flex: 1,
    alignItems: "center",
  },
  logoNavbar: {
    width: 200,
    height: 40,
  },
  rightPlaceholderNavbar: {
    width: 50,
  },
  textWelcomeHome: {
    textAlign: "center",
    fontSize: 20,
    fontWeight: "bold",
    marginTop: 20,
  },
  containerWeek: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 20,
  },
  buttonChangeWeek: {
    backgroundColor: "#6A8E2A",
    padding: 12,
    borderRadius: 10,
    marginHorizontal: 8,
  },
  buttonWeek: {
    backgroundColor: "#6A8E2A",
    padding: 12,
    borderRadius: 10,
    marginHorizontal: 8,
  },
  labelWeek: {
    backgroundColor: "#6A8E2A",
    paddingVertical: 10,
    paddingHorizontal: 60,
    borderRadius: 10,
  },
  labelTextWeek: {
    color: "white",
    fontWeight: "bold",
    fontSize: 18,
  },
  card: {
    width: "90%",
    alignSelf: "center",
    marginTop: 30,
    paddingBottom: 20,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 2,

    // iOS shadow
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,

    // Android shadow
    elevation: 5,
  },
  card2: {
    width: "90%",
    height: 80,
    alignSelf: "center",
    marginTop: 30,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.white,
    borderRadius: 12,

    // iOS shadow
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,

    // Android shadow
    elevation: 5,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.gray,
    marginVertical: 1,
    width: "80%",
    alignSelf: "center",
  },
  progressBar: {
    height: "100%",
    backgroundColor: COLORS.secondary,
    borderRadius: 6,
  },
  viewTitleListOfProducts: {
    backgroundColor: COLORS.darkPrimary,
    marginTop: 20,
    width: "85%",
    alignSelf: "center",
    padding: 20,
    borderRadius: 10,
  },
  textTitleListOfProducts: {
    color: COLORS.white,
    textAlign: "center",
    fontSize: FONT_SIZE.large,
  },
  imageSelectStore: {
    width: 40,
    height: 40,
    borderRadius: 40,
    marginLeft: 15,
    marginTop: 15,
  },
  textSelectStore: {
    color: COLORS.gray,
    fontWeight: "bold",
    textAlign: "center",
    fontSize: FONT_SIZE.xlarge,
    marginTop: 15,
    marginLeft: 30,
  },
  viewBackgroundSearch: {
    flexDirection: "row",
    paddingHorizontal: 10,
    marginTop: 10,
    alignItems: "center",
    justifyContent: "space-around",
  },
});
