package se.enstorstarkreview.app.model

import android.content.Context
import android.provider.Settings
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class TestLabTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()

    @Test fun ordinaryDeviceIsNotTestLab() {
        assertFalse(isTestLabDevice(context))
    }

    /** Test Lab, and with it Play's pre-launch reports, sets this system setting. */
    @Test fun testLabSettingIsDetected() {
        Settings.System.putString(context.contentResolver, "firebase.test.lab", "true")
        assertTrue(isTestLabDevice(context))
    }

    @Test fun otherValuesAreNotTestLab() {
        Settings.System.putString(context.contentResolver, "firebase.test.lab", "false")
        assertFalse(isTestLabDevice(context))
    }
}
