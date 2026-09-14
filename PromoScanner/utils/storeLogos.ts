export const getStoreLogo = (insigniaName: string) => {
  const name = insigniaName.toUpperCase();
  if (name.includes("CONTINENTE") || name.includes("CNT")) {
    return require("../assets/images/stores/continente.png");
  }
  if (name.includes("AUCHAN")) return require("../assets/images/stores/auchan.jpeg");
  if (name.includes("ALDI")) return require("../assets/images/stores/aldi.jpeg");
  if (name.includes("LIDL")) return require("../assets/images/stores/lidl.jpeg");
  if (name.includes("INTER")) return require("../assets/images/stores/intermache.png");
  if (name.includes("PINGO DOCE")) return require("../assets/images/stores/pingodoce.jpg");
  return require("../assets/images/stores/mercadona.jpeg");
};
