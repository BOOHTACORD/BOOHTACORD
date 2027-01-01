package de.julianassmann.flutter_background

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import io.flutter.plugin.common.MethodChannel

// A shutdown intent only acknowledges dispatch. Confirm our own service has
// disappeared before clearing the Dart flag, including on an idempotent retry.
@Suppress("DEPRECATION")
internal fun stopAndConfirmScreenService(context: Context, result: MethodChannel.Result) {
    val serviceClass = IsolateHolderService::class.java
    val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    val deadline = SystemClock.elapsedRealtime() + 3000
    val handler = Handler(Looper.getMainLooper())
    context.stopService(Intent(context, serviceClass))

    fun checkStopped() {
        val running = try {
            manager.getRunningServices(Int.MAX_VALUE).any {
                it.service.packageName == context.packageName && it.service.className == serviceClass.name
            }
        } catch (_: RuntimeException) {
            result.success(false)
            return
        }
        when {
            !running -> result.success(true)
            SystemClock.elapsedRealtime() >= deadline -> result.success(false)
            else -> handler.postDelayed(::checkStopped, 50)
        }
    }

    checkStopped()
}
