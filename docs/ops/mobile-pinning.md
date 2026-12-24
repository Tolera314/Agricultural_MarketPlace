# Mobile TLS / Certificate Pinning Guide (EAS Production Builds)

AgriMarket's mobile application (`mobile/src/services/api.ts`) enforces HTTPS for all non-loopback release endpoints via `resolveApiBaseUrl()`.

Because Expo Managed Workflow does not evaluate custom native SSL trust managers inside pure JS, production native store builds must apply SPKI/public-key pinning at the OS layer using an Expo prebuild config plugin or EAS native overrides:

## Android (`network_security_config.xml`)
1. Run `npx expo prebuild --platform android` or add a lightweight config plugin setting `android:networkSecurityConfig="@xml/network_security_config"` on `<application>`.
2. Pin at least two SPKI SHA-256 hashes (primary leaf/intermediate + backup CA) for your API domain (`agricultural-marketplace-hthx.onrender.com` or custom domain) with a scheduled `<pin-set expiration="YYYY-MM-DD">` to avoid lockouts on certificate rotation:
   ```xml
   <network-security-config>
     <domain-config>
       <domain includeSubdomains="true">api.agrimarket.et</domain>
       <pin-set expiration="2027-06-01">
         <pin digest="SHA-256">PRIMARY_SPKI_HASH_BASE64=</pin>
         <pin digest="SHA-256">BACKUP_CA_SPKI_HASH_BASE64=</pin>
       </pin-set>
     </domain-config>
   </network-security-config>
   ```

## iOS (`NSAppTransportSecurity` / `NSPinnedDomains`)
Add `NSPinnedDomains` (iOS 14+) or TrustKit native configuration inside `ios/<App>/Info.plist` during EAS native builds for your configured production hostname with both primary and backup `SPKI-SHA256-BASE64` hashes.

## Verification Before Release
- Rotate staging cert pin hash first and confirm pinned requests fail closed when the wrong pin is configured.
- Keep `EXPO_PUBLIC_CERT_PIN_MODE` documented in `mobile/eas.json` production profile.
