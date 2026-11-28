import Foundation
import Security

let service = "org.forge.local.siwc.v1"
let account = "active-profile"
let operation = CommandLine.arguments.dropFirst().first ?? ""
let query: [String: Any] = [
  kSecClass as String: kSecClassGenericPassword,
  kSecAttrService as String: service,
  kSecAttrAccount as String: account
]

switch operation {
case "write":
  let data = FileHandle.standardInput.readDataToEndOfFile()
  guard !data.isEmpty else { exit(2) }
  var attributes = query
  attributes[kSecValueData as String] = data
  let status = SecItemAdd(attributes as CFDictionary, nil)
  if status == errSecDuplicateItem {
    let update = SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
    if update != errSecSuccess { fputs("Keychain status: \(update)\n", stderr); exit(3) }
  } else if status != errSecSuccess { fputs("Keychain status: \(status)\n", stderr); exit(3) }
case "read":
  var attributes = query
  attributes[kSecReturnData as String] = true
  attributes[kSecMatchLimit as String] = kSecMatchLimitOne
  var result: CFTypeRef?
  let status = SecItemCopyMatching(attributes as CFDictionary, &result)
  if status == errSecItemNotFound { exit(4) }
  guard status == errSecSuccess, let data = result as? Data else { fputs("Keychain status: \(status)\n", stderr); exit(3) }
  FileHandle.standardOutput.write(data)
case "delete":
  let status = SecItemDelete(query as CFDictionary)
  if status != errSecSuccess && status != errSecItemNotFound { fputs("Keychain status: \(status)\n", stderr); exit(3) }
default:
  exit(2)
}
