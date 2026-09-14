with open("PromoScanner/app/(drawer)/formScan.tsx", "r", encoding="utf-8") as f:
    content = f.read()

content = content.replace(
    'onChangeText={form.setcodigoEan}',
    'editable={!isReadOnly}\n              onChangeText={form.setcodigoEan}'
)

# And also let's disable the barcode button next to it if it's read only!
# It's this button:
#           <TouchableOpacity
#             style={[
#               GLOBAL_STYLES.button,
#               { width: "16%", height: 45, justifyContent: "center", alignItems: "center", alignSelf: "center" },
#             ]}
#             onPress={() => {
#               router.push(`/scanProduct?id=${product?.id}`);
#             }}
#           >

content = content.replace(
    '''<TouchableOpacity
            style={[
              GLOBAL_STYLES.button,
              { width: "16%", height: 45, justifyContent: "center", alignItems: "center", alignSelf: "center" },
            ]}
            onPress={() => {
              router.push(`/scanProduct?id=${product?.id}`);
            }}
          >''',
    '''<TouchableOpacity
            disabled={isReadOnly}
            style={[
              GLOBAL_STYLES.button,
              { width: "16%", height: 45, justifyContent: "center", alignItems: "center", alignSelf: "center" },
            ]}
            onPress={() => {
              router.push(`/scanProduct?id=${product?.id}`);
            }}
          >'''
)

with open("PromoScanner/app/(drawer)/formScan.tsx", "w", encoding="utf-8") as f:
    f.write(content)
