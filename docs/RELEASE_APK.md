# Build and verify a signed PRime APK

PRime updates use Android application ID `com.prime.workout` and the
permanent release certificate with SHA-1
`0D:7C:F4:39:CB:60:F6:39:FC:8A:67:5B:A1:A6:19:3F:2F:84:62:22`.
Keep the existing private key and a separate encrypted backup accessible to
the maintainers who own release signing.

## Configure GitHub Actions once

Create the `android-release` environment in `nandhancse/Prime` and restrict
it to trusted release branches. Configure required reviewers if available.
Set the environment or repository variables `VITE_API_BASE_URL` and
`VITE_GOOGLE_CLIENT_ID` to the live HTTPS API base ending in `/api/` and
the Google web OAuth client ID.

Store the existing signing material in the environment secrets below.

| Secret | Source |
| --- | --- |
| `PRIME_SIGNING_KEYSTORE_BASE64` | Base64 of the original private keystore |
| `PRIME_SIGNING_STORE_PASSWORD` | The existing keystore password |
| `PRIME_SIGNING_KEY_ALIAS` | The existing alias |
| `PRIME_SIGNING_KEY_PASSWORD` | The existing key password |

On a trusted machine with the original backup, stream the keystore directly
into the GitHub CLI. Use an interactive prompt or an approved secret manager
for the other values.

```bash
base64 < /secure/path/prime-release-key.jks | tr -d '\r\n' |
  gh secret set PRIME_SIGNING_KEYSTORE_BASE64 --repo nandhancse/Prime --env android-release
```

GitHub Actions accepts up to 48 KB of text per secret. For larger signing
material, use the team's private secret manager and preserve an encrypted
offline backup. The GitHub environment protects the build copy. Base64 is
an encoding. [GitHub Actions secrets reference](https://docs.github.com/en/actions/reference/security/secrets)

Keep `.jks` files, `key.properties`, and all signing passwords out of
Git, build logs, and Actions artifacts. An old Actions run is insufficient
as a durable only copy.

## Version and validate

1. For a new release, set both `versionName` and `versionCode` in
   `frontend/android/app/build.gradle`. After `1.0.0` (1), typical versions
   are `1.0.1` (2), `1.0.2` (3), and `1.1.0` (4). Use a code greater
   than every distributed build.
2. Run **Build signed PRime APK** manually on the trusted commit. The
   workflow checks the application ID, the APK version, and the certificate
   before uploading the APK and its SHA-256 checksum as a build artifact.
3. Verify the bundled API is reachable, then install the APK as an update
   over the last production APK. Exercise Google sign-in and workout
   resume on Android and verify that account history remains available.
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
