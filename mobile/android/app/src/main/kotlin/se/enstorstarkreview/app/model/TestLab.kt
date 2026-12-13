package se.enstorstarkreview.app.model

import android.content.Context
import android.provider.Settings

/**
 * Whether the app runs on a Firebase Test Lab device, which includes Google Play's pre-launch
 * reports. Their robot fills in forms, so the app must not send what it types to people.
 * https://firebase.google.com/docs/test-lab/android/android-studio#modify_instrumented_test_behavior_for
 */
fun isTestLabDevice(context: Context): Boolean =
    Settings.System.getString(context.contentResolver, "firebase.test.lab") == "true"
