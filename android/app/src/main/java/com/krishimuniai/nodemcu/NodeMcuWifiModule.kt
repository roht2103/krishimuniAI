package com.krishimuniai.nodemcu

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.WifiManager
import android.net.wifi.WifiNetworkSpecifier
import android.os.Build
import android.util.Log
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Requests the E-Bull access point as a local-only network and keeps the
 * selected Network so severity HTTP calls do not fall back to mobile data.
 */
class NodeMcuWifiModule(
  private val appContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(appContext) {

  private val connectivityManager = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
  @Suppress("DEPRECATION")
  private val wifiManager = appContext.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
  private val requestExecutor = Executors.newSingleThreadExecutor()
  private var networkCallback: ConnectivityManager.NetworkCallback? = null
  @Volatile private var selectedNetwork: Network? = null

  override fun getName(): String = "NodeMcuWifi"

  @ReactMethod
  fun addListener(eventName: String) {
    // Required by React Native's event emitter contract.
  }

  @ReactMethod
  fun removeListeners(count: Double) {
    // Required by React Native's event emitter contract.
  }

  @ReactMethod
  @Suppress("DEPRECATION")
  fun isWifiEnabled(promise: Promise) {
    promise.resolve(wifiManager.isWifiEnabled)
  }

  @ReactMethod
  fun connect(ssid: String, password: String, promise: Promise) {
    disconnectInternal()

    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      connectToLegacyWifi(ssid, promise)
      return
    }

    // A user may have already joined E-Bull-Control in Android settings. In
    // that case a second WifiNetworkSpecifier request can be rejected by the
    // system even though the local-only Wi-Fi network is usable. Bind HTTP to
    // the current Wi-Fi Network and let the first /severity request verify it
    // is really the E-Bull controller.
    findExistingWifiNetwork()?.let { network ->
      selectedNetwork = network
      Log.i(LOG_TAG, "Using the already connected Wi-Fi network for E-Bull verification.")
      emitState("hotspotAvailable")
      promise.resolve(null)
      return
    }

    try {
      val specifier = WifiNetworkSpecifier.Builder()
        .setSsid(ssid)
        .setWpa2Passphrase(password)
        .build()
      val request = NetworkRequest.Builder()
        .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
        // E-Bull intentionally has no internet. Asking for a local-only
        // network allows Android to keep the phone's normal data path intact.
        .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        .setNetworkSpecifier(specifier)
        .build()

      networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
          selectedNetwork = network
          Log.i(LOG_TAG, "Android selected the E-Bull Wi-Fi network.")
          emitState("hotspotAvailable")
        }

        override fun onUnavailable() {
          selectedNetwork = null
          Log.w(LOG_TAG, "Android could not select the E-Bull Wi-Fi network.")
          emitState("connectionFailed", "NETWORK_UNAVAILABLE")
        }

        override fun onLost(network: Network) {
          if (network == selectedNetwork) {
            selectedNetwork = null
            Log.w(LOG_TAG, "The E-Bull Wi-Fi network was lost.")
            emitState("connectionLost", "NETWORK_LOST")
          }
        }
      }
      connectivityManager.requestNetwork(request, requireNotNull(networkCallback))
      // The system connection dialog and the NetworkCallback report the actual
      // result. Resolving here only confirms that Android accepted the request.
      promise.resolve(null)
    } catch (securityError: SecurityException) {
      promise.reject("WIFI_PERMISSION_DENIED", "Wi-Fi permission is required to connect to E-Bull.", securityError)
    } catch (error: Exception) {
      promise.reject("WIFI_CONNECTION_REQUEST_FAILED", "Could not request the E-Bull Wi-Fi network.", error)
    }
  }

  @ReactMethod
  fun disconnect(promise: Promise) {
    disconnectInternal()
    promise.resolve(null)
  }

  @ReactMethod
  fun sendSeverity(url: String, connectTimeoutMs: Int, readTimeoutMs: Int, promise: Promise) {
    val network = selectedNetwork
    if (network == null) {
      promise.reject("NOT_CONNECTED", "No E-Bull Wi-Fi network is selected.")
      return
    }

    requestExecutor.execute {
      var connection: HttpURLConnection? = null
      try {
        connection = network.openConnection(URL(url)) as HttpURLConnection
        connection.requestMethod = "GET"
        connection.instanceFollowRedirects = false
        connection.useCaches = false
        connection.connectTimeout = connectTimeoutMs
        connection.readTimeout = readTimeoutMs

        val statusCode = connection.responseCode
        val responseStream = if (statusCode in 200..299) connection.inputStream else connection.errorStream
        val responseBody = responseStream?.bufferedReader()?.use { reader ->
          reader.readText().take(MAX_RESPONSE_CHARS)
        } ?: ""

        if (statusCode !in 200..299) {
          promise.reject("HTTP_ERROR", "E-Bull returned HTTP $statusCode.")
          return@execute
        }

        val response = Arguments.createMap().apply {
          putInt("statusCode", statusCode)
          putString("body", responseBody)
        }
        promise.resolve(response)
      } catch (error: Exception) {
        promise.reject("SEVERITY_REQUEST_FAILED", "Could not communicate with E-Bull.", error)
      } finally {
        connection?.disconnect()
      }
    }
  }

  @Suppress("DEPRECATION")
  private fun connectToLegacyWifi(ssid: String, promise: Promise) {
    try {
      val activeNetwork = connectivityManager.activeNetwork
      val capabilities = activeNetwork?.let { connectivityManager.getNetworkCapabilities(it) }
      val connectedSsid = wifiManager.connectionInfo?.ssid?.trim('"')
      if (activeNetwork != null
        && capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
        && connectedSsid == ssid
      ) {
        selectedNetwork = activeNetwork
        emitState("hotspotAvailable")
        promise.resolve(null)
      } else {
        promise.reject(
          "MANUAL_CONNECTION_REQUIRED",
          "Connect to the E-Bull Wi-Fi network in Android settings, then try again.",
        )
      }
    } catch (securityError: SecurityException) {
      promise.reject("WIFI_PERMISSION_DENIED", "Wi-Fi permission is required to check E-Bull.", securityError)
    }
  }

  private fun disconnectInternal() {
    selectedNetwork = null
    networkCallback?.let { callback ->
      try {
        connectivityManager.unregisterNetworkCallback(callback)
      } catch (_: IllegalArgumentException) {
        // Android already released this callback.
      }
    }
    networkCallback = null
  }

  /**
   * Finds a manually-connected Wi-Fi Network without relying on the SSID
   * privacy APIs. The E-Bull HTTP acknowledgement is the final identity
   * check, so this never marks the app connected just because Wi-Fi exists.
   */
  private fun findExistingWifiNetwork(): Network? =
    connectivityManager.allNetworks.firstOrNull { network ->
      connectivityManager
        .getNetworkCapabilities(network)
        ?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
    }

  private fun emitState(state: String, code: String? = null) {
    val payload = Arguments.createMap().apply {
      putString("state", state)
      if (code != null) putString("code", code)
    }
    appContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit(EVENT_NAME, payload)
  }

  private companion object {
    const val EVENT_NAME = "NodeMcuWifiState"
    const val MAX_RESPONSE_CHARS = 4_096
    const val LOG_TAG = "NodeMcuWifi"
  }
}
