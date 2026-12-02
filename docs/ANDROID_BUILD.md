# Android build guide

PRime's Android package ID is fixed as:

```text
com.prime.workout
```

Changing it later requires new Google Android OAuth credentials.

PRime v2 uses `versionName 2.0.0` and `versionCode 2`. Increment
`versionCode` for every future release, even when only `versionName` changes.

## Requirements

- Node.js and npm
- Android Studio with Android SDK 36
- JDK 21 (the current Gradle wrapper does not run with JDK 25)

Select JDK 21 under Android Studio's **Gradle JDK** setting or set `JAVA_HOME`
for the terminal before running Gradle. On this workstation the compatible JDK
is `C:\Users\user\.jdks\jbr-21.0.11`.

For local browser development, Vite reads `frontend/.env.development` and uses
the local `/api/` proxy. For an Android build, set the production values in the
shell that runs Vite:

```powershell
cd frontend
$env:VITE_API_BASE_URL="https://your-backend.example/api/"
$env:VITE_GOOGLE_CLIENT_ID="your-web-client-id.apps.googleusercontent.com"
```

The URL must be the deployed HTTPS Django API and include `/api/`. Never use
`localhost`, `127.0.0.1`, or `10.0.2.2` in a distributable APK.

## Development sync

```powershell
cd frontend
npm install
npm run build
npx cap sync android
```

Run those commands after every web build that should be copied into Android.
You can confirm the URL was embedded with:

```powershell
rg "your-backend.example" android\app\src\main\assets\public
```

## Open Android Studio

```powershell
cd frontend
npx cap open android
```

Allow Gradle to finish syncing before building.

## Debug APK

In Android Studio choose **Build → Build APK(s)**, or run:

```powershell
cd frontend\android
.\gradlew.bat assembleDebug
```

The debug APK is created at:

```text
frontend/android/app/build/outputs/apk/debug/app-debug.apk
```

## Release APK

Reuse the PRime v2 signing key for release builds. See the
[release guide](RELEASE_APK.md) for the expected certificate and signing
environment variables. For local use, you can also copy
`frontend/android/key.properties.example` to `frontend/android/key.properties`
and reference the keystore in its private storage location.

```powershell
cd frontend\android
.\gradlew.bat assembleRelease
```

The signed output should be:

```text
frontend/android/app/build/outputs/apk/release/app-release.apk
```

Keep the keystore and passwords backed up securely. Never commit `.jks`,
`.keystore`, `.p12`, `key.properties`, signing passwords, or `local.properties`.
Losing this key can prevent future PRime versions from updating an existing
installation.

The signing environment variables or `key.properties` are required to build a
release APK. Debug builds use Android's debug signer.

## Install on a phone

Enable installation from the file/browser app used to open the APK, then open
`prime-v2.0.0.apk`. Android normally warns when installing an APK distributed
outside Google Play. Only proceed with an APK you built or downloaded from the
official PRime GitHub Release.

PRime v2.0.0 uses a new signing certificate. If v1.0.0 is installed, uninstall
v1.0.0 before installing v2.0.0. Uninstalling clears local app data. Account
data already saved to Railway remains available after you sign in again.

## Icon and splash

Development builds currently use Capacitor's generated default artwork. Read
`frontend/resources/README.md` for the source images needed before a public
release. Missing custom artwork does not block a debug APK.
