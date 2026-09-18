import os

file_path = 'PromoScanner/app/components/PriceKeyboardModal.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    text = f.read()

text = text.replace("""  headerValue: {
    color: "#000000",
    fontSize: 22,
    fontWeight: "bold",
  },""", """  headerValue: {
    color: "#253D06",
    fontSize: 48,
    fontWeight: "900",
  },""")

text = text.replace("""  headerTitle: {
    color: "#253D06", // Dark green theme color
    fontSize: 18,
    fontWeight: "bold",
  },""", """  headerTitle: {
    color: "#6B9435", 
    fontSize: 16,
    fontWeight: "600",
  },""")

# Make the header background slightly different to pop
text = text.replace("""  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8D5",
    paddingBottom: 12,
  },""", """  header: {
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8D5",
    paddingBottom: 16,
    paddingTop: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
  },""")

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(text)

print("Updated PriceKeyboardModal styles")
