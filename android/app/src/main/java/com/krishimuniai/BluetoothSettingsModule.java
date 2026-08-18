package com.krishimuniai;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.content.Intent;
import android.provider.Settings;

import androidx.annotation.NonNull;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;

/** Opens the Android-owned Bluetooth enable prompt/settings screen. */
public class BluetoothSettingsModule extends ReactContextBaseJavaModule {
  public static final String NAME = "BluetoothSettings";

  public BluetoothSettingsModule(ReactApplicationContext reactContext) {
    super(reactContext);
  }

  @Override
  @NonNull
  public String getName() {
    return NAME;
  }

  @SuppressLint("MissingPermission")
  @ReactMethod
  public void requestEnable(Promise promise) {
    try {
      Intent enableIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
      enableIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      getReactApplicationContext().startActivity(enableIntent);
      promise.resolve(true);
    } catch (Exception enableError) {
      // Some device policies do not allow the enable prompt. The settings page
      // is still a safe, user-controlled fallback.
      try {
        Intent settingsIntent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
        settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getReactApplicationContext().startActivity(settingsIntent);
        promise.resolve(true);
      } catch (Exception settingsError) {
        promise.reject("BLUETOOTH_SETTINGS_FAILED", "Unable to open Bluetooth settings", settingsError);
      }
    }
  }
}
