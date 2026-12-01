package com.prime.workout;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Map;

@CapacitorPlugin(name = "WorkoutDrafts")
public class WorkoutDraftsPlugin extends Plugin {
    private static final String PREFIX = "prime:workout-draft:";

    private SharedPreferences drafts() {
        return getContext().getSharedPreferences("prime_workout_drafts", Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void loadSession(PluginCall call) {
        String prefix = call.getString("prefix", "");
        if (!prefix.matches(PREFIX + "[0-9]+:[0-9]+:")) {
            call.reject("Invalid workout draft session.");
            return;
        }

        JSObject entries = new JSObject();
        for (Map.Entry<String, ?> entry : drafts().getAll().entrySet()) {
            if (entry.getKey().startsWith(prefix) && entry.getValue() instanceof String) {
                entries.put(entry.getKey(), (String) entry.getValue());
            }
        }
        JSObject result = new JSObject();
        result.put("entries", entries);
        call.resolve(result);
    }

    @PluginMethod
    public void save(PluginCall call) {
        String key = call.getString("key", "");
        if (!key.matches(PREFIX + "[0-9]+:[0-9]+:[0-9]+")) {
            call.reject("Invalid workout draft key.");
            return;
        }

        SharedPreferences.Editor editor = drafts().edit();
        String value = call.getString("value");
        if (value == null) editor.remove(key);
        else editor.putString(key, value);
        // WebView storage can lose its latest writes when Android stops the process.
        if (editor.commit()) call.resolve();
        else call.reject("The workout draft could not be written to device storage.");
    }
}
