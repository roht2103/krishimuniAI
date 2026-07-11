import { PermissionsAndroid, Platform } from 'react-native';
import { launchCamera, launchImageLibrary, ImagePickerResponse, CameraOptions, ImageLibraryOptions } from 'react-native-image-picker';

export class ImagePickerService {
  /**
   * Request Android permissions based on API level.
   */
  private static async requestPermissions(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;

    try {
      const cameraPermission = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
        {
          title: "Camera Permission",
          message: "KrishigatiAI needs camera access to capture tomato leaves.",
          buttonNeutral: "Ask Me Later",
          buttonNegative: "Cancel",
          buttonPositive: "OK"
        }
      );

      // Note: On Android 13+ READ_EXTERNAL_STORAGE is deprecated in favor of READ_MEDIA_IMAGES,
      // but react-native-image-picker handles basic logic, we just ask for what we can.
      const storagePermission = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
        {
          title: "Storage Permission",
          message: "KrishigatiAI needs access to your gallery to upload images.",
          buttonNeutral: "Ask Me Later",
          buttonNegative: "Cancel",
          buttonPositive: "OK"
        }
      );

      return cameraPermission === PermissionsAndroid.RESULTS.GRANTED || storagePermission === PermissionsAndroid.RESULTS.GRANTED;
    } catch (err) {
      console.warn(err);
      return false;
    }
  }

  static async captureFromCamera(): Promise<string | null> {
    const hasPermission = await this.requestPermissions();
    if (!hasPermission) return null;

    const options: CameraOptions = {
      mediaType: 'photo',
      saveToPhotos: true,
      cameraType: 'back',
    };

    return new Promise((resolve) => {
      launchCamera(options, (response: ImagePickerResponse) => {
        if (response.didCancel || response.errorCode) {
          resolve(null);
        } else if (response.assets && response.assets.length > 0) {
          resolve(response.assets[0].uri || null);
        } else {
          resolve(null);
        }
      });
    });
  }

  static async pickFromGallery(): Promise<string | null> {
    const hasPermission = await this.requestPermissions();
    if (!hasPermission) return null;

    const options: ImageLibraryOptions = {
      mediaType: 'photo',
      selectionLimit: 1,
    };

    return new Promise((resolve) => {
      launchImageLibrary(options, (response: ImagePickerResponse) => {
        if (response.didCancel || response.errorCode) {
          resolve(null);
        } else if (response.assets && response.assets.length > 0) {
          resolve(response.assets[0].uri || null);
        } else {
          resolve(null);
        }
      });
    });
  }
}
