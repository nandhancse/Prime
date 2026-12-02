# Build and verify a signed PRime APK

PRime v2.0.0 keeps Android application ID `com.prime.workout` and starts a new
release signing identity. Reuse this signer for all updates from v2.0.0 onward.

| Fingerprint | v2 release certificate |
| --- | --- |
| SHA-256 | `92:EE:9B:8A:89:49:5F:19:80:4A:D0:26:09:1C:3E:D6:CD:FD:64:C6:B5:4D:D6:B6:76:26:43:EF:61:7A:6B:2D` |
| SHA-1 | `F8:38:4C:B4:3E:79:C1:49:E8:DC:E4:DC:4A:6C:E4:FA:C6:3E:37:CE` |

The v1 signer has SHA-1 `0D:7C:F4:39:CB:60:F6:39:FC:8A:67:5B:A1:A6:19:3F:2F:84:62:22`.
V1 users need a fresh install for v2.0.0. Keep an encrypted backup of the v2
private keystore and store its password separately in a password manager.

## Configure GitHub Actions once

Create the `android-release` environment in `nandhancse/Prime` and restrict
it to trusted release branches. Configure required reviewers if available.
Set the environment or repository variables `VITE_API_BASE_URL` and
`VITE_GOOGLE_CLIENT_ID` to the live HTTPS API base ending in `/api/` and
the Google web OAuth client ID.

Store the existing signing material in the environment secrets below.

| Secret | Source |
| --- | --- |
| `PRIME_SIGNING_KEYSTORE_BASE64` | Base64 of the private v2 keystore |
| `PRIME_SIGNING_STORE_PASSWORD` | The keystore password |
| `PRIME_SIGNING_KEY_ALIAS` | `prime-release-2026` |
| `PRIME_SIGNING_KEY_PASSWORD` | The key password |

On a trusted machine with the private keystore, stream it directly
into the GitHub CLI. Use an interactive prompt or an approved secret manager
for the other values.

```bash
base64 < /secure/path/prime-release-2026.p12 | tr -d '\r\n' |
  gh secret set PRIME_SIGNING_KEYSTORE_BASE64 --repo nandhancse/Prime --env android-release
```

GitHub Actions accepts up to 48 KB of text per secret. For larger signing
material, use the team's private secret manager and preserve an encrypted
offline backup. The GitHub environment protects the build copy. Base64 is
an encoding. [GitHub Actions secrets reference](https://docs.github.com/en/actions/reference/security/secrets)

Keep keystores, `key.properties`, and all signing passwords out of
Git, build logs, and Actions artifacts. An old Actions run is insufficient
as a durable only copy.

## Version and validate

1. For a new release, set both `versionName` and `versionCode` in
   `frontend/android/app/build.gradle`. After `2.0.0` (2), a `2.0.1` build
   would use code 3. Use a code greater than every distributed build.
2. Run **Build signed PRime APK** manually on the trusted commit. The
   workflow checks the application ID, the APK version, and the certificate
   before uploading the APK and its SHA-256 checksum as a build artifact.
3. Verify the bundled API is reachable. For v2.0.0, test a fresh Android
   installation. For later versions, test an update from the previous v2
   APK. Exercise Google sign-in and workout resume on Android and verify
   that account history remains available.
4. After explicit approval, create a matching `vX.Y.Z` GitHub release and
   attach the verified APK and checksum. Publication is a separate manual
   action.

For a local build, configure `frontend/android/key.properties` using the
ignored local file and the existing keystore. Run the production Vite build,
`npx cap sync android`, and `gradlew.bat assembleRelease` with Java 21.
Use Android SDK Build Tools 36 to verify the APK.

```text
apksigner verify --verbose --print-certs app-release.apk
```

The debug workflow uploads a debug APK for testing. It uses the configured
API URL and Android's debug signing certificate.
