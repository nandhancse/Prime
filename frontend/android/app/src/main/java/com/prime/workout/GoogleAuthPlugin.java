package com.prime.workout;

import android.os.CancellationSignal;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException;
import androidx.credentials.exceptions.GetCredentialUnsupportedException;
import androidx.credentials.exceptions.NoCredentialException;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException;

@CapacitorPlugin(name = "GoogleAuth")
public class GoogleAuthPlugin extends Plugin {
    private CancellationSignal signInCancellation;

    @PluginMethod
    public void signIn(PluginCall call) {
        getActivity().runOnUiThread(() -> launchPicker(call));
    }

    private void launchPicker(PluginCall call) {
        String serverClientId = call.getString("serverClientId");
        if (serverClientId == null || serverClientId.trim().isEmpty()) {
            call.reject("Google web client ID is not configured.");
            return;
        }
        if (signInCancellation != null) {
            call.reject("Google sign-in is already open.", "ALREADY_RUNNING");
            return;
        }

        GetSignInWithGoogleOption googleOption =
            new GetSignInWithGoogleOption.Builder(serverClientId).build();
        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(googleOption)
            .build();
        CredentialManager manager = CredentialManager.create(getContext());
        signInCancellation = new CancellationSignal();

        manager.getCredentialAsync(
            getActivity(),
            request,
            signInCancellation,
            ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(@NonNull GetCredentialResponse result) {
                    signInCancellation = null;
                    Credential credential = result.getCredential();
                    if (!(credential instanceof CustomCredential)) {
                        call.reject("Google returned an unsupported credential.");
                        return;
                    }
                    CustomCredential custom = (CustomCredential) credential;
                    if (!GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(
                        custom.getType()
                    )) {
                        call.reject("Google returned an unsupported credential.");
                        return;
                    }

                    try {
                        GoogleIdTokenCredential googleCredential = parseCredential(custom);
                        JSObject response = new JSObject();
                        response.put("credential", googleCredential.getIdToken());
                        call.resolve(response);
                    } catch (GoogleIdTokenParsingException | IllegalArgumentException error) {
                        call.reject("Google credential could not be read.", "INVALID_CREDENTIAL");
                    }
                }

                @Override
                public void onError(@NonNull GetCredentialException error) {
                    signInCancellation = null;
                    if (error instanceof GetCredentialCancellationException) {
                        call.reject("Google sign-in was cancelled.", "CANCELLED");
                    } else if (error instanceof NoCredentialException) {
                        call.reject("No Google account is available. Add an account on this device and try again.", "NO_ACCOUNT");
                    } else if (error instanceof GetCredentialProviderConfigurationException
                        || error instanceof GetCredentialUnsupportedException) {
                        call.reject("Google sign-in is unavailable on this device. Check that Google Play services is installed and up to date.", "PROVIDER_UNAVAILABLE");
                    } else {
                        call.reject("Google sign-in could not be completed. Try again.", "SIGN_IN_FAILED");
                    }
                }
            }
        );
    }

    // The Kotlin SDK can throw a checked exception without declaring it to Java.
    private static GoogleIdTokenCredential parseCredential(CustomCredential credential)
        throws GoogleIdTokenParsingException {
        return GoogleIdTokenCredential.createFrom(credential.getData());
    }

    @Override
    protected void handleOnDestroy() {
        if (signInCancellation != null) signInCancellation.cancel();
    }
}
