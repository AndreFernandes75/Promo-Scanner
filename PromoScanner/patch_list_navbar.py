with open('app/(drawer)/listOfProducts.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

target = """          <TouchableOpacity
            style={{
              width: 50,
              justifyContent: "center",
              alignItems: "flex-end",
            }}
            disabled={isContextUpdating}
            onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
          >
            <Ionicons
              name="menu"
              size={FONT_SIZE.xxlarge}
              color={COLORS.white}
            />
          </TouchableOpacity>"""

replacement = """          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <TouchableOpacity
              style={{
                width: 44,
                height: 44,
                justifyContent: "center",
                alignItems: "center",
                marginRight: 4,
              }}
              disabled={isContextUpdating}
              onPress={() => router.replace("/scanProduct")}
            >
              <Ionicons
                name="barcode-outline"
                size={26}
                color={COLORS.white}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={{
                width: 40,
                justifyContent: "center",
                alignItems: "flex-end",
              }}
              disabled={isContextUpdating}
              onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
            >
              <Ionicons
                name="menu"
                size={FONT_SIZE.xxlarge}
                color={COLORS.white}
              />
            </TouchableOpacity>
          </View>"""

if target in content:
    with open('app/(drawer)/listOfProducts.tsx', 'w', encoding='utf-8') as f:
        f.write(content.replace(target, replacement, 1))
    print("Sucesso!")
else:
    # Try normalizing CRLF
    content_norm = content.replace("\r\n", "\n")
    target_norm = target.replace("\r\n", "\n")
    if target_norm in content_norm:
        with open('app/(drawer)/listOfProducts.tsx', 'w', encoding='utf-8') as f:
            f.write(content_norm.replace(target_norm, replacement))
        print("Sucesso (normalizado)!")
    else:
        print("Target nao encontrado!")
